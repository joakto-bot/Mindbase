import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isLimitError, parseReset, applyRateLimit, markExhausted, usable, pickEntry, wakeTime, retryDelay, copyClaudeSession, claudeSlug } from './failover.mjs';

const NOW = new Date('2026-12-11T12:00:00').getTime();
const MIN = 60e3;

test('limit errors are recognised per app, ordinary errors are not', () => {
  assert.ok(isLimitError('subscription', 'Claude AI usage limit reached|1760000000'));
  assert.ok(isLimitError('subscription', "You've hit your limit · resets 3pm (Europe/Warsaw)"));
  assert.ok(isLimitError('openrouter', '5-hour limit reached ∙ resets 3pm'));
  assert.ok(isLimitError('codex', "You've hit your usage limit. Try again in 2 hours."));
  assert.ok(isLimitError('gemini', 'Error 429: RESOURCE_EXHAUSTED'));
  assert.ok(!isLimitError('subscription', 'The Claude process exited with code 1'));
  assert.ok(!isLimitError('codex', 'permission denied'));
  assert.ok(!isLimitError('codex', ''));
});

test('reset times are read from the message', () => {
  assert.equal(parseReset('usage limit reached|1760000000', NOW), 1760000000000);
  assert.equal(parseReset('Try again in 2 hours.', NOW), NOW + 120 * MIN);
  assert.equal(parseReset('retry in 45 minutes', NOW), NOW + 45 * MIN);
  assert.equal(parseReset('resets 3pm', NOW), new Date('2026-12-11T15:00:00').getTime());
  assert.equal(parseReset('resets at 9:30', NOW), new Date('2026-12-12T09:30:00').getTime()); // already passed today
  assert.equal(parseReset('limit reached', NOW), null);
});

test('rate limit events mark an account exhausted until reset and clear it after', () => {
  const st = {};
  applyRateLimit(st, 'subscription', { status: 'allowed', utilization: 0.5, resetsAt: NOW / 1000 + 3600, rateLimitType: 'five_hour' }, NOW);
  assert.equal(usable(st, 'subscription', NOW).ok, true);
  applyRateLimit(st, 'subscription', { status: 'allowed_warning', utilization: 0.96, resetsAt: NOW / 1000 + 3600, rateLimitType: 'five_hour' }, NOW);
  assert.deepEqual(usable(st, 'subscription', NOW, 0.95).why, 'near');
  assert.equal(usable(st, 'subscription', NOW, 0.99).ok, true);
  applyRateLimit(st, 'subscription', { status: 'rejected', resetsAt: NOW / 1000 + 3600, rateLimitType: 'five_hour' }, NOW);
  assert.equal(usable(st, 'subscription', NOW).why, 'exhausted');
  assert.equal(usable(st, 'subscription', NOW + 3601e3).ok, true); // after reset the window no longer counts
});

test('unknown reset times back off 30, 60, then 120 minutes', () => {
  const st = {};
  assert.equal(markExhausted(st, 'codex', {}, NOW).until, NOW + 30 * MIN);
  assert.equal(markExhausted(st, 'codex', {}, NOW).until, NOW + 60 * MIN);
  assert.equal(markExhausted(st, 'codex', {}, NOW).until, NOW + 120 * MIN);
  assert.equal(markExhausted(st, 'codex', {}, NOW).until, NOW + 120 * MIN);
  assert.equal(retryDelay(0), 30 * MIN);
  assert.equal(markExhausted(st, 'gemini', { until: NOW + 5 * MIN }, NOW).until, NOW + 5 * MIN);
});

test('the chat model goes first, then the fallback order, skipping exhausted and tried accounts', () => {
  const st = {};
  const home = { provider: 'subscription', model: 'opus' };
  const queue = [{ provider: 'subscription', model: 'opus' }, { provider: 'subscription-2', model: 'opus' }, { provider: 'codex', model: 'gpt-5.1-codex' }];
  assert.deepEqual(pickEntry({ home, queue, state: st, now: NOW }), home);
  markExhausted(st, 'subscription', { until: NOW + 60 * MIN }, NOW);
  assert.deepEqual(pickEntry({ home, queue, state: st, now: NOW }), queue[1]);
  assert.deepEqual(pickEntry({ home, queue, state: st, now: NOW, tried: new Set(['subscription-2']) }), queue[2]);
  assert.deepEqual(pickEntry({ home, queue, state: st, now: NOW, exists: (id) => id !== 'subscription-2' }), queue[2]);
  markExhausted(st, 'subscription-2', { until: NOW + 20 * MIN }, NOW);
  markExhausted(st, 'codex', { until: NOW + 90 * MIN }, NOW);
  assert.equal(pickEntry({ home, queue, state: st, now: NOW }), null);
  // wake at the earliest reset plus a minute
  assert.equal(wakeTime({ home, queue, state: st, now: NOW }), NOW + 21 * MIN);
  // back to the chat's own account once it has reset
  assert.deepEqual(pickEntry({ home, queue, state: st, now: NOW + 61 * MIN }), home);
});

test('a Claude conversation file is copied to the other account', () => {
  const root = mkdtempSync(join(tmpdir(), 'mb-failover-'));
  const a = join(root, 'a');
  const b = join(root, 'b');
  const cwd = 'C:\\Work\\my project';
  mkdirSync(join(a, 'projects', claudeSlug(cwd)), { recursive: true });
  writeFileSync(join(a, 'projects', claudeSlug(cwd), 's1.jsonl'), '{"x":1}\n');
  assert.equal(claudeSlug(cwd), 'C--Work-my-project');
  assert.equal(copyClaudeSession(a, b, cwd, 's1'), true);
  assert.equal(readFileSync(join(b, 'projects', claudeSlug(cwd), 's1.jsonl'), 'utf8'), '{"x":1}\n');
  assert.equal(copyClaudeSession(a, b, cwd, 'missing'), false);
});
