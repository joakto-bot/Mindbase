import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, translate } from './engines.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('Codex project reader batches ranges and rejects traversal in resumed Plan chats', () => {
  const fileRoot = fileURLToPath(new URL('.', import.meta.url));
  const { args } = command('codex', { fileRoot, permissionMode: 'plan', resumeId: 'test', prompt: '' });
  const prefix = 'mcp_servers.mindbase_files.args=';
  const cli = JSON.parse(args.find(a => a.startsWith(prefix)).slice(prefix.length));
  const files = [{ path: 'engines.test.mjs', start: 2, end: 2 }, { path: '../PROJECT.md' }, { path: 'engines.mjs', end: 1 }];
  const input = JSON.stringify({ id: 1, method: 'tools/call', params: { name: 'read_files', arguments: { files } } }) + '\n';
  const { result } = JSON.parse(execFileSync(process.execPath, cli, { input, windowsHide: true }));
  assert.match(result.content[0].text.trim(), /2: import assert.*;$/);
  assert.match(result.content[1].text, /project-relative/);
  assert.match(result.content[2].text, /1: \/\//);
});

test('codex exec --json lines become session, tool and text events', () => {
  const r = translate('codex', [
    { type: 'thread.started', thread_id: 't-1' },
    { type: 'item.started', item: { id: 'c1', type: 'command_execution', command: 'ls', status: 'in_progress' } },
    { type: 'item.completed', item: { id: 'c1', type: 'command_execution', command: 'ls', aggregated_output: 'a.txt', exit_code: 0, status: 'completed' } },
    { type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: 'Done.' } },
    { type: 'turn.completed', usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 7 } },
  ]);
  assert.deepEqual(r.events.map((e) => e.t), ['session', 'tool', 'toolResult', 'text']);
  assert.equal(r.events[0].id, 't-1');
  assert.equal(r.events[1].name, 'Bash');
  assert.equal(r.events[2].isError, false);
  assert.deepEqual(r.usage, { in: 60, out: 7, cacheRead: 40 });
});

test('codex turn.failed marks the turn as failed', () => {
  const r = translate('codex', [{ type: 'turn.failed', error: { message: 'usage limit reached' } }]);
  assert.equal(r.failed, true);
  assert.equal(r.error, 'usage limit reached');
});

test('gemini stream-json deltas are joined into one text before a tool call', () => {
  const r = translate('gemini', [
    { type: 'init', session_id: 's-9', model: 'gemini-2.5-pro' },
    { type: 'message', role: 'assistant', content: 'Let me ', delta: true },
    { type: 'message', role: 'assistant', content: 'look.', delta: true },
    { type: 'tool_use', tool_name: 'read_file', tool_id: 'x1', parameters: { path: 'a' } },
    { type: 'tool_result', tool_id: 'x1', status: 'success', output: 'hi' },
    { type: 'result', status: 'success', stats: { input_tokens: 5, output_tokens: 3 } },
  ]);
  const kinds = r.events.filter((e) => e.t !== 'delta').map((e) => e.t);
  assert.deepEqual(kinds, ['session', 'text', 'tool', 'toolResult']);
  assert.equal(r.events.find((e) => e.t === 'text').text, 'Let me look.');
  assert.deepEqual(r.usage, { in: 5, out: 3, cacheRead: 0 });
});

test('copilot plain output becomes text; stray non-JSON lines are ignored elsewhere', () => {
  assert.equal(translate('copilot', ['Hello', 'world']).events.at(-1).text, 'Hello\nworld');
  assert.deepEqual(translate('gemini', ['Loaded cached credentials.']).events, []);
});
