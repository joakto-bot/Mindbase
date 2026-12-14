#!/usr/bin/env node
// dupfind: find duplicate files in a folder by content (SHA-256).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const USAGE = `Usage: dupfind <dir> [--min-size N] [--json] [--ignore <glob>]...
       dupfind --help

Finds files with identical content under <dir>.

  --min-size N     skip files smaller than N bytes (default 1)
  --json           print {groups:[{hash,size,files}], wasted} as JSON
  --ignore <glob>  skip matching paths; repeatable (*, **, ?; / separator)
  --help           show this help

Exit codes: 0 no duplicates, 1 duplicates found, 2 bad arguments.`;

export class UsageError extends Error {}

export function parseArgs(argv) {
  const opts = { dir: null, minSize: 1, json: false, ignore: [], help: false };
  const dirs = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new UsageError(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--min-size') {
      const v = value();
      if (!/^\d+$/.test(v)) throw new UsageError(`--min-size must be a whole number >= 0, got "${v}"`);
      opts.minSize = Number(v);
    } else if (a === '--ignore') opts.ignore.push(globToRegExp(value()));
    else if (a.startsWith('-') && a !== '-') throw new UsageError(`unknown option ${a}`);
    else dirs.push(a);
  }
  if (opts.help) return opts;
  if (dirs.length !== 1) throw new UsageError(dirs.length ? 'give exactly one folder' : 'missing <dir>');
  opts.dir = dirs[0];
  return opts;
}

export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return { whole: glob.includes('/'), re: new RegExp(`^${re}$`) };
}

const ignored = (rel, patterns) => patterns.some((p) =>
  p.whole ? p.re.test(rel) : rel.split('/').some((part) => p.re.test(part)));

function* walk(root, rel, patterns, warn) {
  let entries;
  try {
    entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
  } catch (err) {
    warn(`cannot read folder ${rel || '.'}: ${err.code || err.message}`);
    return;
  }
  for (const e of entries) {
    const childRel = rel ? `${rel}/${e.name}` : e.name;
    if (e.isSymbolicLink() || ignored(childRel, patterns)) continue;
    if (e.isDirectory()) yield* walk(root, childRel, patterns, warn);
    else if (e.isFile()) yield childRel;
  }
}

function hashFile(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 16);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}

export function findDuplicates(root, { minSize = 1, ignore = [] } = {}, warn = (message) => { void message; }) {
  const bySize = new Map();
  for (const rel of walk(root, '', ignore, warn)) {
    let size;
    try { size = fs.lstatSync(path.join(root, rel)).size; } catch (err) { warn(`cannot stat ${rel}: ${err.code}`); continue; }
    if (size === 0 || size < minSize) continue;
    if (!bySize.has(size)) bySize.set(size, []);
    bySize.get(size).push(rel);
  }
  const groups = [];
  for (const [size, files] of bySize) {
    if (files.length < 2) continue;
    const byHash = new Map();
    for (const rel of files) {
      let hash;
      try { hash = hashFile(path.join(root, rel)); } catch (err) { warn(`cannot read ${rel}: ${err.code || err.message}`); continue; }
      if (!byHash.has(hash)) byHash.set(hash, []);
      byHash.get(hash).push(rel);
    }
    for (const [hash, same] of byHash) {
      if (same.length > 1) groups.push({ hash, size, files: same.sort(cmp) });
    }
  }
  const waste = (g) => g.size * (g.files.length - 1);
  groups.sort((a, b) => waste(b) - waste(a) || cmp(a.files[0], b.files[0]));
  return { groups, wasted: groups.reduce((s, g) => s + waste(g), 0) };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function formatText({ groups, wasted }) {
  if (!groups.length) return 'No duplicates found.';
  const blocks = groups.map((g) =>
    `${g.size} bytes x ${g.files.length} copies, ${g.size * (g.files.length - 1)} bytes wasted  sha256:${g.hash}\n` +
    g.files.map((f) => `  ${f}`).join('\n'));
  return `${blocks.join('\n\n')}\n\nTotal wasted: ${wasted} bytes`;
}

export function main(argv, out = process.stdout, err = process.stderr) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    err.write(`dupfind: ${e.message}\n\n${USAGE}\n`);
    return 2;
  }
  if (opts.help) { out.write(USAGE + '\n'); return 0; }
  let stat;
  try { stat = fs.statSync(opts.dir); } catch { stat = null; }
  if (!stat || !stat.isDirectory()) {
    err.write(`dupfind: ${opts.dir} is not a folder\n`);
    return 2;
  }
  const result = findDuplicates(opts.dir, opts, (msg) => err.write(`dupfind: warning: ${msg}\n`));
  out.write((opts.json ? JSON.stringify(result) : formatText(result)) + '\n');
  return result.groups.length ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
