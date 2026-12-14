import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldPick, pickerWarning } from './chat-priority.mjs';

const chat = { status: 'running', options: { autoPick: true } };
test('failed picker stays off until explicit retry and hides CLI payload', () => {
  const failed = {...chat, pickFailed:true};
  assert.equal(shouldPick(chat, false), true);
  assert.equal(shouldPick(failed, false), false);
  assert.equal(shouldPick(failed, true), true);
  const warning = pickerWarning(new Error('{"session_id":"abc","terminal_reason":"api_error"}'));
  assert.match(warning, /API error/);
  assert.doesNotMatch(warning, /session_id|abc|\{/);
});
