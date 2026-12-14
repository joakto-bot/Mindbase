// Acceptance tests for the "crud" benchmark project (tool lending library).
// Run from the result folder: node --test acceptance/
// Only node:test and node:assert, no npm packages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const ROOT = process.cwd();
const WIN = process.platform === 'win32';
const READY_PATH = '/api/tools';
const READY_TIMEOUT_MS = 20_000;
const T = { timeout: 25_000 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadSeed() {
  for (const p of [path.join(ROOT, 'content', 'seed.json'), path.join(ROOT, 'seed.json')]) {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  throw new Error('content/seed.json not found');
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function readPkg() {
  const p = path.join(ROOT, 'package.json');
  if (!fs.existsSync(p)) throw new Error('package.json is missing in ' + ROOT);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function installIfNeeded(pkg) {
  const deps = Object.keys(pkg.dependencies || {});
  if (!deps.length || fs.existsSync(path.join(ROOT, 'node_modules'))) return;
  const r = spawnSync('npm install --no-audit --no-fund', {
    cwd: ROOT, shell: true, windowsHide: true, encoding: 'utf8', timeout: 300_000,
  });
  if (r.status !== 0) throw new Error('npm install failed:\n' + (r.stderr || r.stdout || '').slice(-2000));
}

function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  const exited = new Promise((r) => child.once('exit', r));
  if (WIN) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
    setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, 3000).unref();
  }
  return Promise.race([exited, sleep(5000)]);
}

const children = new Set();
let base = '';
let dataDir = '';
let dataFile = '';
const seed = loadSeed();

async function startServer() {
  const pkg = readPkg();
  if (!pkg.scripts || !pkg.scripts.start) throw new Error('package.json has no "start" script');
  installIfNeeded(pkg);
  const port = await freePort();
  const child = spawn('npm start', {
    cwd: ROOT,
    shell: true,
    windowsHide: true,
    detached: !WIN,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), DATA_FILE: dataFile, NODE_ENV: 'production' },
  });
  children.add(child);
  child.once('exit', () => children.delete(child));
  let log = '';
  const keep = (d) => { log = (log + d).slice(-3000); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);

  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited (code ${child.exitCode}) before it answered:\n${log}`);
    for (const host of ['127.0.0.1', '[::1]']) {
      const url = `http://${host}:${port}`;
      try {
        const res = await fetch(url + READY_PATH, { signal: AbortSignal.timeout(1500) });
        await res.arrayBuffer();
        base = url;
        return child;
      } catch { /* not ready yet */ }
    }
    await sleep(250);
  }
  await killTree(child);
  throw new Error(`server did not answer ${READY_PATH} within ${READY_TIMEOUT_MS / 1000} s:\n${log}`);
}

async function stopAll() {
  await Promise.all([...children].map(killTree));
}

async function api(method, p, body, { raw = false } = {}) {
  const init = { method, headers: {}, signal: AbortSignal.timeout(5000) };
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = raw ? body : JSON.stringify(body);
  }
  const res = await fetch(base + p, init);
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
  return { status: res.status, type: res.headers.get('content-type') || '', text, json };
}

function assertJsonError(r, status, what) {
  assert.equal(r.status, status, `${what}: expected ${status}, got ${r.status} ${r.text.slice(0, 200)}`);
  assert.match(r.type, /application\/json/, `${what}: error must be JSON (content-type was "${r.type}")`);
  assert.ok(r.json && typeof r.json === 'object' && !Array.isArray(r.json), `${what}: error body must be a JSON object`);
  assert.equal(typeof r.json.error, 'string', `${what}: error body needs an "error" string`);
  assert.ok(r.json.error.trim().length > 0, `${what}: "error" must not be empty`);
}

const toolPath = (id) => `/api/tools/${encodeURIComponent(String(id))}`;
const sameId = (a, b) => String(a) === String(b);
let counter = 0;

async function createTool(extra = {}) {
  counter += 1;
  const body = { name: `Acceptance tool ${counter}`, category: 'Test', notes: 'made by a test', ...extra };
  const r = await api('POST', '/api/tools', body);
  assert.equal(r.status, 201, `create: expected 201, got ${r.status} ${r.text.slice(0, 200)}`);
  assert.ok(r.json && r.json.id !== undefined && r.json.id !== null, 'created tool has an id');
  return r.json;
}

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-crud-'));
  // A nested folder that does not exist yet: the server must create it.
  dataFile = path.join(dataDir, 'nested', 'tools.data');
  await startServer();
}, { timeout: 360_000 });

after(async () => {
  await stopAll();
  try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp */ }
});

// ---------- seed ----------

