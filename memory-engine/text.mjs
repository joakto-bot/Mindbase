// Text normalisation for Polish-aware full-text search, and the note file format (frontmatter, observations, relations).

// Longest-first Polish inflectional endings. A light stemmer: it trades some precision for recall, which suits
// memory search (the ranking step sorts the rest). Words shorter than 5 letters are left alone.
const SUFFIXES = [
  'owaniami', 'owaniach', 'owaniem', 'owania', 'owanie', 'owaniu',
  'ościami', 'ościach', 'ością', 'ości', 'ość',
  'eniami', 'eniach', 'eniem', 'enia', 'enie', 'eniu',
  'aniami', 'aniach', 'aniem', 'ania', 'anie', 'aniu',
  'iami', 'iach', 'owie', 'owych', 'owym', 'owej', 'owy', 'owa', 'owe',
  'ami', 'ach', 'ego', 'emu', 'ymi', 'imi', 'ich', 'ych', 'iej', 'om', 'em', 'ow', 'ów',
  'a', 'e', 'i', 'o', 'u', 'y', 'ą', 'ę',
]
  .map((s) => fold(s))
  .sort((a, b) => b.length - a.length);

export function fold(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export function stem(word) {
  const w = fold(word);
  if (w.length < 5 || /\d/.test(w)) return w;
  for (const s of SUFFIXES) {
    if (w.endsWith(s) && w.length - s.length >= 4) return w.slice(0, -s.length);
  }
  return w;
}

export function tokens(text) {
  return fold(text).match(/[a-z0-9]+/g) || [];
}

// The normalised form stored in the FTS index and used for queries.
export function normalize(text) {
  return tokens(text).map(stem).join(' ');
}

// Build a safe FTS5 MATCH expression: every term as a prefix, OR-combined (BM25 ranks docs matching more terms higher).
export function ftsQuery(text) {
  const t = [...new Set(tokens(text).filter((x) => x.length > 1).map(stem))].slice(0, 24);
  return t.length ? t.map((x) => `"${x}"*`).join(' OR ') : null;
}

// ---------- note format ----------

const FM_RE = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const LIST_KEYS = new Set(['tags', 'aliases', 'supersedes']);

export function parseFrontmatter(text) {
  const m = FM_RE.exec(text);
  if (!m) return { data: {}, body: text };
  const data = {};
  let lastKey = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && lastKey) {
      if (!Array.isArray(data[lastKey])) data[lastKey] = [];
      data[lastKey].push(unquote(item[1]));
      continue;
    }
    const kv = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    lastKey = kv[1];
    const v = kv[2].trim();
    if (v === '') data[lastKey] = LIST_KEYS.has(lastKey) ? [] : '';
    else if (v.startsWith('[') && v.endsWith(']')) data[lastKey] = v.slice(1, -1).split(',').map((s) => unquote(s.trim())).filter(Boolean);
    else if (v === 'true' || v === 'false') data[lastKey] = v === 'true';
    else if (/^-?\d+(\.\d+)?$/.test(v)) data[lastKey] = Number(v);
    else data[lastKey] = unquote(v);
  }
  return { data, body: text.slice(m[0].length) };
}

function unquote(s) {
  const t = String(s).trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1).replace(/\\"/g, '"');
  return t;
}

function yamlValue(v) {
  if (Array.isArray(v)) return `[${v.map((x) => yamlScalar(x)).join(', ')}]`;
  return yamlScalar(v);
}
function yamlScalar(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const s = String(v ?? '');
  return /^[\p{L}\p{N} _./()-]*$/u.test(s) && s.trim() === s && s !== '' && !/^(true|false|-?\d+(\.\d+)?)$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`;
}

// Fixed key order keeps diffs small and files predictable for people and other tools (Obsidian, Filamental).
const ORDER = ['id', 'title', 'type', 'space', 'tags', 'status', 'importance', 'confidence', 'pinned', 'private', 'source', 'session', 'created', 'updated', 'valid_from', 'valid_to', 'supersedes', 'superseded_by', 'aliases'];

export function stringifyNote(data, body) {
  const keys = [...ORDER.filter((k) => data[k] !== undefined && data[k] !== null && data[k] !== ''), ...Object.keys(data).filter((k) => !ORDER.includes(k) && data[k] !== undefined && data[k] !== '')];
  const fm = keys
    .filter((k) => !(Array.isArray(data[k]) && data[k].length === 0))
    .map((k) => `${k}: ${yamlValue(data[k])}`)
    .join('\n');
  return `---\n${fm}\n---\n${String(body || '').replace(/^\n+/, '')}${String(body || '').endsWith('\n') ? '' : '\n'}`;
}

// Body conventions (compatible with Basic Memory):
//   - [kategoria] treść #tag            → observation
//   - relation [[Title of another note]]→ typed relation
//   [[Title]] anywhere in prose          → untyped link ("mentions")
const OBS_RE = /^\s*[-*]\s+\[([^\]\d][^\]]{0,40})\]\s+(.+)$/;
const REL_RE = /^\s*[-*]\s+([\p{L}_][\p{L}\p{N}_ -]{0,40}?)\s+\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]\s*(.*)$/u;
const LINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const TAG_RE = /(^|\s)#([\p{L}\p{N}_/-]+)/gu;

export function parseBody(body) {
  const observations = [];
  const relations = [];
  const relationLines = new Set();
  const lines = String(body || '').split(/\r?\n/);
  let inCode = false;
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) inCode = !inCode;
    if (inCode) return;
    const rel = REL_RE.exec(line);
    if (rel && !/^\[/.test(rel[1])) {
      relations.push({ type: rel[1].trim().toLowerCase().replace(/\s+/g, '_'), target: rel[2].trim(), context: rel[3].trim() || null });
      relationLines.add(i);
      return;
    }
    const obs = OBS_RE.exec(line);
    if (obs && !/^[ xX~/!]$/.test(obs[1])) {
      const text = obs[2];
      const tags = [...text.matchAll(TAG_RE)].map((m) => m[2]);
      observations.push({ category: obs[1].trim().toLowerCase(), text: text.replace(TAG_RE, '$1').trim(), tags });
    }
  });
  const links = [];
  lines.forEach((line, i) => {
    if (relationLines.has(i)) return;
    for (const m of line.matchAll(LINK_RE)) links.push(m[1].trim());
  });
  const inlineTags = [...String(body || '').matchAll(TAG_RE)].map((m) => m[2]);
  return { observations, relations, links: [...new Set(links)], inlineTags: [...new Set(inlineTags)] };
}

export function wordCount(s) {
  return (String(s || '').match(/\S+/g) || []).length;
}

export const estimateTokens = (s) => Math.ceil(String(s || '').length / 3.6);
