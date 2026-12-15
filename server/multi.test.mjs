import test from 'node:test';
import assert from 'node:assert/strict';
import { multiAllows, multiLead } from './router.mjs';
import { command } from './engines.mjs';

test('Multi keeps the active Codex account unless a lead was configured', () => {
  const providers = [{ id: 'subscription', kind: 'subscription' }, { id: 'work', kind: 'codex' }];
  const current = { provider: 'work', model: 'gpt' };
  const opus = { provider: 'subscription', model: 'opus' };
  assert.deepEqual(multiLead({}, providers, [opus, current], current), current);
  assert.deepEqual(multiLead({}, providers, [opus], current), opus);
  assert.deepEqual(multiLead({ 'models.orchestrator': opus }, providers, [current], opus), current);
  assert.equal(multiLead({}, providers, [{ provider: 'offline', model: 'gpt' }], opus), undefined);
  assert.equal(multiAllows([current], { model: 'haiku' }), false);
  assert.equal(multiAllows([current], { provider: 'work', model: 'default' }), false);
  assert.equal(multiAllows([current], current), true);
  assert.deepEqual(multiLead({ 'models.orchestrator': opus }, providers, [], current), opus);
  assert.equal(multiLead({}, providers, [], { provider: 'work' }).model, 'default');
});

test('Codex attaches Multi tools only when requested, including resumed turns', () => {
  const agents = { script: 'C:\\project files\\agents.mjs', token: 'private-value' };
  for (const resumeId of [null, 'thread']) {
    const { args } = command('codex', { agents, resumeId });
    assert.ok(args.includes('mcp_servers.agents.required=true'));
    assert.ok(args.includes('mcp_servers.agents.args=' + JSON.stringify(['--no-warnings', agents.script])));
    assert.ok(!args.join(' ').includes(agents.token));
    assert.ok(args.includes('resume') === !!resumeId);
    assert.ok(!command('codex', { resumeId }).args.join(' ').includes('mcp_servers'));
  }
});