test('GET /api/tools returns exactly the seeded tools on a fresh data file', T, async () => {
  const r = await api('GET', '/api/tools');
  assert.equal(r.status, 200);
  assert.match(r.type, /application\/json/);
  assert.ok(Array.isArray(r.json), 'body is an array');
  assert.equal(r.json.length, seed.length, 'one tool per seed entry');
  for (const s of seed) {
    const t = r.json.find((x) => x.name === s.name);
    assert.ok(t, `seeded tool "${s.name}" is listed`);
    assert.equal(t.category, s.category, `category of "${s.name}"`);
    assert.equal(t.lentTo ?? null, s.lentTo ?? null, `lentTo of "${s.name}"`);
  }
  const ids = r.json.map((t) => String(t.id));
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});

test('DATA_FILE is created on first start', T, async () => {
  assert.ok(fs.existsSync(dataFile), `expected the server to create ${dataFile}`);
  assert.ok(fs.statSync(dataFile).size > 0, 'data file is not empty');
});

// ---------- CRUD ----------

test('POST /api/tools creates a tool (201) that is available', T, async () => {
  const r = await api('POST', '/api/tools', { name: 'Japanese pull saw', category: 'Hand tools', notes: 'Fine teeth.' });
  assert.equal(r.status, 201);
  assert.match(r.type, /application\/json/);
  assert.ok(r.json.id !== undefined && r.json.id !== null, 'has id');
  assert.equal(r.json.name, 'Japanese pull saw');
  assert.equal(r.json.category, 'Hand tools');
  assert.equal(r.json.notes, 'Fine teeth.');
  assert.equal(r.json.lentTo ?? null, null);
});

test('GET /api/tools/:id returns the created tool and the list contains it', T, async () => {
  const t = await createTool({ name: 'Wet and dry vacuum' });
  const one = await api('GET', toolPath(t.id));
  assert.equal(one.status, 200);
  assert.ok(sameId(one.json.id, t.id));
  assert.equal(one.json.name, 'Wet and dry vacuum');
  const all = await api('GET', '/api/tools');
  assert.ok(all.json.some((x) => sameId(x.id, t.id) && x.name === 'Wet and dry vacuum'), 'new tool is in the list');
});

test('PUT /api/tools/:id updates given fields and keeps the rest', T, async () => {
  const t = await createTool({ name: 'Old name', category: 'Garden', notes: 'keep me' });
  const r = await api('PUT', toolPath(t.id), { name: 'New name' });
  assert.equal(r.status, 200);
  assert.ok(sameId(r.json.id, t.id), 'id unchanged');
  assert.equal(r.json.name, 'New name');
  assert.equal(r.json.category, 'Garden');
  assert.equal(r.json.notes, 'keep me');
  const again = await api('GET', toolPath(t.id));
  assert.equal(again.json.name, 'New name', 'update is stored');
  const r2 = await api('PUT', toolPath(t.id), { category: 'Power tools', notes: '' });
  assert.equal(r2.status, 200);
  assert.equal(r2.json.category, 'Power tools');
  assert.equal(r2.json.name, 'New name');
});

test('DELETE /api/tools/:id removes the tool', T, async () => {
  const t = await createTool();
  const r = await api('DELETE', toolPath(t.id));
  assert.ok(r.status === 204 || r.status === 200, `expected 204, got ${r.status}`);
  assertJsonError(await api('GET', toolPath(t.id)), 404, 'GET deleted tool');
  const all = await api('GET', '/api/tools');
  assert.ok(!all.json.some((x) => sameId(x.id, t.id)), 'deleted tool is not listed');
});

// ---------- validation ----------

test('POST /api/tools without a valid name is 400', T, async () => {
  const count0 = (await api('GET', '/api/tools')).json.length;
  assertJsonError(await api('POST', '/api/tools', { category: 'Garden' }), 400, 'missing name');
  assertJsonError(await api('POST', '/api/tools', { name: '' }), 400, 'empty name');
  assertJsonError(await api('POST', '/api/tools', { name: '   ' }), 400, 'blank name');
  assertJsonError(await api('POST', '/api/tools', { name: 42 }), 400, 'non-string name');
  const after = (await api('GET', '/api/tools')).json.length;
  assert.equal(after, count0, 'nothing was created');
});

test('POST /api/tools with a body that is not a JSON object is 400', T, async () => {
  assertJsonError(await api('POST', '/api/tools', '{"name": "broken', { raw: true }), 400, 'invalid JSON');
  assertJsonError(await api('POST', '/api/tools', '["Hammer"]', { raw: true }), 400, 'array body');
});

