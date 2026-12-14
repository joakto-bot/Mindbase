// Lets Claude Code talk to APIs that only speak the OpenAI chat format (NVIDIA, Groq, DeepSeek, Mistral, Together…).
// Claude Code sends Anthropic Messages requests to Mindbase's own server (/llm/<provider id>/v1/messages); this
// module turns them into /chat/completions calls and turns the answer (streamed or not, with tool calls) back into
// the Anthropic format. Nothing extra has to be installed or started.
import { randomBytes } from 'node:crypto';

// Claude Code authenticates to the bridge with this token; the provider's real key never leaves the server.
export const BRIDGE_TOKEN = `mb-${randomBytes(24).toString('hex')}`;

const text = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => (b?.type === 'text' ? b.text : '')).join('') : '');

function imagePart(b) {
  const s = b.source || {};
  const url = s.type === 'base64' ? `data:${s.media_type};base64,${s.data}` : s.url;
  return url ? { type: 'image_url', image_url: { url } } : null;
}

// ---------- request: Anthropic → OpenAI ----------

export function toOpenAI(body) {
  const out = [];
  const sys = text(body.system);
  if (sys) out.push({ role: 'system', content: sys });
  for (const m of body.messages || []) {
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content || [];
    if (m.role === 'assistant') {
      const content = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const calls = blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      if (!content && !calls.length) continue;
      out.push({ role: 'assistant', content: content || null, ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    // tool results go first: OpenAI wants them right after the assistant message that made the calls
    for (const b of blocks.filter((x) => x.type === 'tool_result')) {
      const parts = typeof b.content === 'string' ? b.content : (b.content || []).map((x) => (x.type === 'text' ? x.text : x.type === 'image' ? '[image]' : '')).join('\n');
      out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: `${b.is_error ? 'Error: ' : ''}${parts || '(empty)'}` });
    }
    const rest = blocks.filter((b) => b.type === 'text' || b.type === 'image');
    if (!rest.length) continue;
    const hasImage = rest.some((b) => b.type === 'image');
    out.push({ role: 'user', content: hasImage ? rest.map((b) => (b.type === 'text' ? { type: 'text', text: b.text } : imagePart(b))).filter(Boolean) : rest.map((b) => b.text).join('') });
  }
  const tools = (body.tools || [])
    .filter((t) => t.input_schema && t.name)
    .map((t) => ({ type: 'function', function: { name: t.name, description: String(t.description || '').slice(0, 8000), parameters: t.input_schema } }));
  const req = { model: body.model, messages: out, max_tokens: body.max_tokens, stream: !!body.stream };
  if (body.stream) req.stream_options = { include_usage: true };
  if (tools.length) {
    req.tools = tools;
    const tc = body.tool_choice;
    if (tc?.type === 'any') req.tool_choice = 'required';
    else if (tc?.type === 'tool') req.tool_choice = { type: 'function', function: { name: tc.name } };
    else if (tc?.type === 'none') req.tool_choice = 'none';
  }
  if (body.temperature != null) req.temperature = body.temperature;
  if (body.top_p != null) req.top_p = body.top_p;
  if (body.stop_sequences?.length) req.stop = body.stop_sequences.slice(0, 4);
  return req;
}

// ---------- response: OpenAI → Anthropic ----------

const STOP = { stop: 'end_turn', length: 'max_tokens', tool_calls: 'tool_use', function_call: 'tool_use', content_filter: 'end_turn' };
const msgId = () => `msg_${randomBytes(12).toString('hex')}`;
const parseArgs = (s) => {
  try {
    return s ? JSON.parse(s) : {};
  } catch {
    return {};
  }
};

function bridgeUsage(u = {}) {
  const total = Number(u?.prompt_tokens) || 0;
  const cached = Math.max(0, Math.min(total, Number(u?.prompt_tokens_details?.cached_tokens ?? u?.prompt_cache_hit_tokens) || 0));
  return { input_tokens: total - cached, output_tokens: u?.completion_tokens || 0, ...(cached ? { cache_read_input_tokens: cached } : {}) };
}

export function fromOpenAI(j, model) {
  const c = j.choices?.[0] || {};
  const m = c.message || {};
  const content = [];
  if (m.content) content.push({ type: 'text', text: m.content });
  for (const t of m.tool_calls || []) content.push({ type: 'tool_use', id: t.id || `toolu_${randomBytes(8).toString('hex')}`, name: t.function?.name, input: parseArgs(t.function?.arguments) });
  if (!content.length) content.push({ type: 'text', text: '' });
  return {
    id: msgId(),
    type: 'message',
    role: 'assistant',
    model,
    content,
    stop_reason: (m.tool_calls || []).length ? 'tool_use' : STOP[c.finish_reason] || 'end_turn',
    stop_sequence: null,
    usage: bridgeUsage(j.usage),
  };
}

// Reads an OpenAI SSE stream and writes Anthropic SSE events to `write(event, data)`.
export async function pipeStream(body, model, write) {
  write('message_start', { type: 'message_start', message: { id: msgId(), type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } });
  let index = -1;
  let open = null; // 'text' | tool index from the upstream
  let finish = null;
  let usage = { input_tokens: 0, output_tokens: 0 };
  let sawTool = false;
  const close = () => {
    if (open !== null) write('content_block_stop', { type: 'content_block_stop', index });
    open = null;
  };
  const onChunk = (j) => {
    if (j.usage) usage = bridgeUsage(j.usage);
    const c = j.choices?.[0];
    if (!c) return;
    const d = c.delta || {};
    if (d.content) {
      if (open !== 'text') {
        close();
        index += 1;
        open = 'text';
        write('content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
      }
      write('content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: d.content } });
    }
    for (const t of d.tool_calls || []) {
      const key = `tool${t.index ?? 0}`;
      if (open !== key && (t.id || t.function?.name)) {
        close();
        index += 1;
        open = key;
        sawTool = true;
        write('content_block_start', { type: 'content_block_start', index, content_block: { type: 'tool_use', id: t.id || `toolu_${randomBytes(8).toString('hex')}`, name: t.function?.name || '', input: {} } });
      }
      if (open === key && t.function?.arguments) write('content_block_delta', { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: t.function.arguments } });
    }
    if (c.finish_reason) finish = c.finish_reason;
  };
  const dec = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        onChunk(JSON.parse(data));
      } catch {
        // a broken line: skip it
      }
    }
  }
  if (index < 0) {
    index = 0;
    open = 'text';
    write('content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
  }
  close();
  write('message_delta', { type: 'message_delta', delta: { stop_reason: sawTool ? 'tool_use' : STOP[finish] || 'end_turn', stop_sequence: null }, usage });
  write('message_stop', { type: 'message_stop' });
}

