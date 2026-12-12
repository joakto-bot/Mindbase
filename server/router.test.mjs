import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePick, validateParts, strongestEntry, orchestratorEntry, describeModels, routePrompt, splitPrompt, withPick, planParts, lanePrompt, summaryPrompt, cliErrorText, takeOnce } from './router.mjs';
import { parseJsonAnswer } from './util.mjs';

const PM = [{ provider: 'subscription', model: 'opus' }, { provider: 'subscription', model: 'haiku' }, { provider: 'or1', model: 'qwen/qwen3-coder:free' }];

test('validatePick accepts a project model', () => {
  assert.deepEqual(validatePick({ provider: 'or1', model: 'qwen/qwen3-coder:free', why: 'cheap' }, PM), { provider: 'or1', model: 'qwen/qwen3-coder:free', why: 'cheap' });
});
test('validatePick rejects models outside the project', () => {
  assert.equal(validatePick({ provider: 'subscription', model: 'sonnet' }, PM), null);
  assert.equal(validatePick('nonsense', PM), null);
  assert.equal(validatePick(null, PM), null);
});
test('validatePick treats a missing provider as subscription', () => {
  assert.equal(validatePick({ model: 'haiku' }, PM).provider, 'subscription');
});
test('validateParts replaces bad models with the fallback and caps at 8', () => {
  const parts = Array.from({ length: 10 }, (_, i) => ({ task: `t${i}`, provider: 'x', model: 'y' }));
  const out = validateParts({ parts }, PM, PM[0]);
  assert.equal(out.length, 8);
  assert.deepEqual([out[0].provider, out[0].model], ['subscription', 'opus']);
});
test('validateParts drops empty tasks and returns [] for junk', () => {
  assert.deepEqual(validateParts({ parts: [{ task: '  ' }] }, PM, PM[0]), []);
  assert.deepEqual(validateParts('x', PM, PM[0]), []);
});
test('strongestEntry prefers opus on the subscription', () => {
  assert.deepEqual(strongestEntry([{ id: 'subscription', kind: 'subscription' }], PM), { provider: 'subscription', model: 'opus' });
  assert.deepEqual(strongestEntry([{ id: 'or1', kind: 'openrouter' }], [PM[2]]), PM[2]);
  assert.equal(strongestEntry([], []), null);
});
test('orchestratorEntry falls back when the saved provider is gone', () => {
  const s = { 'models.orchestrator': { provider: 'gone', model: 'm' } };
  assert.deepEqual(orchestratorEntry(s, [{ id: 'subscription', kind: 'subscription' }], PM), { provider: 'subscription', model: 'opus' });
});
test('orchestratorEntry keeps a saved entry whose provider exists', () => {
  const s = { 'models.orchestrator': { provider: 'or1', model: 'm' } };
  assert.deepEqual(orchestratorEntry(s, [{ id: 'or1', kind: 'openrouter' }], PM), { provider: 'or1', model: 'm' });
});
test('parseJsonAnswer reads the CLI json envelope and bare JSON in prose', () => {
  assert.deepEqual(parseJsonAnswer(JSON.stringify({ result: 'ok {"model":"haiku"} done' })), { model: 'haiku' });
  assert.throws(() => parseJsonAnswer('no json here'));
});
test('prompts name every project model and ask for JSON only', () => {
  const text = describeModels(PM, [{ id: 'subscription', kind: 'subscription', name: 'Claude' }, { id: 'or1', kind: 'openrouter', name: 'OpenRouter' }]);
  assert.match(text, /subscription\/opus/);
  assert.match(text, /or1\/qwen\/qwen3-coder:free.*free/);
  assert.match(routePrompt('fix a typo', text, PM[0]), /"provider"/);
  assert.match(splitPrompt('build it', text), /"parts"/);
});
test('withPick switches the model and keeps the route', () => {
  assert.deepEqual(withPick({ route: 'auto', provider: 'subscription', model: 'opus', permissionMode: 'acceptEdits' }, { provider: 'or1', model: 'q', why: 'x' }), { route: 'auto', provider: 'or1', model: 'q', permissionMode: 'acceptEdits' });
});
test('planParts with one project model does not ask the orchestrator', async () => {
  const out = await planParts('x', [PM[0]], { ask: () => { throw new Error('must not call'); }, fallback: PM[0] });
  assert.equal(out.length, 1);
  assert.equal(out[0].model, 'opus');
  assert.equal(out[0].task, 'x');
});
test('planParts returns [] when the orchestrator answers junk', async () => {
  assert.deepEqual(await planParts('x', PM, { ask: async () => 'junk', fallback: PM[0] }), []);
});
test('planParts uses the validated parts of the answer', async () => {
  const out = await planParts('x', PM, { ask: async () => ({ parts: [{ task: 'a', provider: 'or1', model: 'qwen/qwen3-coder:free' }, { task: 'b', model: 'nope' }] }), fallback: PM[0] });
  assert.deepEqual(out.map((p) => p.model), ['qwen/qwen3-coder:free', 'opus']);
});
test('lanePrompt names the agent and the other parts', () => {
  const t = lanePrompt(1, [{ task: 'a' }, { task: 'b' }]);
  assert.match(t, /agent 2 of 2/);
  assert.match(t, /1\. a/);
  assert.match(t, /Your task: b/);
});
test('cliErrorText turns the CLI json envelope into its message', () => {
  assert.equal(cliErrorText(JSON.stringify({ is_error: true, result: 'Not logged in · Please run /login', usage: {} })), 'Not logged in · Please run /login');
  assert.equal(cliErrorText('spawn claude ENOENT'), 'spawn claude ENOENT');
  assert.equal(cliErrorText('x'.repeat(500)).length, 200);
});
test('takeOnce uses a one-message pick from the project and clears it', () => {
  const r = takeOnce({ route: 'auto', provider: 'subscription', model: 'opus', autoOnce: { provider: 'subscription', model: 'haiku' } }, PM);
  assert.deepEqual(r.pick, { provider: 'subscription', model: 'haiku', why: 'your pick for this message' });
  assert.deepEqual(r.options, { route: 'auto', provider: 'subscription', model: 'haiku' });
});
test('takeOnce ignores a missing or foreign pick but still clears it', () => {
  assert.equal(takeOnce({ route: 'auto' }, PM).pick, null);
  const r = takeOnce({ route: 'auto', model: 'opus', autoOnce: { provider: 'x', model: 'y' } }, PM);
  assert.equal(r.pick, null);
  assert.equal('autoOnce' in r.options, false);
});

test('summaryPrompt keeps the end of each report, marks errors and asks for JSON', () => {
  const t = summaryPrompt('build it', [
    { task: 'api', model: 'Opus', text: `${'x'.repeat(30000)}\nFINAL api done` },
    { task: 'ui', model: 'Sonnet', text: '', error: 'process exited' },
  ]);
  assert.match(t, /FINAL api done/);
  assert.match(t, /Agent 2 \(Sonnet\): ui/);
  assert.match(t, /ended with an error: process exited/);
  assert.match(t, /\(no answer\)/);
  assert.match(t, /"summary"/);
  assert.ok(t.length < 30000);
});