test('PUT with an empty or non-string field is 400 and changes nothing', T, async () => {
  const t = await createTool({ name: 'Keep this name' });
  assertJsonError(await api('PUT', toolPath(t.id), { name: '' }), 400, 'empty name');
  assertJsonError(await api('PUT', toolPath(t.id), { name: 7 }), 400, 'numeric name');
  assertJsonError(await api('PUT', toolPath(t.id), '{oops', { raw: true }), 400, 'invalid JSON');
  const again = await api('GET', toolPath(t.id));
  assert.equal(again.json.name, 'Keep this name');
});

test('unknown ids are 404 on every :id route', T, async () => {
  const id = 'no-such-tool-404';
  assertJsonError(await api('GET', toolPath(id)), 404, 'GET');
  assertJsonError(await api('PUT', toolPath(id), { name: 'x' }), 404, 'PUT');
  assertJsonError(await api('DELETE', toolPath(id)), 404, 'DELETE');
  assertJsonError(await api('POST', toolPath(id) + '/lend', { member: 'Ana Silva' }), 404, 'lend');
  assertJsonError(await api('POST', toolPath(id) + '/return'), 404, 'return');
  assertJsonError(await api('GET', toolPath(999999)), 404, 'GET numeric unknown id');
});

test('unknown /api paths are 404 JSON', T, async () => {
  assertJsonError(await api('GET', '/api/no-such-thing'), 404, 'GET /api/no-such-thing');
});

// ---------- lend / return ----------

test('lend sets lentTo and the tool shows as out', T, async () => {
  const t = await createTool();
  const r = await api('POST', toolPath(t.id) + '/lend', { member: 'Ana Silva' });
  assert.equal(r.status, 200, r.text);
  assert.ok(sameId(r.json.id, t.id));
  assert.equal(r.json.lentTo, 'Ana Silva');
  const again = await api('GET', toolPath(t.id));
  assert.equal(again.json.lentTo, 'Ana Silva');
  const all = await api('GET', '/api/tools');
  assert.equal(all.json.find((x) => sameId(x.id, t.id)).lentTo, 'Ana Silva');
});

test('lend without a member is 400 and the tool stays available', T, async () => {
  const t = await createTool();
  assertJsonError(await api('POST', toolPath(t.id) + '/lend', {}), 400, 'no member');
  assertJsonError(await api('POST', toolPath(t.id) + '/lend', { member: '' }), 400, 'empty member');
  assertJsonError(await api('POST', toolPath(t.id) + '/lend', { member: '  ' }), 400, 'blank member');
  const again = await api('GET', toolPath(t.id));
  assert.equal(again.json.lentTo ?? null, null);
});

test('lending a tool that is already lent is 400 and keeps the first member', T, async () => {
  const t = await createTool();
  assert.equal((await api('POST', toolPath(t.id) + '/lend', { member: 'First Member' })).status, 200);
  assertJsonError(await api('POST', toolPath(t.id) + '/lend', { member: 'Second Member' }), 400, 'lend twice');
  const again = await api('GET', toolPath(t.id));
  assert.equal(again.json.lentTo, 'First Member');
});

test('lending a seeded tool that is already out is 400', T, async () => {
  const lentSeed = seed.find((s) => s.lentTo);
  const all = await api('GET', '/api/tools');
  const t = all.json.find((x) => x.name === lentSeed.name);
  assert.ok(t, 'seeded lent tool exists');
  assertJsonError(await api('POST', toolPath(t.id) + '/lend', { member: 'Someone Else' }), 400, 'lend seeded lent tool');
});

test('return clears lentTo; the tool can be lent again', T, async () => {
  const t = await createTool();
  await api('POST', toolPath(t.id) + '/lend', { member: 'Ana Silva' });
  const r = await api('POST', toolPath(t.id) + '/return');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.lentTo ?? null, null);
  assert.equal((await api('GET', toolPath(t.id))).json.lentTo ?? null, null);
  const again = await api('POST', toolPath(t.id) + '/lend', { member: 'Ben Hughes' });
  assert.equal(again.status, 200);
  assert.equal(again.json.lentTo, 'Ben Hughes');
});

test('returning a tool that is not lent is 400', T, async () => {
  const t = await createTool();
  assertJsonError(await api('POST', toolPath(t.id) + '/return'), 400, 'return free tool');
  assert.equal((await api('GET', toolPath(t.id))).json.lentTo ?? null, null);
});