// ---------- HTTP ----------

const ERR = { 400: 'invalid_request_error', 401: 'authentication_error', 403: 'permission_error', 404: 'not_found_error', 429: 'rate_limit_error', 529: 'overloaded_error' };
function fail(res, status, message) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ type: 'error', error: { type: ERR[status] || 'api_error', message } }));
}

// `target` is { url, key } of the provider: url like https://integrate.api.nvidia.com/v1.
export async function handleBridge(req, res, sub, target) {
  const auth = String(req.headers['x-api-key'] || req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (auth !== BRIDGE_TOKEN) return fail(res, 401, 'Wrong bridge token');
  let raw = '';
  for await (const c of req) raw += c;
  let body;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return fail(res, 400, 'Invalid JSON');
  }
  if (sub === '/v1/messages/count_tokens') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ input_tokens: Math.ceil(JSON.stringify(body).length / 4) }));
  }
  if (sub !== '/v1/messages' || req.method !== 'POST') return fail(res, 404, `Not supported: ${sub}`);
  let up;
  try {
    up = await fetch(`${target.url}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(target.key ? { authorization: `Bearer ${target.key}` } : {}) },
      body: JSON.stringify(toOpenAI(body)),
      signal: AbortSignal.timeout(600000),
    });
  } catch (e) {
    return fail(res, 502, `Could not reach ${target.url}: ${e.message}`);
  }
  if (!up.ok) {
    const t = await up.text();
    let msg = t;
    try {
      const j = JSON.parse(t);
      msg = j.error?.message || j.detail || j.message || t;
    } catch {
      // plain text error
    }
    return fail(res, up.status === 410 ? 404 : up.status, `${target.url}: ${String(msg).slice(0, 500)}`);
  }
  if (!body.stream) {
    const j = await up.json();
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(fromOpenAI(j, body.model)));
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  try {
    await pipeStream(up.body, body.model, (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  } catch (e) {
    res.write(`event: error\ndata: ${JSON.stringify({ type: 'error', error: { type: 'api_error', message: e.message } })}\n\n`);
  }
  res.end();
}
