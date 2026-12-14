import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, createStore } from '../server.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-library-'));
const server = createServer(createStore(path.join(dir, 'tools.json')));
await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Expected TCP address');
const base = `http://127.0.0.1:${address.port}`;
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
};

test('create, lend, return, delete', async () => {
  const made = await call('POST', '/api/tools', { name: 'Chisel set' });
  assert.equal(made.status, 201);
  assert.equal((await call('POST', `/api/tools/${made.body.id}/lend`, { member: 'Ana' })).body.lentTo, 'Ana');
  assert.equal((await call('POST', `/api/tools/${made.body.id}/lend`, { member: 'Ben' })).status, 400);
  assert.equal((await call('POST', `/api/tools/${made.body.id}/return`)).body.lentTo, null);
  assert.equal((await call('DELETE', `/api/tools/${made.body.id}`)).status, 204);
  assert.equal((await call('GET', `/api/tools/${made.body.id}`)).status, 404);
});

test('rejects a tool without a name', async () => {
  const r = await call('POST', '/api/tools', { category: 'x' });
  assert.equal(r.status, 400);
  assert.equal(typeof r.body.error, 'string');
});
