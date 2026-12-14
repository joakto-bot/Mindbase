import test from 'node:test';
import assert from 'node:assert/strict';
import { priorityQuestion, shouldPick, pickerWarning } from './chat-priority.mjs';

const chat = { status: 'running', options: { autoPick: true } };
test('short status requests take priority only in running ordinary chats', () => {
  for (const text of ['wytlumacz co robiles', 'Wytłumacz co robisz?', 'co się tu dzieje??', 'What did you do?']) {
    assert.equal(priorityQuestion(chat, text), true);
    assert.equal(shouldPick(chat, text, false), false);
  }
  for (const text of ['dalej', 'co robisz? popraw testy', 'explain this file']) assert.equal(priorityQuestion(chat, text), false);
  for (const extra of [{status:'waiting'}, {status:'permission'}, {loop:{active:true}}, {options:{route:'multi'}}])
    assert.equal(priorityQuestion({...chat,...extra}, 'co robisz'), false);
});
test('failed picker stays off until explicit retry and hides CLI payload', () => {
  const failed = {...chat, pickFailed:true};
  assert.equal(shouldPick(chat, 'dalej', false), true);
  assert.equal(shouldPick(failed, 'dalej', false), false);
  assert.equal(shouldPick(failed, 'dalej', true), true);
  const warning = pickerWarning(new Error('{"session_id":"abc","terminal_reason":"api_error"}'));
  assert.match(warning, /API error/);
  assert.doesNotMatch(warning, /session_id|abc|\{/);
});
