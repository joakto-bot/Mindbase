import test from 'node:test';
import assert from 'node:assert/strict';
import { fileHeader, messageParts } from '../src/chat/attachments.mjs';

test('image alone and mixed attachments with code', () => {
  const ref = fileHeader + '\n- .mindbase/pasted/a.png';
  assert.deepEqual(messageParts(ref), { text: '', files: ['.mindbase/pasted/a.png'] });
  const code = '\n\nSelected code from a.js (lines 1-1):\n```\nx\n```';
  assert.deepEqual(messageParts('Look\n\n' + ref + '\n- a.js' + code),
    { text: 'Look' + code, files: ['.mindbase/pasted/a.png', 'a.js'] });
});

test('ordinary text and incomplete references stay visible', () => {
  for (const text of ['hello', fileHeader + '\n- ', fileHeader + '\n- a.png\nmore']) {
    assert.deepEqual(messageParts(text), { text, files: [] });
  }
});
