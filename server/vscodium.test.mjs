import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolveServer, cleanupDownloads } from './vscodium.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'mindbase-vsc-'));
const serverAt = (dir) => {
  mkdirSync(join(dir, 'out'), { recursive: true });
  writeFileSync(join(dir, 'out', 'server-main.js'), '');
};
// A bundle in <res>/vscodium and/or a download in <root>/<version>, as the installer and install() leave them.
function setup({ bundle = false, download = false } = {}) {
  const res = tmp();
  const root = tmp();
  if (bundle) {
    serverAt(join(res, 'vscodium'));
    writeFileSync(join(res, 'vscodium', 'version.json'), JSON.stringify({ version: '1.0.0' }));
  }
  if (download) {
    serverAt(join(root, '0.9.0'));
    writeFileSync(join(root, 'current.json'), JSON.stringify({ version: '0.9.0', dir: join(root, '0.9.0') }));
  }
  return { res, root, done: () => [res, root].forEach((d) => rmSync(d, { recursive: true, force: true })) };
}

test('resolve prefers bundle', () => {
  const t = setup({ bundle: true, download: true });
  assert.deepEqual(resolveServer(t.res, t.root, null), { version: '1.0.0', dir: join(t.res, 'vscodium'), bundled: true });
  t.done();
});

test('resolve falls back when no bundle', () => {
  const t = setup({ download: true });
  assert.deepEqual(resolveServer(t.res, t.root, null), { version: '0.9.0', dir: join(t.root, '0.9.0'), bundled: false });
  t.done();
});

test('resolve with undefined resourcesDir', () => {
  const t = setup({ download: true });
  assert.equal(resolveServer(undefined, t.root, null).bundled, false);
  t.done();
});

test('resolve returns null when nothing installed', () => {
  const t = setup();
  assert.equal(resolveServer(t.res, t.root, null), null);
  t.done();
});

test('cleanup keeps data and extensions', () => {
  const t = setup({ download: true });
  mkdirSync(join(t.root, 'data'));
  writeFileSync(join(t.root, 'data', 'x'), '');
  mkdirSync(join(t.root, 'extensions'));
  writeFileSync(join(t.root, 'extensions', 'y'), '');
  writeFileSync(join(t.root, 'old.tar.gz.part'), '');
  cleanupDownloads(t.root);
  assert.deepEqual(readdirSync(t.root).sort(), ['data', 'extensions']);
  assert.ok(existsSync(join(t.root, 'data', 'x')) && existsSync(join(t.root, 'extensions', 'y')));
  t.done();
});

test('install is a no-op when bundled', async () => {
  const t = setup({ bundle: true });
  const prev = process.resourcesPath;
  process.resourcesPath = t.res;
  try {
    const mod = await import(`./vscodium.mjs?t=${Date.now()}`);
    const st = await mod.install();
    assert.equal(st.bundled, true);
    assert.equal(st.installed, true);
    assert.equal(st.download, null);
  } finally {
    process.resourcesPath = prev;
    t.done();
  }
});

test('cleanup is best-effort when an entry cannot be deleted', () => {
  const t = setup({ download: true });
  mkdirSync(join(t.root, 'data'));
  const remove = (p, opts) => {
    if (p.endsWith('0.9.0')) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    rmSync(p, opts);
  };
  assert.doesNotThrow(() => cleanupDownloads(t.root, remove));
  assert.deepEqual(readdirSync(t.root).sort(), ['0.9.0', 'data']);
  t.done();
});

test('resolve uses build/vscodium in development before a download', () => {
  const t = setup({ download: true });
  const dev = tmp();
  serverAt(dev);
  writeFileSync(join(dev, 'version.json'), JSON.stringify({ version: '1.1.0' }));
  assert.deepEqual(resolveServer(undefined, t.root, dev), { version: '1.1.0', dir: dev, bundled: false });
  assert.equal(resolveServer(t.res, t.root, join(dev, 'missing')).version, '0.9.0');
  t.done();
  rmSync(dev, { recursive: true, force: true });
});
