// Project file system for the explorer, editors, quick open, search and extension webviews.
// Every path is relative to the project folder and resolved inside it; nothing outside the project is reachable.
import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, renameSync, rmSync, existsSync, watch, openSync, readSync, closeSync } from 'node:fs';
import { join, resolve, sep, relative, dirname, basename, extname } from 'node:path';
import { httpError } from './projects.mjs';

const HIDDEN_IN_LISTS = new Set(['.git', 'node_modules', '.mindbase', 'dist', '.next', '.cache', '__pycache__', '.venv', 'venv', 'graphify-out']);
const MAX_TEXT = 8 * 1024 * 1024;
const MAX_LIST = 25000;

export function safePath(p, rel = '') {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const abs = resolve(p.dir, clean);
  if (abs !== resolve(p.dir) && !abs.startsWith(resolve(p.dir) + sep)) throw httpError(400, 'Path outside the project');
  return abs;
}
const relOf = (p, abs) => relative(p.dir, abs).replace(/\\/g, '/');

export function list(p, dir = '') {
  const abs = safePath(p, dir);
  if (!existsSync(abs)) throw httpError(404, 'No such folder');
  const out = [];
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    const full = join(abs, e.name);
    let isDir = e.isDirectory();
    let size = 0;
    let mtime = 0;
    try {
      const st = statSync(full);
      isDir = st.isDirectory();
      size = st.size;
      mtime = st.mtimeMs;
    } catch {
      continue; // broken link
    }
    out.push({ name: e.name, path: relOf(p, full), dir: isDir, size, mtime });
  }
  return out.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) : a.dir ? -1 : 1));
}

function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

export function read(p, rel) {
  const abs = safePath(p, rel);
  if (!existsSync(abs) || statSync(abs).isDirectory()) throw httpError(404, 'No such file');
  const st = statSync(abs);
  if (st.size > MAX_TEXT) return { path: relOf(p, abs), binary: true, tooLarge: true, size: st.size, mtime: st.mtimeMs };
  const buf = readFileSync(abs);
  if (isBinary(buf)) return { path: relOf(p, abs), binary: true, size: st.size, mtime: st.mtimeMs };
  return { path: relOf(p, abs), text: buf.toString('utf8'), size: st.size, mtime: st.mtimeMs };
}

export function rawFile(p, rel) {
  const abs = safePath(p, rel);
  if (!existsSync(abs) || statSync(abs).isDirectory()) throw httpError(404, 'No such file');
  return abs;
}

export function write(p, rel, text, { expectMtime } = {}) {
  const abs = safePath(p, rel);
  if (expectMtime && existsSync(abs) && Math.abs(statSync(abs).mtimeMs - expectMtime) > 1) {
    throw httpError(409, `${basename(abs)} was changed on disk. Reload it or overwrite.`);
  }
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, String(text ?? ''), 'utf8');
  return { path: relOf(p, abs), mtime: statSync(abs).mtimeMs, size: statSync(abs).size };
}

// Pasted images from the chat box: saved under .mindbase/pasted/ so Claude can read them like any attached file.
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);
export function savePastedImage(p, { data, ext }) {
  const e = String(ext || 'png').toLowerCase().replace(/^image\//, '').replace('jpeg', 'jpg');
  if (!IMAGE_EXT.has(e) && e !== 'jpg') throw httpError(400, 'Unsupported image type');
  const buf = Buffer.from(String(data || ''), 'base64');
  if (!buf.length) throw httpError(400, 'Empty image');
  if (buf.length > 15 * 1024 * 1024) throw httpError(413, 'Image is too large (15 MB max)');
  return savePaste(p, buf, e);
}

export function savePastedText(p, { text }) {
  if (typeof text !== 'string' || !text.length) throw httpError(400, 'Empty text');
  if (Buffer.byteLength(text) > MAX_TEXT) throw httpError(413, 'Text exceeds 8 MB');
  return savePaste(p, text, 'txt');
}

function savePaste(p, buf, e) {
  const rel = `.mindbase/pasted/${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 6)}.${e}`;
  const abs = safePath(p, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, buf, { flag: "wx" });
  return { path: rel };
}

export function op(p, { op: kind, path: rel, to }) {
  const abs = safePath(p, rel);
  if (kind === 'mkdir') {
    if (existsSync(abs)) throw httpError(409, 'Already exists');
    mkdirSync(abs, { recursive: true });
  } else if (kind === 'touch') {
    if (existsSync(abs)) throw httpError(409, 'Already exists');
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, '', 'utf8');
  } else if (kind === 'rename') {
    const dest = safePath(p, to);
    if (existsSync(dest)) throw httpError(409, 'A file with that name already exists');
    mkdirSync(dirname(dest), { recursive: true });
    renameSync(abs, dest);
    return { path: relOf(p, dest) };
  } else if (kind === 'delete') {
    if (abs === resolve(p.dir)) throw httpError(400, 'Cannot delete the project folder');
    rmSync(abs, { recursive: true, force: true });
  } else throw httpError(400, `Unknown operation ${kind}`);
  return { path: relOf(p, abs) };
}

