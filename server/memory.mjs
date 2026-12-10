// Project memory: notes on disk -> graph (nodes, links), timeline and per-note reading. Watches files for changes.
import { readdirSync, statSync, existsSync, watch } from 'node:fs';
import { join, relative, basename, resolve, sep } from 'node:path';
import { CLAUDE_DIR, readText, parseFrontmatter } from './util.mjs';
import { parsePlan, MEMORY_FOLDER, RESEARCH_FOLDER, httpError } from './projects.mjs';
import { parseBody } from '../memory-engine/text.mjs';
import { norm } from '../memory-engine/schema.mjs';
import { makeExcerpt } from '../memory-engine/store.mjs';

// Claude Code keeps auto-memory per working directory under ~/.claude/projects/<dir with non-alphanumerics as ->/memory.
export function claudeMemoryDir(p) {
  if (p.config?.claudeMemoryDir && existsSync(p.config.claudeMemoryDir)) return p.config.claudeMemoryDir;
  return join(CLAUDE_DIR, 'projects', p.dir.replace(/[^A-Za-z0-9]/g, '-'), 'memory');
}

function walkMd(dir, out = []) {
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkMd(full, out);
    else if (e.name.toLowerCase().endsWith('.md')) out.push(full);
  }
  return out;
}

const LINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const key = (s) => String(s).trim().toLowerCase().replace(/\.md$/, '');
const wordCount = (s) => (String(s).match(/\S+/g) || []).length;

const excerpt = (body) => makeExcerpt(body).slice(0, 220);

