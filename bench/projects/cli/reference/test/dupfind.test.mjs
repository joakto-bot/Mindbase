import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findDuplicates, globToRegExp, parseArgs } from '../bin/dupfind.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dupfind-own-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('finds a nested duplicate pair', () => {
  fs.mkdirSync(path.join(dir, 'a'));
  fs.writeFileSync(path.join(dir, 'a', 'one.txt'), 'same');
  fs.writeFileSync(path.join(dir, 'two.txt'), 'same');
  fs.writeFileSync(path.join(dir, 'other.txt'), 'diff');
  const r = findDuplicates(dir);
  assert.deepEqual(r.groups.map((g) => g.files), [['a/one.txt', 'two.txt']]);
  assert.equal(r.wasted, 4);
});

test('glob rules', () => {
  assert.ok(globToRegExp('**/x.js').re.test('x.js'));
  assert.ok(globToRegExp('**/x.js').re.test('a/b/x.js'));
  assert.ok(!globToRegExp('*.js').re.test('a/x.js'));
  assert.ok(globToRegExp('a?.txt').re.test('ab.txt'));
});

test('argument errors', () => {
  assert.throws(() => parseArgs([]));
  assert.throws(() => parseArgs(['d', '--min-size', 'x']));
  assert.throws(() => parseArgs(['d', '--nope']));
  assert.equal(parseArgs(['--min-size', '5', 'd']).minSize, 5);
});
