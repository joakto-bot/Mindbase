import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { budgetStatus, writerStopReason, advance, repair, visualIssues } from './autopilot.mjs';
import { snapshot, timeline } from './checkpoints.mjs';

test('resuming a blocked writer respects usage and the original run limits', () => {
  const run = { started: Date.now(), minutes: 1, iter: 2, turns: 2, max: 4, tokenLimit: 100, usdLimit: 5 };
  assert.equal(writerStopReason(run), null);
  for (const [change, reason] of [
    [{ unmetered: true }, 'Usage unavailable'],
    [{ tokens: 101 }, 'tokens budget reached'],
    [{ usd: 5 }, 'USD budget reached'],
    [{ turns: 4 }, 'turns budget reached'],
    [{ started: run.started - 60000 }, 'time budget reached'],
    [{ iter: 5 }, 'Iteration budget reached'],
  ]) assert.equal(writerStopReason({ ...run, ...change }), reason);
});

test('pilot runs checks, repairs a finding and gets independent review of the revised patch', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pilot test '));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 4 }));
  const p = { dir, config: { models: [{model:'writer'}, {model:'critic'}] } };
  writeFileSync(join(dir,'package.json'), JSON.stringify({ scripts: {test: 'node -v'} }));
  const run = { goal:'add app', phase:'spec', fixes:0, base:(await snapshot(p)).commit };
  let reviews = 0;
  const step = () => advance(run, p, {model:'writer'}, new AbortController().signal, () => {}, {
    review: async (prompt, {entry}) => {
      assert.equal(entry.model, 'critic');
      assert.match(prompt, /app.js/);
      return { findings: reviews++ ? [] : [{ file:'app.js', line:1, issue:'wrong result' }] };
    }
  });
  await step();
  assert.equal(run.phase, 'plan');
  await step();
  assert.equal(run.phase, 'implement');
  writeFileSync(join(dir,'app.js'), 'export default 0');
  await step();
  assert.equal(run.phase, 'fix');
  writeFileSync(join(dir,'app.js'), 'export default 1');
  await step();
  assert.ok(run.finished);
  assert.equal((await timeline(p)).length, 3);
});

test('pilot enforces repair ceiling and reports visual failures', () => {
  const run = { fixes: 0 };
  for (let i=0;i<3;i++) repair(run, 'test failed ' + i);
  assert.throws(() => repair(run, 'test failed'), /Three/);
  assert.match(visualIssues({ audits:[{width:390,overflowX:true},{width:1280}] }), /390px/);
  assert.throws(() => visualIssues({}), /Incomplete/);
});

test('repeat detector pauses before the final retry', () => {
  const run = {fixes:0};
  repair(run,'same');
  repair(run,'same');
  assert.throws(() => repair(run,'same'), /Same failure/);
  assert.equal(run.phase,'fix');
});

test('budget warnings and limits include elapsed time and reported usage', () => {
  const run = {started:0, minutes:1, tokenLimit:100, tokens:80, usdLimit:5, usd:4, max:5, iter:4};
  assert.deepEqual(budgetStatus(run,48000).warning,['time','tokens','USD','turns']);
  assert.equal(budgetStatus(run,60000).reached,'time');
  assert.equal(budgetStatus({...run,tokens:100},1).reached,'tokens');
  assert.equal(budgetStatus({...run,usd:5},1).reached,'USD');
});