// All files for quick open, skipping heavy folders.
export function allFiles(p) {
  const out = [];
  const walk = (abs) => {
    if (out.length >= MAX_LIST) return;
    let entries;
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (HIDDEN_IN_LISTS.has(e.name)) continue;
      const full = join(abs, e.name);
      if (e.isDirectory()) walk(full);
      else if (out.length < MAX_LIST) out.push(relOf(p, full));
    }
  };
  walk(resolve(p.dir));
  return out;
}

// Plain text search across the project (case-insensitive substring or regex), capped.
export function search(p, { q, regex = false, caseSensitive = false, include = '', max = 400 }) {
  const query = String(q || '');
  if (!query) return { results: [], truncated: false };
  let re;
  try {
    re = new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'g' : 'gi');
  } catch (e) {
    throw httpError(400, `Invalid pattern: ${e.message}`);
  }
  const inc = String(include || '').trim();
  const incRe = inc ? new RegExp(`(${inc.split(',').map((g) => g.trim().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')).join('|')})$`, 'i') : null;
  const results = [];
  let hits = 0;
  for (const rel of allFiles(p)) {
    if (incRe && !incRe.test(rel)) continue;
    const abs = join(p.dir, rel);
    let buf;
    try {
      if (statSync(abs).size > 2 * 1024 * 1024) continue;
      buf = readFileSync(abs);
    } catch {
      continue;
    }
    if (isBinary(buf)) continue;
    const lines = buf.toString('utf8').split(/\r?\n/);
    const matches = [];
    lines.forEach((line, i) => {
      re.lastIndex = 0;
      const m = re.exec(line);
      if (m && matches.length < 50) matches.push({ line: i + 1, col: m.index + 1, len: m[0].length || 1, text: line.slice(Math.max(0, m.index - 40), m.index + 160) , offset: Math.max(0, m.index - 40) });
    });
    if (matches.length) {
      results.push({ path: rel, matches });
      hits += matches.length;
      if (hits >= max) return { results, truncated: true };
    }
  }
  return { results, truncated: false };
}

// Watch a project folder and report changed paths (debounced). Returns a stop function.
export function watchFolder(p, onChange) {
  let timer = null;
  const pending = new Set();
  let w;
  try {
    w = watch(p.dir, { recursive: true }, (_, file) => {
      if (!file) return;
      const f = String(file).replace(/\\/g, '/');
      if (/(^|\/)(\.git|node_modules|\.mindbase)(\/|$)/.test(f)) return;
      pending.add(f);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const paths = [...pending];
        pending.clear();
        onChange(paths);
      }, 250);
    });
  } catch {
    return () => {};
  }
  return () => {
    clearTimeout(timer);
    w.close();
  };
}

export const mimeOf = (f) => ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' })[extname(f).toLowerCase()] || 'application/octet-stream';

// Read the first bytes of a file (for previews of huge files).
export function head(p, rel, bytes = 65536) {
  const abs = safePath(p, rel);
  const fd = openSync(abs, 'r');
  const buf = Buffer.alloc(bytes);
  const n = readSync(fd, buf, 0, bytes, 0);
  closeSync(fd);
  return buf.subarray(0, n).toString('utf8');
}