function readNote(file, root, group, defaultType) {
  const text = readText(file);
  const { data, body } = parseFrontmatter(text);
  const st = statSync(file);
  const fileKey = basename(file).replace(/\.md$/i, '');
  const title = data.title || data.name || (/^# (.+)$/m.exec(body)?.[1] ?? fileKey);
  const type = data.type || data.metadata?.type || data.kind || defaultType;
  const tags = Array.isArray(data.tags) ? data.tags : data.tags ? String(data.tags).split(/[,\s]+/).filter(Boolean) : [];
  const pb = parseBody(body);
  const links = [...pb.relations.map((r) => ({ to: r.target, rel: norm('relation', r.type) })), ...pb.links.map((l) => ({ to: l, rel: 'mentions' }))];
  for (const sup of [].concat(data.supersedes || [])) links.push({ to: String(sup), rel: 'supersedes' });
  const relParts = relative(root, file).split(/[\\/]/);
  return {
    space: norm('space', String(data.space || (relParts.length > 1 ? relParts[0] : 'general'))),
    status: norm('status', String(data.status || 'active')),
    importance: Number(data.importance || 0) || 0,
    pinned: !!data.pinned,
    private: !!data.private,
    confidence: norm('confidence', data.confidence) || null,
    supersededBy: data.superseded_by || null,
    validTo: data.valid_to || null,
    observations: pb.observations.length,
    generated: !!data.generated,
    aliases: Array.isArray(data.aliases) ? data.aliases.map(String) : [],
    id: `${group}:${relative(root, file).replace(/\\/g, '/')}`,
    title: String(title).trim(),
    fileKey,
    type: norm('type', String(type || 'note').toLowerCase()),
    group,
    path: file,
    created: normDate(data.created) || st.birthtime.toISOString(),
    updated: normDate(data.updated) || st.mtime.toISOString(),
    words: wordCount(body),
    tags,
    links,
    excerpt: excerpt(body),
  };
}

function normDate(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function buildMemory(p) {
  const nodes = [];
  const planText = readText(join(p.dir, 'PROJECT.md'));
  const plan = parsePlan(planText);
  const planStat = existsSync(join(p.dir, 'PROJECT.md')) ? statSync(join(p.dir, 'PROJECT.md')) : null;

  nodes.push({
    id: 'PROJECT',
    title: plan.title || p.name,
    fileKey: 'PROJECT',
    type: 'project',
    group: 'plan',
    path: join(p.dir, 'PROJECT.md'),
    created: p.createdAt,
    updated: planStat?.mtime.toISOString() || p.createdAt,
    words: wordCount(planText),
    tags: [],
    links: [...planText.matchAll(LINK_RE)].map((m) => ({ to: m[1].trim(), rel: 'mentions' })),
    excerpt: plan.mainGoal.slice(0, 220),
  });
  for (const g of plan.goals) {
    const done = g.tasks.filter((t) => t.status === 'done').length;
    nodes.push({
      id: `goal:${g.line}`,
      title: g.text.replace(LINK_RE, (_, a) => a),
      fileKey: g.text,
      type: 'goal',
      group: 'plan',
      status: g.status,
      progress: { done, total: g.tasks.length },
      path: join(p.dir, 'PROJECT.md'),
      created: p.createdAt,
      updated: planStat?.mtime.toISOString() || p.createdAt,
      words: wordCount(g.text),
      tags: [],
      links: [{ to: 'PROJECT', rel: 'part_of' }, ...[...g.text.matchAll(LINK_RE)].map((m) => ({ to: m[1].trim(), rel: 'mentions' }))],
      excerpt: g.tasks.map((t) => t.text).join(' · ').slice(0, 220),
    });
  }

  const memRoot = join(p.dir, MEMORY_FOLDER);
  for (const f of walkMd(memRoot)) nodes.push(readNote(f, memRoot, 'knowledge', 'note'));
  const resRoot = join(p.dir, RESEARCH_FOLDER);
  for (const f of walkMd(resRoot)) {
    const n = readNote(f, resRoot, 'knowledge', 'research');
    n.id = `research:${n.id.slice('knowledge:'.length)}`;
    nodes.push(n);
  }
  const cmRoot = claudeMemoryDir(p);
  for (const f of walkMd(cmRoot)) {
    const n = readNote(f, cmRoot, 'claude', 'claude memory');
    if (n.fileKey.toUpperCase() === 'MEMORY') n.type = 'index';
    nodes.push(n);
  }

  // Resolve [[links]] by title, file name or slug; unresolved links become "missing" ghost nodes.
  const byKey = new Map();
  for (const n of nodes) {
    for (const k of [n.title, n.fileKey, n.id, ...(n.aliases || [])]) if (k && !byKey.has(key(k))) byKey.set(key(k), n.id);
  }
  byKey.set('project', 'PROJECT');
  const links = [];
  const ghosts = new Map();
  const seen = new Set();
  for (const n of nodes) {
    for (const { to: l, rel } of n.links) {
      let target = byKey.get(key(l));
      if (!target) {
        const gid = `missing:${key(l)}`;
        if (!ghosts.has(gid)) {
          ghosts.set(gid, { id: gid, title: l, fileKey: l, type: 'missing', group: 'missing', path: null, created: null, updated: null, words: 0, tags: [], links: [], excerpt: 'This note is linked but does not exist yet.' });
        }
        target = gid;
      }
      if (target === n.id) continue;
      const k = `${n.id}→${target}`;
      if (seen.has(k)) continue;
      seen.add(k);
      links.push({ source: n.id, target, rel });
    }
  }
  nodes.push(...ghosts.values());
  const degree = new Map();
  for (const l of links) {
    degree.set(l.source, (degree.get(l.source) || 0) + 1);
    degree.set(l.target, (degree.get(l.target) || 0) + 1);
  }
  for (const n of nodes) {
    n.degree = degree.get(n.id) || 0;
    delete n.links;
    n.rel = n.path ? relative(p.dir, n.path).replace(/\\/g, '/') : null;
  }

  return { nodes, links, plan, journal: plan.journal, claudeMemoryDir: cmRoot };
}

export function readNoteFile(p, file) {
  const r = resolve(file);
  const allowed = [resolve(p.dir), resolve(claudeMemoryDir(p))];
  if (!allowed.some((a) => r.toLowerCase().startsWith(a.toLowerCase() + sep) || r.toLowerCase() === join(a, 'PROJECT.md').toLowerCase())) {
    throw httpError(400, 'This note is outside the project');
  }
  if (!existsSync(r)) throw httpError(404, 'No such note');
  return readText(r);
}

// Watch memory sources; calls onChange(projectId) debounced.
const watchers = new Map();
export function watchProject(p, onChange) {
  if (watchers.has(p.id)) return;
  let timer = null;
  const fire = () => {
    clearTimeout(timer);
    timer = setTimeout(() => onChange(p.id), 400);
  };
  const ws = [];
  for (const target of [join(p.dir, MEMORY_FOLDER), join(p.dir, RESEARCH_FOLDER), claudeMemoryDir(p)]) {
    if (!existsSync(target)) continue;
    try {
      ws.push(watch(target, { recursive: true }, fire));
    } catch {
      // folder may vanish; the next rebuild picks it up
    }
  }
  try {
    ws.push(
      watch(p.dir, (ev, name) => {
        if (name && String(name).toUpperCase() === 'PROJECT.MD') fire();
      }),
    );
  } catch {
    // ignore
  }
  watchers.set(p.id, ws);
}

export function unwatchProject(id) {
  for (const w of watchers.get(id) || []) w.close();
  watchers.delete(id);
}
