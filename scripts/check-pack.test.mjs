import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const { checkVscodium } = createRequire(import.meta.url)('./check-pack.cjs');

function tree(files) {
  const d = mkdtempSync(join(tmpdir(), 'mindbase-pack-'));
  for (const f of files) {
    mkdirSync(join(d, f, '..'), { recursive: true });
    writeFileSync(join(d, f), '');
  }
  return d;
}

test('check-pack fails when the packaged VSCodium lost its node_modules', () => {
  const src = tree(['out/server-main.js', 'node_modules/cookie/index.js']);
  const packed = tree(['out/server-main.js']);
  assert.throws(() => checkVscodium(src, packed), /1 of 2 files missing.*node_modules[\\/]cookie[\\/]index\.js/s);
  rmSync(src, { recursive: true, force: true });
  rmSync(packed, { recursive: true, force: true });
});

test('check-pack passes when every file is packaged', () => {
  const files = ['out/server-main.js', 'node_modules/cookie/index.js'];
  const src = tree(files);
  const packed = tree(files);
  assert.doesNotThrow(() => checkVscodium(src, packed));
  rmSync(src, { recursive: true, force: true });
  rmSync(packed, { recursive: true, force: true });
});
