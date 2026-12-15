import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { findFiles } from './file-finder.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
test('Polish project hints prioritize chat code and skip unrelated messages', async () => {
  const paths = await findFiles(root, 'popraw wygląd czatu', true);
  assert.ok(paths.includes('src/chat/ChatPanel.jsx'));
  assert.ok(paths.includes('src/styles/chat.css'));
  assert.ok(paths.length <= 5 && !paths.some(p => p.startsWith('memory/')));
  assert.deepEqual(await findFiles(root, 'dziękuję', true), []);
});
test('explicit paths and partial filename lookup', async () => {
  assert.equal((await findFiles(root, 'edit server/file-finder.mjs', true))[0], 'server/file-finder.mjs');
  assert.ok((await findFiles(root, 'chatpan')).includes('src/chat/ChatPanel.jsx'));
});
