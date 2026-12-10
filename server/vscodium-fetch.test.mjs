import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ASSET, releaseUrl, sha256, findRoot } from './vscodium-fetch.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'mindbase-vsc-'));

test('sha256 of a known file', async () => {
  const d = tmp();
  const f = join(d, 'abc.txt');
  writeFileSync(f, 'abc');
  assert.equal(await sha256(f), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  rmSync(d, { recursive: true, force: true });
});

test('findRoot finds nested server', () => {
  const d = tmp();
  mkdirSync(join(d, 'a', 'b', 'out'), { recursive: true });
  writeFileSync(join(d, 'a', 'b', 'out', 'server-main.js'), '');
  assert.equal(findRoot(d), join(d, 'a', 'b'));
  const empty = tmp();
  assert.equal(findRoot(empty), null);
  rmSync(d, { recursive: true, force: true });
  rmSync(empty, { recursive: true, force: true });
});

test('releaseUrl', () => {
  assert.equal(releaseUrl('1.2.3', 'x.tar.gz'), 'https://github.com/VSCodium/vscodium/releases/download/1.2.3/x.tar.gz');
});

test('ASSET matches only the Windows x64 web server', () => {
  assert.ok(ASSET.test('vscodium-reh-web-win32-x64-1.96.2.24355.tar.gz'));
  assert.ok(!ASSET.test('vscodium-reh-web-linux-x64-1.96.2.tar.gz'));
});
