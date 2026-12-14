import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parsePlan, saveAgentTasks } from './projects.mjs';

const marker = '<!-- tasks-12345678 -->';
test('agent tasks preserve existing statuses, sections and CRLF across retries', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mindbase-tasks-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'PROJECT.md');
  writeFileSync(file, '## Goals\r\n- [ ] Goal\r\n  - [x] A\r\n## Zadania\r\n- [~] B\r\n## Log\r\n');
  const reply = marker + '\n- [ ] A\n- [ ] B\n- [ ] C\n- [ ] C\n- [ ] D\n<promise>DONE</promise>';
  assert.equal(saveAgentTasks({ dir }, reply, marker), 2);
  assert.equal(saveAgentTasks({ dir }, reply, marker), 0);
  const src = readFileSync(file, 'utf8');
  assert.ok(src.endsWith('- [~] B\r\n- [ ] C\r\n- [ ] D\r\n## Log\r\n'));
  assert.equal(parsePlan(src).goals[0].tasks[0].status, 'done');
});

test('drafts, stale markers and Quick Chat cannot append tasks', () => {
  const reply = marker + '\n- [ ] Draft';
  assert.equal(saveAgentTasks({}, '- [ ] Draft', marker), undefined);
  assert.equal(saveAgentTasks({}, reply, 'old'), undefined);
  assert.equal(saveAgentTasks({ kind: 'quick' }, reply, marker), undefined);
  assert.throws(() => saveAgentTasks({}, marker + '\n## Log', marker), /Invalid/);
});
