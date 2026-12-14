// MemoryStore: Markdown notes are the source of truth; a SQLite index (rebuildable at any time) makes them searchable.
// Design notes and the comparison with other systems: docs/MEMORY.md and docs/MEMORY-RESEARCH.md.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync, writeFileSync, statSync, mkdirSync, existsSync, copyFileSync, renameSync } from 'node:fs';
import { join, relative, dirname, basename } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { parseFrontmatter, parseBody, stringifyNote, normalize, ftsQuery, fold, stem, tokens, wordCount, estimateTokens } from './text.mjs';
import { loadSchema, norm } from './schema.mjs';

const INACTIVE = new Set(['outdated', 'archived']);
const DAY = 86400e3;
export const INDEX_FILE = 'INDEX.md';

export const WEIGHTS = { text: 0.5, title: 0.15, recency: 0.1, importance: 0.1, pinned: 0.08, graph: 0.07 };

function slug(s) {
  return fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'notatka';
}
const nowIso = () => new Date().toISOString();
const today = () => nowIso().slice(0, 10);

export class MemoryStore {
  constructor({ projectDir, memoryDir = join(projectDir, 'memory'), dbPath = join(projectDir, '.mindbase', 'memory.db'), historyDir = join(projectDir, '.mindbase', 'memory-history'), clock = () => Date.now() }) {
    this.projectDir = projectDir;
    this.memoryDir = memoryDir;
    this.historyDir = historyDir;
    this.clock = clock;
    mkdirSync(memoryDir, { recursive: true });
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY, path TEXT UNIQUE, title TEXT, title_key TEXT, type TEXT, space TEXT, status TEXT,
        importance INTEGER, confidence TEXT, pinned INTEGER, private INTEGER, source TEXT, session TEXT,
        created TEXT, updated TEXT, valid_from TEXT, valid_to TEXT, superseded_by TEXT, tags TEXT, aliases TEXT,
        words INTEGER, excerpt TEXT, body TEXT, mtime REAL, size INTEGER
      );
      CREATE TABLE IF NOT EXISTS links (src TEXT, rel TEXT, target_title TEXT, target_key TEXT, context TEXT);
      CREATE INDEX IF NOT EXISTS links_src ON links(src);
      CREATE INDEX IF NOT EXISTS links_target ON links(target_key);
      CREATE TABLE IF NOT EXISTS observations (note_id TEXT, category TEXT, text TEXT, tags TEXT);
      CREATE INDEX IF NOT EXISTS obs_note ON observations(note_id);
      CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(id UNINDEXED, title_n, body_n, tags_n, tokenize = 'unicode61');
      CREATE TABLE IF NOT EXISTS vectors (id TEXT PRIMARY KEY, hash TEXT, vec BLOB);
      CREATE VIRTUAL TABLE IF NOT EXISTS turns_fts USING fts5(session UNINDEXED, ts UNINDEXED, role UNINDEXED, text_n, text UNINDEXED, tokenize = 'unicode61');
      CREATE TABLE IF NOT EXISTS session_files (path TEXT PRIMARY KEY, size INTEGER);
    `);
    this.schema = loadSchema(projectDir);
  }

  close() {
    this.db.close();
  }

  // ---------- indexing ----------

  files() {
    const out = [];
    const walk = (d) => {
      let entries = [];
      try {
        entries = readdirSync(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.name.startsWith('.') || e.name.startsWith('_')) continue;
        const f = join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (e.name.toLowerCase().endsWith('.md') && !(d === this.memoryDir && e.name === INDEX_FILE)) out.push(f);
      }
    };
    walk(this.memoryDir);
    return out;
  }

  // Incremental: re-parse only files whose mtime or size changed; drop rows for deleted files.
  sync() {
    const seen = new Set();
    const known = new Map(this.db.prepare('SELECT path, mtime, size FROM notes WHERE substr(body,1,1) != char(65279)').all().map((r) => [r.path, r]));
    let changed = 0;
    this.db.exec('BEGIN');
    try {
      for (const f of this.files()) {
        const rel = relative(this.memoryDir, f).replace(/\\/g, '/');
        seen.add(rel);
        const st = statSync(f);
        const k = known.get(rel);
        if (k && k.mtime === st.mtimeMs && k.size === st.size) continue;
        this.indexFile(f, rel, st);
        changed++;
      }
      for (const rel of known.keys()) {
        if (!seen.has(rel)) {
          const row = this.db.prepare('SELECT id FROM notes WHERE path = ?').get(rel);
          if (row) this.removeRow(row.id);
          changed++;
        }
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return { changed, total: this.db.prepare('SELECT count(*) n FROM notes').get().n };
  }

  removeRow(id) {
    this.db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM links WHERE src = ?').run(id);
    this.db.prepare('DELETE FROM observations WHERE note_id = ?').run(id);
    this.db.prepare('DELETE FROM notes_fts WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM vectors WHERE id = ?').run(id);
  }

  indexFile(file, rel, st) {
    const text = readFileSync(file, 'utf8');
    const { data, body } = parseFrontmatter(text);
    const parsed = parseBody(body);
    const title = String(data.title || data.name || /^# (.+)$/m.exec(body)?.[1] || basename(file, '.md')).trim();
    const id = String(data.id || rel.replace(/\.md$/i, ''));
    const tags = [...new Set([...(Array.isArray(data.tags) ? data.tags : data.tags ? String(data.tags).split(/[,\s]+/) : []), ...parsed.inlineTags].filter(Boolean).map(String))];
    const aliases = Array.isArray(data.aliases) ? data.aliases.map(String) : [];
    const created = data.created ? String(data.created) : new Date(st.birthtimeMs || st.mtimeMs).toISOString();
    const updated = data.updated ? String(data.updated) : new Date(st.mtimeMs).toISOString();
    const prev = this.db.prepare('SELECT id FROM notes WHERE path = ? OR id = ?').all(rel, id);
    for (const p of prev) this.removeRow(p.id);
    const excerpt = makeExcerpt(body);
    this.db
      .prepare(`INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        id, rel, title, fold(title), norm('type', String(data.type || data.metadata?.type || 'note').toLowerCase()),
        norm('space', String(data.space || (rel.includes('/') ? rel.split('/')[0] : 'general'))), norm('status', String(data.status || 'active')),
        Math.max(0, Math.min(5, Number(data.importance) || 0)), data.confidence ? norm('confidence', String(data.confidence)) : null,
        data.pinned ? 1 : 0, data.private ? 1 : 0, data.source ? String(data.source) : null, data.session ? String(data.session) : null,
        created, updated, data.valid_from ? String(data.valid_from) : null, data.valid_to ? String(data.valid_to) : null,
        data.superseded_by ? String(data.superseded_by) : null, JSON.stringify(tags), JSON.stringify(aliases),
        wordCount(body), excerpt, body, st.mtimeMs, st.size,
      );
    const ins = this.db.prepare('INSERT INTO links VALUES (?,?,?,?,?)');
    for (const r of parsed.relations) ins.run(id, norm('relation', r.type), r.target, fold(r.target), r.context);
    for (const l of parsed.links) if (!parsed.relations.some((r) => fold(r.target) === fold(l))) ins.run(id, 'mentions', l, fold(l), null);
    for (const s of Array.isArray(data.supersedes) ? data.supersedes : data.supersedes ? [data.supersedes] : []) ins.run(id, 'supersedes', String(s), fold(String(s)), null);
    const insObs = this.db.prepare('INSERT INTO observations VALUES (?,?,?,?)');
    for (const o of parsed.observations) insObs.run(id, o.category, o.text, JSON.stringify(o.tags));
    this.db.prepare('INSERT INTO notes_fts VALUES (?,?,?,?)').run(id, normalize(`${title} ${aliases.join(' ')}`), normalize(body), normalize(tags.join(' ')));
  }

  // ---------- reading ----------

  row(r) {
    if (!r) return null;
    return { ...r, tags: JSON.parse(r.tags || '[]'), aliases: JSON.parse(r.aliases || '[]'), pinned: !!r.pinned, private: !!r.private };
  }

  // Resolve an id, a title, an alias or a file name to a note row.
  find(ref) {
    if (!ref) return null;
    const s = String(ref).trim();
    const k = fold(s);
    return (
      this.row(this.db.prepare('SELECT * FROM notes WHERE id = ?').get(s)) ||
      this.row(this.db.prepare('SELECT * FROM notes WHERE title_key = ? ORDER BY (status = ?) DESC LIMIT 1').get(k, 'active')) ||
      this.row(this.db.prepare('SELECT * FROM notes WHERE path = ? OR path = ?').get(s, `${s}.md`)) ||
      this.row(this.db.prepare(`SELECT * FROM notes WHERE EXISTS (SELECT 1 FROM json_each(notes.aliases) WHERE lower(value) = ?) LIMIT 1`).get(k)) ||
      null
    );
  }

  read(ref, { includeBody = true } = {}) {
    const n = this.find(ref);
    if (!n) return null;
    const out = this.db.prepare('SELECT rel, target_title, context FROM links WHERE src = ?').all(n.id).map((l) => ({ ...l, target: this.find(l.target_title)?.id || null }));
    const keys = [n.title_key, fold(n.id), ...n.aliases.map(fold)];
    const back = this.db
      .prepare(`SELECT l.src, l.rel, n.title FROM links l JOIN notes n ON n.id = l.src WHERE l.target_key IN (${keys.map(() => '?').join(',')})`)
      .all(...keys);
    const observations = this.db.prepare('SELECT category, text, tags FROM observations WHERE note_id = ?').all(n.id).map((o) => ({ ...o, tags: JSON.parse(o.tags) }));
    const r = { ...n, links: out, backlinks: back, observations };
    if (!includeBody) delete r.body;
    return r;
  }

  list({ space, type, status, tag, includeInactive = false, includePrivate = true, limit = 500 } = {}) {
    const where = [];
    const args = [];
    if (space) where.push('space = ?') && args.push(space);
    if (type) where.push('type = ?') && args.push(type);
    if (status) where.push('status = ?') && args.push(status);
    else if (!includeInactive) where.push(`status NOT IN ('outdated','archived')`);
    if (!includePrivate) where.push('private = 0');
    if (tag) where.push(`EXISTS (SELECT 1 FROM json_each(notes.tags) WHERE value = ?)`) && args.push(tag);
    const sql = `SELECT * FROM notes ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY pinned DESC, updated DESC LIMIT ?`;
    return this.db.prepare(sql).all(...args, limit).map((r) => {
      const x = this.row(r);
      delete x.body;
      return x;
    });
  }

  // ---------- search ----------

  // Hybrid ranking: BM25 over Polish-normalised text, title match, recency, importance, pinning and a one-hop graph
  // boost (neighbours of strong hits). Inactive (superseded/archived) and private notes are excluded by default.
  search(query, { space, type, tag, includeInactive = false, includePrivate = false, limit = 10, explain = false } = {}) {
    const q = ftsQuery(query);
    const qStems = [...new Set(tokens(query).filter((t) => t.length > 1).map(stem))];
    const cand = new Map();
    if (q) {
      const rows = this.db
        .prepare(`SELECT id, bm25(notes_fts, 0, 4.0, 1.0, 2.0) AS s FROM notes_fts WHERE notes_fts MATCH ? ORDER BY s LIMIT 200`)
        .all(q);
      for (const r of rows) cand.set(r.id, { bm25: -r.s });
    }
    if (!cand.size) return [];
    const ids = [...cand.keys()];
    const rows = this.db.prepare(`SELECT * FROM notes WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => this.row(r));
    const maxBm = Math.max(...[...cand.values()].map((c) => c.bm25), 1e-9);
    const now = this.clock();
    let scored = [];
    for (const n of rows) {
      if (!includeInactive && INACTIVE.has(n.status)) continue;
      if (!includePrivate && n.private) continue;
      if (space && n.space !== space) continue;
      if (type && n.type !== type) continue;
      if (tag && !n.tags.includes(tag)) continue;
      const titleStems = new Set(tokens(n.title).map(stem));
      const titleHit = qStems.length ? qStems.filter((s) => [...titleStems].some((t) => t.startsWith(s))).length / qStems.length : 0;
      const ageDays = Math.max(0, (now - new Date(n.updated).getTime()) / DAY);
      const parts = {
        text: cand.get(n.id).bm25 / maxBm,
        title: titleHit,
        recency: Math.exp(-ageDays / 60),
        importance: (n.importance || 0) / 5,
        pinned: n.pinned ? 1 : 0,
        graph: 0,
      };
      if (n.status === 'draft') parts.text *= 0.8;
      scored.push({ n, parts });
    }
    // Graph boost: notes linked from or to the top 5 hits gain a share of the hit's text score.
    const score = (p) => Object.entries(WEIGHTS).reduce((s, [k, w]) => s + w * p[k], 0);
    scored.sort((a, b) => score(b.parts) - score(a.parts));
    const top = scored.slice(0, 5);
    const byId = new Map(scored.map((x) => [x.n.id, x]));
    for (const t of top) {
      for (const nb of this.neighbours(t.n)) {
        const x = byId.get(nb);
        if (x && x !== t) x.parts.graph = Math.max(x.parts.graph, t.parts.text);
      }
    }
    scored = scored.map((x) => ({ ...x, score: score(x.parts) })).sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map(({ n, parts, score: s }) => {
      const out = { id: n.id, title: n.title, type: n.type, space: n.space, status: n.status, tags: n.tags, updated: n.updated, excerpt: n.excerpt, score: Number(s.toFixed(4)) };
      if (explain) out.explain = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Number(v.toFixed(3))]));
      return out;
    });
  }

  // ---------- semantic search (local embeddings, see embed.mjs) ----------

  static vectorText(n) {
    const tags = Array.isArray(n.tags) ? n.tags : JSON.parse(n.tags || '[]');
    return `${n.title}\n${tags.join(' ')}\n${String(n.body || '').replace(/\s+/g, ' ').slice(0, 1800)}`;
  }

  // Embed notes that are new or changed since their last vector. Returns how many were embedded.
  async embedPending({ limit = 256, wait = false } = {}) {
    const E = await import('./embed.mjs');
    if (!E.isReady() && !wait) {
      E.warm();
      return 0;
    }
    const have = new Map(this.db.prepare('SELECT id, hash FROM vectors').all().map((r) => [r.id, r.hash]));
    const todo = [];
    for (const n of this.db.prepare('SELECT id, title, tags, body FROM notes').all()) {
      const text = MemoryStore.vectorText(n);
      const hash = createHash('sha1').update(text).digest('hex');
      if (have.get(n.id) !== hash) todo.push({ id: n.id, hash, text });
      if (todo.length >= limit) break;
    }
    if (!todo.length) return 0;
    const vecs = await E.embed(todo.map((t) => t.text), 'passage', { wait });
    if (!vecs) return 0;
    const up = this.db.prepare('INSERT OR REPLACE INTO vectors VALUES (?,?,?)');
    this.db.exec('BEGIN');
    try {
      todo.forEach((t, i) => up.run(t.id, t.hash, E.toBlob(vecs[i])));
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return todo.length;
  }

  vectorSearch(qv, fromBlob, dot, limit = 60) {
    const out = [];
    for (const r of this.db.prepare('SELECT id, vec FROM vectors').all()) out.push({ id: r.id, sim: dot(qv, fromBlob(r.vec)) });
    return out.sort((a, b) => b.sim - a.sim).slice(0, limit);
  }

  // Keyword ranking (search) and meaning-based ranking (embeddings) merged with reciprocal rank fusion.
  // Without a loaded model it returns the keyword results and starts loading the model for next time.
  async hybridSearch(query, opts = {}) {
    const limit = opts.limit || 10;
    const kw = this.search(query, { ...opts, limit: 40 });
    const E = await import('./embed.mjs');
    if (!E.isReady() && !opts.waitModel) {
      E.warm();
      return kw.slice(0, limit).map((h) => ({ ...h, via: 'keywords' }));
    }
    try {
      await this.embedPending({ wait: !!opts.waitModel });
      const [qv] = (await E.embed([query], 'query', { wait: !!opts.waitModel })) || [];
      if (!qv) return kw.slice(0, limit);
      const vs = this.vectorSearch(qv, E.fromBlob, E.dot, 60);
      const top = vs[0]?.sim || 0;
      const floor = Math.max(0.78, top - 0.07);
      const rrf = new Map();
      const add = (id, rank, w) => rrf.set(id, (rrf.get(id) || 0) + w / (60 + rank));
      kw.forEach((h, i) => add(h.id, i, 1));
      const vecIds = [];
      vs.filter((v) => v.sim >= floor).forEach((v, i) => (add(v.id, i, 1), vecIds.push(v.id)));
      const ids = [...rrf.keys()];
      if (!ids.length) return [];
      const rows = new Map(this.db.prepare(`SELECT * FROM notes WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => [r.id, this.row(r)]));
      const kwById = new Map(kw.map((h) => [h.id, h]));
      const simById = new Map(vs.map((v) => [v.id, v.sim]));
      const out = [];
      for (const id of ids) {
        const n = rows.get(id);
        if (!n) continue;
        if (!opts.includeInactive && INACTIVE.has(n.status)) continue;
        if (!opts.includePrivate && n.private) continue;
        if (opts.space && n.space !== opts.space) continue;
        if (opts.type && n.type !== opts.type) continue;
        if (opts.tag && !n.tags.includes(opts.tag)) continue;
        const boost = (n.pinned ? 0.002 : 0) + ((n.importance || 0) / 5) * 0.002;
        const base = kwById.get(id) || { id, title: n.title, type: n.type, space: n.space, status: n.status, tags: n.tags, updated: n.updated, excerpt: n.excerpt };
        const via = kwById.has(id) && vecIds.includes(id) ? 'both' : kwById.has(id) ? 'keywords' : 'meaning';
        out.push({ ...base, score: Number((rrf.get(id) + boost).toFixed(5)), via, similarity: simById.has(id) ? Number(simById.get(id).toFixed(3)) : undefined });
      }
      return out.sort((a, b) => b.score - a.score).slice(0, limit);
    } catch {
      return kw.slice(0, limit);
    }
  }

  // ---------- past conversations (Hermes-style session search) ----------

  // Index chat transcripts (<project>/.mindbase/sessions/*.jsonl) incrementally: only bytes added since last time.
  syncSessions(sessionsDir = join(this.projectDir, '.mindbase', 'sessions')) {
    let files = [];
    try {
      files = readdirSync(sessionsDir).filter((f) => f.endsWith('.jsonl'));
    } catch {
      return 0;
    }
    const known = new Map(this.db.prepare('SELECT path, size FROM session_files').all().map((r) => [r.path, r.size]));
    const ins = this.db.prepare('INSERT INTO turns_fts VALUES (?,?,?,?,?)');
    let added = 0;
    this.db.exec('BEGIN');
    try {
      for (const f of files) {
        const full = join(sessionsDir, f);
        const size = statSync(full).size;
        const from = known.get(f) || 0;
        if (size === from) continue;
        const buf = readFileSync(full);
        const chunk = buf.subarray(from > size ? 0 : from).toString('utf8');
        const key = f.replace(/\.jsonl$/, '');
        for (const line of chunk.split('\n')) {
          if (!line.trim()) continue;
          let it;
          try {
            it = JSON.parse(line);
          } catch {
            continue;
          }
          let text = '';
          if (it.kind === 'user') text = it.shown || it.text || '';
          else if (it.kind === 'assistant' && !it.parent) text = (it.blocks || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
          if (text.trim().length < 3) continue;
          ins.run(key, it.ts || '', it.kind, normalize(text), text.slice(0, 4000));
          added++;
        }
        this.db.prepare('INSERT OR REPLACE INTO session_files VALUES (?,?)').run(f, size);
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return added;
  }

  searchSessions(query, { limit = 8, sessionsDir = join(this.projectDir, '.mindbase', 'sessions') } = {}) {
    this.syncSessions(sessionsDir);
    const q = ftsQuery(query);
    if (!q) return [];
    const rows = this.db.prepare(`SELECT session, ts, role, text, bm25(turns_fts) AS s FROM turns_fts WHERE turns_fts MATCH ? ORDER BY s LIMIT 80`).all(q);
    let titles = {};
    try {
      titles = Object.fromEntries(JSON.parse(readFileSync(join(sessionsDir, 'index.json'), 'utf8')).map((x) => [x.key, x.title]));
    } catch {
      // titles are optional
    }
    const terms = tokens(query).filter((t) => t.length > 2).map(stem);
    const snippet = (text) => {
      const low = fold(text);
      const at = Math.max(0, Math.min(...terms.map((t) => low.indexOf(t)).filter((i) => i >= 0), text.length));
      const start = Math.max(0, (Number.isFinite(at) ? at : 0) - 120);
      return `${start ? '…' : ''}${text.slice(start, start + 360).replace(/\s+/g, ' ')}${start + 360 < text.length ? '…' : ''}`;
    };
    const seen = new Map();
    for (const r of rows) {
      const list = seen.get(r.session) || [];
      if (list.length < 2) list.push({ ts: r.ts, role: r.role, snippet: snippet(r.text) });
      seen.set(r.session, list);
    }
    return [...seen.entries()].slice(0, limit).map(([session, hits]) => ({ session, title: titles[session] || 'Chat', date: (hits[0].ts || '').slice(0, 10), hits }));
  }

  neighbours(n) {
    const out = new Set();
    for (const l of this.db.prepare('SELECT target_key FROM links WHERE src = ?').all(n.id)) {
      const t = this.db.prepare('SELECT id FROM notes WHERE title_key = ? OR lower(id) = ?').get(l.target_key, l.target_key);
      if (t) out.add(t.id);
    }
    for (const l of this.db.prepare('SELECT src FROM links WHERE target_key = ? OR target_key = ?').all(n.title_key, fold(n.id))) out.add(l.src);
    return out;
  }

  // ---------- writing ----------

  uniquePath(space, title) {
    const dir = space && space !== 'general' ? slug(space) : '';
    let base = slug(title);
    let rel = `${dir ? `${dir}/` : ''}${base}.md`;
    let i = 2;
    while (existsSync(join(this.memoryDir, rel))) rel = `${dir ? `${dir}/` : ''}${base}-${i++}.md`;
    return rel;
  }

  newId(title) {
    let id = slug(title);
    while (this.db.prepare('SELECT 1 FROM notes WHERE id = ?').get(id)) id = `${slug(title)}-${randomBytes(2).toString('hex')}`;
    return id;
  }

  // Compose a note body from structured parts: prose, observations ("- [category] ..."), relations ("- rel [[X]]").
  static composeBody({ body = '', observations = [], relations = [] }) {
    let out = String(body || '').trim();
    if (observations.length) {
      out += `\n\n## Observations\n${observations.map((o) => `- [${o.category || 'fact'}] ${o.text}${o.tags?.length ? ` ${o.tags.map((t) => `#${t}`).join(' ')}` : ''}`).join('\n')}`;
    }
    if (relations.length) out += `\n\n## Relations\n${relations.map((r) => `- ${r.type || 'relates_to'} [[${r.target}]]${r.context ? ` ${r.context}` : ''}`).join('\n')}`;
    return `${out.trim()}\n`;
  }

  // Additive write. Returns the note plus possible duplicates so the agent can decide to update/supersede instead.
  write(input) {
    const title = String(input.title || '').trim();
    if (!title) throw new Error('A note needs a title');
    const similar = this.search(`${title} ${String(input.body || '').slice(0, 200)}`, { limit: 3, includePrivate: true })
      .filter((s) => s.score > 0.45 || fold(s.title) === fold(title))
      .map(({ id, title: t, type, score }) => ({ id, title: t, type, score }));
    if (input.dedupe !== false && similar.some((s) => fold(s.title) === fold(title))) {
      return { created: false, reason: 'A note with this title already exists. Use memory_update or memory_supersede.', similar };
    }
    const space = norm('space', String(input.space || 'general').toLowerCase());
    const rel = this.uniquePath(space, title);
    const ts = new Date(this.clock()).toISOString();
    const data = {
      id: this.newId(title),
      title,
      type: norm('type', String(input.type || 'knowledge').toLowerCase()),
      space,
      tags: (input.tags || []).map(String),
      status: norm('status', input.status || 'active'),
      importance: input.importance ?? undefined,
      confidence: norm('confidence', input.confidence) || undefined,
      pinned: input.pinned ? true : undefined,
      private: input.private ? true : undefined,
      source: input.source || 'claude',
      session: input.session || undefined,
      created: ts,
      updated: ts,
      valid_from: input.valid_from || ts.slice(0, 10),
      supersedes: input.supersedes ? [].concat(input.supersedes) : undefined,
    };
    const body = MemoryStore.composeBody(input);
    const file = join(this.memoryDir, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, stringifyNote(data, body), 'utf8');
    this.indexFile(file, rel, statSync(file));
    return { created: true, note: this.read(data.id, { includeBody: false }), similar };
  }

  snapshot(n) {
    const src = join(this.memoryDir, n.path);
    if (!existsSync(src)) return null;
    const dir = join(this.historyDir, slug(n.id));
    mkdirSync(dir, { recursive: true });
    const name = `${new Date(this.clock()).toISOString().replace(/[:.]/g, '-')}.md`;
    copyFileSync(src, join(dir, name));
    return name;
  }

  // Update metadata and/or body. The previous version is kept in history first.
  update(ref, patch = {}) {
    const n = this.read(ref);
    if (!n) throw new Error(`No such note: ${ref}`);
    const file = join(this.memoryDir, n.path);
    const { data, body } = parseFrontmatter(readFileSync(file, 'utf8'));
    this.snapshot(n);
    const next = { ...data };
    for (const k of ['title', 'type', 'space', 'status', 'importance', 'confidence', 'pinned', 'private', 'valid_to', 'superseded_by']) {
      if (patch[k] !== undefined) next[k] = ['type', 'space', 'status', 'confidence'].includes(k) ? norm(k, String(patch[k]).toLowerCase()) : patch[k];
    }
    // a renamed note keeps its old title as an alias, so existing [[Old title]] links still resolve
    if (patch.title !== undefined && String(patch.title).trim() && String(patch.title).trim() !== String(data.title || '')) {
      next.title = String(patch.title).trim();
      if (data.title) next.aliases = [...new Set([...(Array.isArray(data.aliases) ? data.aliases : []), String(data.title)])].filter((a) => a !== next.title);
    }
    if (patch.tags) next.tags = patch.tags.map(String);
    if (patch.addTags) next.tags = [...new Set([...(Array.isArray(next.tags) ? next.tags : []), ...patch.addTags.map(String)])];
    next.id = next.id || n.id;
    next.updated = new Date(this.clock()).toISOString();
    let newBody = body;
    // unlink: [{ type, target }] removes "- type [[target]]" relation lines (target "*" = any)
    for (const u of patch.unlink || []) {
      const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const t = u.target === '*' ? '[^\\]]+' : esc(u.target);
      newBody = newBody.replace(new RegExp(`^[-*] ${esc(u.type || 'relates_to')} \\[\\[${t}\\]\\].*(\\r?\\n|$)`, 'gmi'), '');
    }
    if (patch.body !== undefined) newBody = MemoryStore.composeBody({ body: patch.body, observations: patch.observations || [], relations: patch.relations || [] });
    else if (patch.append || patch.observations?.length || patch.relations?.length) {
      newBody = `${newBody.trimEnd()}\n${patch.append ? `\n${String(patch.append).trim()}\n` : ''}`;
      if (patch.observations?.length) newBody += `${patch.observations.map((o) => `- [${o.category || 'fact'}] ${o.text}`).join('\n')}\n`;
      if (patch.relations?.length) newBody += `${patch.relations.map((r) => `- ${r.type || 'relates_to'} [[${r.target}]]`).join('\n')}\n`;
    }
    writeFileSync(file, stringifyNote(next, newBody), 'utf8');
    this.indexFile(file, n.path, statSync(file));
    return this.read(next.id, { includeBody: false });
  }

  // Temporal invalidation (after Graphiti): the old note is never deleted; it is closed (valid_to), marked outdated
  // and pointed at its replacement, which links back with "supersedes".
  supersede(oldRef, input, reason = '') {
    const old = this.find(oldRef);
    if (!old) throw new Error(`No such note: ${oldRef}`);
    const res = this.write({ type: old.type, space: old.space, tags: old.tags, importance: old.importance, ...input, supersedes: old.title, dedupe: false, body: `${input.body || ''}${reason ? `\n\nReason for change: ${reason}` : ''}` });
    this.update(old.id, { status: 'outdated', valid_to: today(), superseded_by: res.note.title });
    return { ...res, superseded: old.id };
  }

  link(fromRef, relation, toTitle, context) {
    return this.update(fromRef, { relations: [{ type: relation, target: toTitle, context }] });
  }

  archive(ref, reason) {
    return this.update(ref, { status: 'archived', valid_to: today(), append: reason ? `Archived: ${reason}` : undefined });
  }

  history(ref) {
    const n = this.find(ref);
    if (!n) return [];
    const dir = join(this.historyDir, slug(n.id));
    try {
      return readdirSync(dir)
        .sort()
        .reverse()
        .map((f) => ({ version: f, file: join(dir, f) }));
    } catch {
      return [];
    }
  }

  readVersion(ref, version) {
    const n = this.find(ref);
    if (!n || !/^[\w.-]+\.md$/.test(version)) return null;
    return readFileSync(join(this.historyDir, slug(n.id), version), 'utf8');
  }

  // ---------- briefing ----------

  // A compact, token-budgeted context pack for the start of a session (the "core memory" idea from Letta):
  // pinned notes, key decisions, notes relevant to the task, and what changed recently. Private notes never appear.
  brief({ query = '', budget = 1500, compact = false } = {}) {
    const sections = [];
    const used = new Set();
    const take = (rows) => rows.filter((r) => !used.has(r.id) && (used.add(r.id), true));
    const pinned = take(this.list({ includePrivate: false }).filter((n) => n.pinned));
    if (pinned.length) sections.push(['Pinned', pinned, 400]);
    if (query) {
      const terms = /\bkontekst(?:u|em|ach|y|\u00f3w)?\b/i.test(query) ? 'context ' + query : query;
      const rel = take(this.search(terms, { limit: compact ? 4 : 8 }));
      if (rel.length) sections.push(['Related to the task', rel, 240]);
    }
    const decisions = take(this.list({ type: 'decision', includePrivate: false }).sort((a, b) => b.importance - a.importance || b.updated.localeCompare(a.updated)).slice(0, compact ? 3 : 8));
    if (decisions.length) sections.push(['Decisions', decisions, 200]);
    const problems = take(this.list({ type: 'problem', includePrivate: false }).slice(0, compact ? 2 : 4));
    if (problems.length) sections.push(['Open problems', problems, 160]);
    const recent = take(this.list({ includePrivate: false }).slice(0, compact ? 2 : 6));
    if (recent.length) sections.push(['Recently changed', recent, 140]);

    const total = this.db.prepare("SELECT count(*) n FROM notes WHERE status NOT IN ('outdated','archived')").get().n;
    const footer = compact ? '' : `\nActive notes: ${total}. Details: memory_read, search: memory_search.\n`;
    let out = '# Project memory (brief)\n';
    if (estimateTokens(out + footer) > budget) return { text: '', tokens: 0 };
    for (const [name, rows, chars] of sections) {
      let head = `\n## ${name}\n`;
      for (const r of rows) {
        const excerpt = String(r.excerpt || '').slice(0, chars);
        const meta = compact ? '' : ` (${r.type}${r.space && r.space !== 'general' ? `, ${r.space}` : ''})`;
        const line = `- [[${r.title}]]${meta}: ${excerpt}\n`;
        if (estimateTokens(out + head + line + footer) > budget) continue;
        out += head + line;
        head = '';
      }
    }
    out += footer;
    return { text: out, tokens: estimateTokens(out) };
  }

  // ---------- living index ----------

  // INDEX.md is generated, never hand-edited: grouped by space, then type. Outdated notes are listed separately.
  regenerateIndex() {
    const all = this.list({ includeInactive: true });
    const active = all.filter((n) => !INACTIVE.has(n.status));
    const label = (list, id) => list.find((x) => x.id === id)?.label || id;
    let out = `---\ntitle: INDEX\ntype: index\ngenerated: true\nupdated: ${nowIso()}\n---\n# Memory index\n\nGenerated by Mindbase. Do not edit by hand: changes to notes show up here automatically. Project: [[PROJECT]].\n`;
    const spaces = [...new Set(active.map((n) => n.space))].sort();
    for (const sp of spaces) {
      out += `\n## ${label(this.schema.spaces, sp)}\n`;
      const inSpace = active.filter((n) => n.space === sp);
      for (const ty of [...new Set(inSpace.map((n) => n.type))].sort()) {
        out += `\n### ${label(this.schema.types, ty)}\n`;
        for (const n of inSpace.filter((x) => x.type === ty)) out += `- [[${n.title}]]${n.pinned ? ' (pinned)' : ''}: ${String(n.excerpt).slice(0, 120)}\n`;
      }
    }
    const old = all.filter((n) => INACTIVE.has(n.status));
    if (old.length) out += `\n## Outdated and archived (${old.length})\n${old.map((n) => `- ${n.title}${n.superseded_by ? `: superseded by [[${n.superseded_by}]]` : ''}`).join('\n')}\n`;
    const file = join(this.memoryDir, INDEX_FILE);
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, out, 'utf8');
    renameSync(tmp, file);
    return { notes: active.length, outdated: old.length };
  }

  // ---------- views ----------

  graph({ includeInactive = true } = {}) {
    const nodes = this.list({ includeInactive });
    const keyToId = new Map();
    for (const n of nodes) {
      keyToId.set(fold(n.title), n.id);
      keyToId.set(fold(n.id), n.id);
      for (const a of n.aliases) keyToId.set(fold(a), n.id);
    }
    const links = this.db
      .prepare('SELECT src, rel, target_title, target_key FROM links')
      .all()
      .map((l) => ({ source: l.src, target: keyToId.get(l.target_key) || null, title: l.target_title, rel: l.rel }));
    return { nodes, links };
  }

  stats() {
    const q = (sql) => this.db.prepare(sql).all();
    return {
      total: this.db.prepare('SELECT count(*) n FROM notes').get().n,
      byStatus: q('SELECT status k, count(*) n FROM notes GROUP BY status'),
      byType: q('SELECT type k, count(*) n FROM notes GROUP BY type'),
      bySpace: q('SELECT space k, count(*) n FROM notes GROUP BY space'),
      relations: q('SELECT rel k, count(*) n FROM links GROUP BY rel'),
    };
  }
}

// Plain-text preview: relation lines and their section headings are dropped, "- [kategoria] x" becomes "kategoria: x".
const REL_LINE = /^\s*[-*]\s+[\p{L}_][\p{L}\p{N}_ -]{0,40}?\s+\[\[/u;
const SECTION = /^#{1,6}\s+(Relations|Observations|Relacje|Obserwacje)\s*$/i;
export function makeExcerpt(body) {
  return String(body || '')
    .split(/\r?\n/)
    .filter((l) => !REL_LINE.test(l) && !SECTION.test(l))
    .map((l) => l.replace(/^\s*[-*]\s+\[([^\]]+)\]\s+/, '$1: '))
    .join('\n')
    .replace(/^#.*$/gm, '')
    .replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_, a, __, b) => b || a)
    .replace(/[*`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}
