import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toOpenAI, fromOpenAI, pipeStream } from './openai-bridge.mjs';

test('toOpenAI maps system, tool calls and tool results in OpenAI order', () => {
  const r = toOpenAI({
    model: 'm',
    max_tokens: 100,
    stream: true,
    system: [{ type: 'text', text: 'Be brief.' }],
    tools: [{ name: 'Read', description: 'Read a file', input_schema: { type: 'object', properties: { path: { type: 'string' } } } }, { type: 'web_search_20250305', name: 'web_search' }],
    messages: [
      { role: 'user', content: 'Read a.txt' },
      { role: 'assistant', content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: 'Reading.' }, { type: 'tool_use', id: 't1', name: 'Read', input: { path: 'a.txt' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: 'hello' }] }, { type: 'text', text: 'Now answer.' }] },
    ],
  });
  assert.deepEqual(r.messages[0], { role: 'system', content: 'Be brief.' });
  assert.equal(r.messages[2].tool_calls[0].function.arguments, '{"path":"a.txt"}');
  assert.equal(r.messages[2].content, 'Reading.');
  assert.deepEqual(r.messages[3], { role: 'tool', tool_call_id: 't1', content: 'hello' });
  assert.deepEqual(r.messages[4], { role: 'user', content: 'Now answer.' });
  assert.equal(r.tools.length, 1, 'server tools without a schema are dropped');
  assert.deepEqual(r.stream_options, { include_usage: true });
});

test('fromOpenAI turns tool calls into tool_use blocks', () => {
  const m = fromOpenAI({ choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'c1', function: { name: 'Read', arguments: '{"path":"x"}' } }] } }], usage: { prompt_tokens: 5, completion_tokens: 2 } }, 'm');
  assert.equal(m.stop_reason, 'tool_use');
  assert.deepEqual(m.content[0], { type: 'tool_use', id: 'c1', name: 'Read', input: { path: 'x' } });
  assert.deepEqual(m.usage, { input_tokens: 5, output_tokens: 2 });
});

test('pipeStream emits Anthropic events for text then a streamed tool call', async () => {
  const lines = [
    { choices: [{ delta: { content: 'Hi' } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'Read', arguments: '' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"path":' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"x"}' } }] }, finish_reason: 'tool_calls' }] },
    { choices: [], usage: { prompt_tokens: 9, completion_tokens: 4 } },
  ];
  const raw = `${lines.map((l) => `data: ${JSON.stringify(l)}\n\n`).join('')}data: [DONE]\n\n`;
  const body = [new TextEncoder().encode(raw.slice(0, 40)), new TextEncoder().encode(raw.slice(40))];
  const ev = [];
  await pipeStream(body, 'm', (e, d) => ev.push([e, d]));
  assert.deepEqual(ev.map(([e]) => e), ['message_start', 'content_block_start', 'content_block_delta', 'content_block_stop', 'content_block_start', 'content_block_delta', 'content_block_delta', 'content_block_stop', 'message_delta', 'message_stop']);
  assert.equal(ev[4][1].content_block.name, 'Read');
  assert.equal(ev[5][1].delta.partial_json + ev[6][1].delta.partial_json, '{"path":"x"}');
  assert.equal(ev[8][1].delta.stop_reason, 'tool_use');
  assert.deepEqual(ev[8][1].usage, { input_tokens: 9, output_tokens: 4 });
});

test('cache reads are counted once for OpenAI and DeepSeek', () => {
  for (const details of [{ prompt_tokens_details: { cached_tokens: 7 } }, { prompt_cache_hit_tokens: 7 }]) {
    const m = fromOpenAI({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 10, ...details } }, 'm');
    assert.deepEqual(m.usage, { input_tokens: 3, cache_read_input_tokens: 7, output_tokens: 0 });
  }
});
