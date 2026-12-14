// Acceptance tests for the "cli" benchmark project (dupfind).
// Run from the result folder: node --test acceptance/
// Fixture trees are built in a temp folder at test time.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'bin', 'dupfind.mjs');
const WIN = process.platform === 'win32';
const T = { timeout: 25_000 };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-dupfind-'));
const restore = [];

after(() => {
  for (const fn of restore.splice(0)) { try { fn(); } catch { /* best effort */ } }
  try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp */ }
});

const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
let n = 0;

// tree: { 'rel/path.txt': 'content' | Buffer }
function makeTree(tree = {}) {
  const dir = path.join(TMP, `t${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, data] of Object.entries(tree)) {
    const p = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, data);
  }
  return dir;
}

function requireCli() {
  assert.ok(fs.existsSync(CLI), `bin/dupfind.mjs is missing in ${ROOT}`);
}

function run(...args) {
  requireCli();
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 20_000, windowsHide: true });
  if (r.error) throw r.error;
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function runJson(...args) {
  const r = run(...args, '--json');
  let json;
  try { json = JSON.parse(r.out); } catch { assert.fail(`--json stdout is not one JSON object:\n${r.out.slice(0, 500)}\nstderr: ${r.err.slice(0, 500)}`); }
  assert.ok(json && Array.isArray(json.groups), 'JSON has a "groups" array');
  assert.equal(typeof json.wasted, 'number', 'JSON has a numeric "wasted"');
  return { ...r, json };
}

const filesOf = (json) => json.groups.map((g) => g.files);
const big = (ch, size) => Buffer.alloc(size, ch);

// ---------- arguments ----------

test('--help prints usage and exits 0', T, () => {
  const r = run('--help');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /dupfind/i);
  assert.match(r.out, /--min-size/);
  assert.match(r.out, /--json/);
  assert.match(r.out, /--ignore/);
});

test('no folder argument exits 2 with a message on stderr', T, () => {
  const r = run();
  assert.equal(r.code, 2);
  assert.ok(r.err.trim().length > 0, 'stderr explains the problem');
});

test('a folder that does not exist, or a file instead of a folder, exits 2', T, () => {
  const missing = run(path.join(TMP, 'no-such-folder'));
  assert.equal(missing.code, 2);
  assert.ok(missing.err.trim().length > 0);
  const dir = makeTree({ 'a.txt': 'x' });
  const notDir = run(path.join(dir, 'a.txt'));
  assert.equal(notDir.code, 2);
});

test('unknown options, bad --min-size values and two folders exit 2', T, () => {
  const dir = makeTree({ 'a.txt': 'same', 'b.txt': 'same' });
  assert.equal(run(dir, '--frobnicate').code, 2, 'unknown option');
  assert.equal(run(dir, '--min-size').code, 2, '--min-size without a value');
  assert.equal(run(dir, '--min-size', 'abc').code, 2, '--min-size abc');
  assert.equal(run(dir, '--min-size', '-5').code, 2, '--min-size -5');
  assert.equal(run(dir, '--min-size', '1.5').code, 2, '--min-size 1.5');
  assert.equal(run(dir, '--ignore').code, 2, '--ignore without a pattern');
  assert.equal(run(dir, dir).code, 2, 'two folders');
});

// ---------- basic results ----------

test('empty folder: exit 0 and an empty result', T, () => {
  const dir = makeTree();
  const r = runJson(dir);
  assert.equal(r.code, 0);
  assert.deepEqual(r.json, { groups: [], wasted: 0 });
});

test('no duplicates: exit 0 and an empty result', T, () => {
  const dir = makeTree({ 'a.txt': 'alpha', 'b.txt': 'bravo', 'sub/c.txt': 'charlie' });
  const r = runJson(dir);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json, { groups: [], wasted: 0 });
  const text = run(dir);
  assert.equal(text.code, 0);
});

test('nested duplicates: exit 1, relative / paths sorted, sha256 hash, size and wasted', T, () => {
  const body = 'The quick brown fox jumps over the lazy dog\n';
  const dir = makeTree({
    'zeta.txt': body,
    'docs/a.txt': body,
    'docs/deep/er/copy.txt': body,
    'unique.txt': 'only one of me',
  });
  const r = runJson(dir);
  assert.equal(r.code, 1, r.err);
  assert.equal(r.json.groups.length, 1);
  const g = r.json.groups[0];
  assert.deepEqual(g.files, ['docs/a.txt', 'docs/deep/er/copy.txt', 'zeta.txt']);
  assert.equal(g.hash, sha(body));
  assert.equal(g.size, Buffer.byteLength(body));
  assert.equal(r.json.wasted, Buffer.byteLength(body) * 2);
});

test('same size but different content is not a duplicate', T, () => {
  const dir = makeTree({ 'a.bin': big(0x41, 4096), 'b.bin': Buffer.concat([big(0x41, 4095), Buffer.from('B')]) });
  const r = runJson(dir);
  assert.equal(r.code, 0);
  assert.deepEqual(r.json.groups, []);
});

test('groups are sorted by wasted bytes, largest first, and wasted is the total', T, () => {
  const dir = makeTree({
    // 3 x 100 bytes -> 200 wasted
    'small/1.dat': big(0x61, 100), 'small/2.dat': big(0x61, 100), 'small/3.dat': big(0x61, 100),
    // 2 x 1000 bytes -> 1000 wasted
    'large/x.dat': big(0x62, 1000), 'large/y.dat': big(0x62, 1000),
    // 2 x 500 bytes -> 500 wasted
    'mid/p.dat': big(0x63, 500), 'mid/q.dat': big(0x63, 500),
  });
  const r = runJson(dir);
  assert.equal(r.code, 1);
  assert.deepEqual(filesOf(r.json), [
    ['large/x.dat', 'large/y.dat'],
    ['mid/p.dat', 'mid/q.dat'],
    ['small/1.dat', 'small/2.dat', 'small/3.dat'],
  ]);
  assert.deepEqual(r.json.groups.map((g) => g.size), [1000, 500, 100]);
  assert.equal(r.json.wasted, 1700);
});

test('text output lists every duplicate path, biggest group first, and the total', T, () => {
  const dir = makeTree({
    'large/x.dat': big(0x62, 1000), 'large/y.dat': big(0x62, 1000),
    'small/1.dat': big(0x61, 100), 'small/2.dat': big(0x61, 100),
    'alone.dat': big(0x63, 100),
  });
  const r = run(dir);
  assert.equal(r.code, 1, r.err);
  const lines = r.out.split(/\r?\n/).map((l) => l.trim());
  for (const f of ['large/x.dat', 'large/y.dat', 'small/1.dat', 'small/2.dat']) {
    assert.ok(lines.some((l) => l.endsWith(f)), `"${f}" is printed on its own line`);
  }
  assert.ok(!r.out.includes('alone.dat'), 'unique files are not printed');
  assert.ok(r.out.indexOf('large/x.dat') < r.out.indexOf('small/1.dat'), 'bigger waste first');
  assert.ok(r.out.includes('1100'), 'total wasted bytes (1100) are printed');
  const none = run(makeTree({ 'a.txt': 'one', 'b.txt': 'two' }));
  assert.equal(none.code, 0);
  assert.match(none.out, /no duplicates/i);
});

// ---------- options and edge cases ----------

test('0-byte files are never reported, even with --min-size 0', T, () => {
  const dir = makeTree({ 'empty1': '', 'empty2': '', 'sub/empty3': '' });
  const r = runJson(dir);
  assert.equal(r.code, 0);
  assert.deepEqual(r.json.groups, []);
  const r0 = runJson(dir, '--min-size', '0');
  assert.equal(r0.code, 0);
  assert.deepEqual(r0.json.groups, []);
});

test('--min-size skips smaller files and keeps files of exactly N bytes', T, () => {
  const dir = makeTree({
    'tiny/a.txt': 'abc', 'tiny/b.txt': 'abc', // 3 bytes
    'ten/a.txt': '0123456789', 'ten/b.txt': '0123456789', // 10 bytes
  });
  const all = runJson(dir);
  assert.equal(all.json.groups.length, 2);
  const r = runJson('--min-size', '10', dir); // option before the folder
  assert.equal(r.code, 1);
  assert.deepEqual(filesOf(r.json), [['ten/a.txt', 'ten/b.txt']]);
  assert.equal(r.json.wasted, 10);
  const none = runJson(dir, '--min-size', '11');
  assert.equal(none.code, 0);
  assert.deepEqual(none.json.groups, []);
});

test('--ignore skips matching files (name pattern at any depth, path pattern, repeatable)', T, () => {
  const dir = makeTree({
    'keep/a.txt': 'same text', 'keep/b.txt': 'same text',
    'logs/app.log': 'log line', 'deep/x/y/app.log': 'log line',
    'vendor/lib.js': 'library', 'vendor/sub/lib.js': 'library', 'src/lib.js': 'library',
    'node_modules/pkg/index.js': 'module', 'tools/node_modules/pkg/index.js': 'module',
  });
  const base = runJson(dir);
  assert.equal(base.json.groups.length, 4, 'four groups without --ignore');
  const r = runJson(dir, '--ignore', '*.log', '--ignore', 'vendor/**', '--ignore', 'node_modules');
  assert.equal(r.code, 1, r.err);
  assert.deepEqual(filesOf(r.json), [['keep/a.txt', 'keep/b.txt']]);
  const onlyLogs = runJson(dir, '--ignore', '*.log');
  assert.equal(onlyLogs.json.groups.length, 3);
  assert.ok(!onlyLogs.out.includes('app.log'), '*.log matches at any depth');
});

test('symlinked files are not followed or reported', T, (t) => {
  requireCli();
  const dir = makeTree({ 'real.txt': 'linked content', 'copy.txt': 'linked content' });
  try {
    fs.symlinkSync(path.join(dir, 'real.txt'), path.join(dir, 'link.txt'), 'file');
  } catch (err) {
    if (err.code === 'EPERM' || err.code === 'EACCES') return t.skip('cannot create file symlinks here (' + err.code + ')');
    throw err;
  }
  const r = runJson(dir);
  assert.equal(r.code, 1, r.err);
  assert.deepEqual(filesOf(r.json), [['copy.txt', 'real.txt']]);
});

test('directory links are not followed (a link loop does not hang or repeat files)', T, () => {
  requireCli();
  const dir = makeTree({ 'sub/a.txt': 'loop content', 'b.txt': 'loop content' });
  // Junctions need no special rights on Windows; elsewhere use a dir symlink.
  fs.symlinkSync(dir, path.join(dir, 'sub', 'back-to-root'), WIN ? 'junction' : 'dir');
  fs.symlinkSync(path.join(dir, 'sub'), path.join(dir, 'sub-link'), WIN ? 'junction' : 'dir');
  const r = runJson(dir);
  assert.equal(r.code, 1, r.err);
  assert.deepEqual(filesOf(r.json), [['b.txt', 'sub/a.txt']]);
});

test('an unreadable file is skipped with a warning and the scan goes on', T, (t) => {
  requireCli();
  const dir = makeTree({ 'a.txt': 'shared bytes!', 'b.txt': 'shared bytes!', 'locked.txt': 'shared bytes!' });
  const locked = path.join(dir, 'locked.txt');
  if (WIN) {
    const r = spawnSync('icacls', [locked, '/deny', '*S-1-1-0:(RD)'], { stdio: 'ignore', windowsHide: true });
    restore.push(() => spawnSync('icacls', [locked, '/remove:d', '*S-1-1-0'], { stdio: 'ignore', windowsHide: true }));
    if (r.status !== 0) return t.skip('icacls could not deny read access');
  } else {
    fs.chmodSync(locked, 0o000);
    restore.push(() => fs.chmodSync(locked, 0o644));
  }
  try {
    fs.readFileSync(locked);
    return t.skip('the file is still readable (running as root/admin?)');
  } catch { /* unreadable, as wanted */ }
  const r = runJson(dir);
  assert.equal(r.code, 1, `expected exit 1, got ${r.code}; stderr: ${r.err}`);
  assert.deepEqual(filesOf(r.json), [['a.txt', 'b.txt']]);
  assert.ok(r.err.trim().length > 0, 'a warning is printed on stderr');
});
