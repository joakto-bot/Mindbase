import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { savePastedText } from '../server/files.mjs';

test('paste keeps exact UTF-8 text in a unique project attachment', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-text-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const text = '  \u0142\r\n'.repeat(1000);
  const { path } = savePastedText({ dir }, { text });
  assert.match(path, /^\.mindbase\/pasted\/[^/]+\.txt$/);
  assert.equal(readFileSync(join(dir, path), 'utf8'), text);
  assert.notEqual(savePastedText({ dir }, { text }).path, path);
  assert.throws(() => savePastedText({ dir }, { text: '' }));
  assert.throws(() => savePastedText({ dir }, { text: 'a'.repeat(8388609) }));
});
