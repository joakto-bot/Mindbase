import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { turnModels, modelsFromJson, recordUsage, readUsage, summarize } from './usage.mjs';

// Real shapes from two turns of one `claude -p --input-format stream-json` process (modelUsage is cumulative).
const first = { 'claude-haiku-5-5': { inputTokens: 2, outputTokens: 3, cacheReadInputTokens: 649, cacheCreationInputTokens: 3435, costUSD: 0.00069519 } };
const second = { 'claude-haiku-5-5': { inputTokens: 4, outputTokens: 6, cacheReadInputTokens: 4151, cacheCreationInputTokens: 7762, costUSD: 0.00159731 } };

test('turnModels returns the difference between cumulative snapshots', () => {
  const d = turnModels(second, first)['claude-haiku-5-5'];
  assert.equal(d.in, 2);
  assert.equal(d.out, 3);
  assert.equal(d.cacheRead, 3502);
  assert.equal(d.cacheWrite, 4327);
  assert.ok(Math.abs(d.cost - 0.00090212) < 1e-9);
});

test('turnModels with no previous snapshot returns the whole value', () => {
  assert.equal(turnModels(first)['claude-haiku-5-5'].cacheWrite, 3435);
});

test('turnModels treats a smaller total as a restarted counter and skips unchanged models', () => {
  assert.equal(turnModels(first, second)['claude-haiku-5-5'].out, 3);
  assert.deepEqual(turnModels(first, first), {});
  assert.deepEqual(turnModels(undefined), {});
});

test('modelsFromJson reads one-shot JSON output and tolerates garbage', () => {
  assert.equal(modelsFromJson(JSON.stringify({ result: 'x', modelUsage: first }))['claude-haiku-5-5'].in, 2);
  assert.deepEqual(modelsFromJson('not json'), {});
});

test('recordUsage appends lines that readUsage reads back, skipping empty turns and bad lines', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'mb-usage-')), 'usage.jsonl');
  recordUsage({ projectId: 'p1', source: 'chat', models: turnModels(first) }, file);
  recordUsage({ projectId: 'p1', source: 'chat', models: {} }, file);
  writeFileSync(file, '{broken\n', { flag: 'a' });
  recordUsage({ projectId: 'p2', source: 'autopick', models: turnModels(second, first) }, file);
  const list = readUsage(file);
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((e) => e.source), ['chat', 'autopick']);
});

test('summarize groups by day, project, model and source within the range', () => {
  const now = new Date(2026, 11, 10, 15, 0, 0);
  const m = (out, cost) => ({ opus: { in: 1, out, cacheRead: 10, cacheWrite: 5, cost } });
  const entries = [
    { ts: new Date(2026, 11, 10, 9).toISOString(), projectId: 'a', source: 'chat', models: m(100, 1) },
    { ts: new Date(2026, 11, 9, 9).toISOString(), projectId: 'b', source: 'autopick', models: m(10, 0.1) },
    { ts: new Date(2026, 11, 1, 9).toISOString(), projectId: 'a', source: 'chat', models: m(1000, 5) }, // outside 7 days
  ];
  const s = summarize(entries, { days: 7, now });
  assert.equal(s.byDay.length, 7);
  assert.equal(s.byDay.at(-1).day, '2026-12-10');
  assert.equal(s.byDay.at(-1).out, 100);
  assert.equal(s.byDay.at(-2).out, 10);
  assert.equal(s.totals.out, 110);
  assert.equal(s.totals.turns, 2);
  assert.deepEqual(s.byProject.map((x) => x.id), ['a', 'b']);
  assert.deepEqual(s.bySource.map((x) => x.id), ['chat', 'autopick']);
  assert.equal(s.byModel[0].id, 'opus');
  assert.equal(s.byModel[0].turns, 2);
});
