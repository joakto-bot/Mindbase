import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortNewest } from './providers.mjs';

test('sortNewest puts dated models first, newest first, then the rest in input order', () => {
  assert.deepEqual(sortNewest([{ id: 'a' }, { id: 'b', created: 1 }, { id: 'c', created: 5 }]).map((m) => m.id), ['c', 'b', 'a']);
});
test('sortNewest keeps the order of a list without dates', () => {
  assert.deepEqual(sortNewest([{ id: 'x' }, { id: 'y' }, { id: 'z' }]).map((m) => m.id), ['x', 'y', 'z']);
});
test('sortNewest accepts ISO dates and does not change its input', () => {
  const list = [{ id: 'old', created: '2024-01-01T00:00:00Z' }, { id: 'new', created: '2026-05-01T00:00:00Z' }];
  assert.deepEqual(sortNewest(list).map((m) => m.id), ['new', 'old']);
  assert.equal(list[0].id, 'old');
});
