import test from 'node:test';
import assert from 'node:assert/strict';
import { latestContext } from './codex-context.mjs';

test('context uses the latest request, ignoring cumulative usage and partial lines', () => {
  const line = total_tokens => JSON.stringify({ payload: { type: 'token_count', info: {
    total_token_usage: { input_tokens: 1508000 }, last_token_usage: { total_tokens }, model_context_window: 258400,
  } } });
  assert.deepEqual(latestContext([line(90000), line(15561), '{"type":"token_count"'].join('\n')),
    { context: 15561, contextWindow: 258400 });
  assert.equal(latestContext(line(undefined)), null);
});
