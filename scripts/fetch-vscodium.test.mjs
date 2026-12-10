import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { isUnpacked } from './fetch-vscodium.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'mindbase-vsc-'));
const server = (d) => {
  mkdirSync(join(d, 'out'), { recursive: true });
  writeFileSync(join(d, 'out', 'server-main.js'), '');
};
const version = (d, v) => writeFileSync(join(d, 'version.json'), JSON.stringify({ version: v }));

test('isUnpacked needs version.json and server-main.js', () => {
  const onlyServer = tmp();
  server(onlyServer);
  assert.equal(isUnpacked(onlyServer, '1.0.0'), false);

  const onlyVersion = tmp();
  version(onlyVersion, '1.0.0');
  assert.equal(isUnpacked(onlyVersion, '1.0.0'), false);

  const both = tmp();
  server(both);
  version(both, '1.0.0');
  assert.equal(isUnpacked(both, '1.0.0'), true);
  assert.equal(isUnpacked(both, '1.0.1'), false);

  assert.equal(isUnpacked(join(both, 'missing'), '1.0.0'), false);
  for (const d of [onlyServer, onlyVersion, both]) rmSync(d, { recursive: true, force: true });
});