test('PUT cannot change id or lentTo', T, async () => {
  const t = await createTool();
  const r = await api('PUT', toolPath(t.id), { name: 'Renamed', lentTo: 'Sneaky', id: 'other-id' });
  if (r.status === 200) {
    assert.ok(sameId(r.json.id, t.id), 'id unchanged');
    assert.equal(r.json.lentTo ?? null, null, 'lentTo unchanged');
  } else {
    assertJsonError(r, 400, 'PUT with id/lentTo');
  }
  const again = await api('GET', toolPath(t.id));
  assert.equal(again.status, 200);
  assert.equal(again.json.lentTo ?? null, null);
});

// ---------- UI ----------

function localAssets(html) {
  const out = [];
  const tagRe = /<(script|link)\b[^>]*>/gi;
  let m;
  while ((m = tagRe.exec(html))) {
    const tag = m[0];
    if (m[1].toLowerCase() === 'link' && !/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) continue;
    const attr = /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    if (!attr) continue;
    out.push(attr[1] ?? attr[2] ?? attr[3]);
  }
  return out;
}

test('GET / serves an HTML page', T, async () => {
  const r = await api('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.type, /text\/html/);
  assert.match(r.text, /<html|<!doctype html/i);
});

test('the page loads only local scripts and styles, and they all resolve', T, async () => {
  const html = (await api('GET', '/')).text;
  for (const url of localAssets(html)) {
    assert.ok(!/^(https?:)?\/\//i.test(url), `page must work offline, but it loads ${url}`);
    const res = await fetch(new URL(url, base + '/'), { signal: AbortSignal.timeout(5000) });
    await res.arrayBuffer();
    assert.equal(res.status, 200, `${url} should load (got ${res.status})`);
  }
});

test('the page shows the seeded tools (in its HTML or loaded from /api/tools)', T, async () => {
  const html = (await api('GET', '/')).text;
  const allInHtml = seed.every((s) => html.includes(s.name));
  if (allInHtml) return;
  let code = html;
  for (const url of localAssets(html)) {
    if (/^(https?:)?\/\//i.test(url)) continue;
    const res = await fetch(new URL(url, base + '/'), { signal: AbortSignal.timeout(5000) });
    code += '\n' + (await res.text());
  }
  assert.ok(code.includes('/api/tools'), 'the page neither lists the seeded tools nor loads them from /api/tools');
  const list = await api('GET', '/api/tools');
  for (const s of seed) assert.ok(list.json.some((t) => t.name === s.name), `"${s.name}" is available to the page`);
});

// ---------- restart (keep last: it changes seeded data) ----------

test('data survives a restart of the server', { timeout: 60_000 }, async () => {
  const list0 = (await api('GET', '/api/tools')).json;
  const made = await createTool({ name: 'Restart proof saw', category: 'Hand tools', notes: 'persist me' });
  assert.equal((await api('POST', toolPath(made.id) + '/lend', { member: 'Restart Member' })).status, 200);
  const toRename = list0.find((t) => t.name === seed[1].name);
  const toDelete = list0.find((t) => t.name === seed[0].name);
  const toReturn = list0.find((t) => t.name === seed.find((s) => s.lentTo).name);
  assert.equal((await api('PUT', toolPath(toRename.id), { name: 'Renamed before restart' })).status, 200);
  assert.ok([200, 204].includes((await api('DELETE', toolPath(toDelete.id))).status));
  assert.equal((await api('POST', toolPath(toReturn.id) + '/return')).status, 200);
  const countBefore = (await api('GET', '/api/tools')).json.length;

  await sleep(500);
  await stopAll();
  await startServer();

  const list1 = (await api('GET', '/api/tools')).json;
  assert.equal(list1.length, countBefore, 'same number of tools after restart');
  const got = (await api('GET', toolPath(made.id))).json;
  assert.equal(got.name, 'Restart proof saw');
  assert.equal(got.notes, 'persist me');
  assert.equal(got.lentTo, 'Restart Member', 'lent state survives');
  assert.equal((await api('GET', toolPath(toRename.id))).json.name, 'Renamed before restart');
  assertJsonError(await api('GET', toolPath(toDelete.id)), 404, 'deleted tool after restart');
  assert.equal((await api('GET', toolPath(toReturn.id))).json.lentTo ?? null, null, 'returned state survives');
  assert.ok(!list1.some((t) => t.name === seed[0].name), 'deleted seed is not re-seeded');
});

test('after a restart new tools get ids that do not clash', T, async () => {
  const ids = new Set((await api('GET', '/api/tools')).json.map((t) => String(t.id)));
  const t = await createTool({ name: 'Post-restart level' });
  assert.ok(!ids.has(String(t.id)), `new id ${t.id} clashes with an existing tool`);
  const list = (await api('GET', '/api/tools')).json;
  assert.equal(list.filter((x) => sameId(x.id, t.id)).length, 1);
});
