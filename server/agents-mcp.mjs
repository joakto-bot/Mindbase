// Sub-agents MCP server (stdio, JSON-RPC, no dependencies). Mindbase starts it for the lead agent of a Multi chat
// (and for sub-agents when Settings > Models allows more levels):
//   node agents-mcp.mjs   with MINDBASE_URL and MINDBASE_AGENT_TOKEN (identifies the chat that owns the agents).
// Each sub-agent is a normal Mindbase chat on one of the project's models; the work happens in sessions.mjs.
import { createInterface } from 'node:readline';

const BASE = (process.env.MINDBASE_URL || '').replace(/\/+$/, '');
const TOKEN = process.env.MINDBASE_AGENT_TOKEN || '';

async function call(action, args) {
  if (!BASE || !TOKEN) throw new Error('Sub-agents need the Mindbase app (MINDBASE_URL or the agent token is missing).');
  const r = await fetch(`${BASE}/api/agents/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE },
    body: JSON.stringify({ ...args, token: TOKEN }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Mindbase answered ${r.status}`);
  return String(data.text ?? '');
}

const TOOLS = [
  {
    name: 'agent_models',
    description: "List the project's models that sub-agents can run on (provider/model, kind, free or paid), and the current limits.",
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'agent_start',
    description: 'Start a sub-agent: a separate AI chat in the same project folder that works on one task in parallel with you and the other sub-agents. Returns its id at once; the agent keeps working in the background. Give a complete, self-contained task (it does not see your conversation): goal, files or area it owns, what not to touch, how to verify. Use for independent parts only.',
    inputSchema: {
      type: 'object',
      properties: {
        task: { type: 'string', description: 'The full task for the sub-agent.' },
        model: { type: 'string', description: 'provider/model from agent_models. Cheap models for simple parts, strong ones for hard parts. Default: the project default model.' },
        title: { type: 'string', description: 'A short name shown in the chats list.' },
      },
      required: ['task'],
    },
  },
  {
    name: 'agent_wait',
    description: 'Wait until sub-agents finish their current work and get their reports (final answer, status, errors). Returns after at most timeout_s seconds even if some still work; then call it again. Without agents it waits for all your sub-agents whose report you have not read yet.',
    inputSchema: {
      type: 'object',
      properties: {
        agents: { type: 'array', items: { type: 'string' }, description: 'Agent ids from agent_start (default: all unread).' },
        timeout_s: { type: 'number', description: 'Seconds to wait, 5–240 (default 240).' },
      },
    },
  },
  {
    name: 'agent_send',
    description: 'Send a follow-up message to a sub-agent (a correction, the next step, an answer). It continues its own conversation; collect the result with agent_wait.',
    inputSchema: {
      type: 'object',
      properties: { agent: { type: 'string', description: 'Agent id.' }, text: { type: 'string', description: 'The message.' } },
      required: ['agent', 'text'],
    },
  },
  {
    name: 'agent_stop',
    description: 'Stop a sub-agent that is working on the wrong thing or is no longer needed.',
    inputSchema: { type: 'object', properties: { agent: { type: 'string', description: 'Agent id.' } }, required: ['agent'] },
  },
];

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

function handle(msg) {
  const { id, method, params = {} } = msg;
  if (method === 'initialize')
    return reply(id, {
      protocolVersion: params.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'mindbase-agents', version: '1.0.0' },
      instructions: 'Sub-agents: agent_start runs a task in a separate chat on any project model, agent_wait collects the reports, agent_send continues one, agent_stop ends one.',
    });
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOLS });
  if (method === 'tools/call') {
    const name = String(params.name || '');
    if (!TOOLS.some((t) => t.name === name)) return fail(id, -32602, `Unknown tool: ${name}`);
    return call(name.replace(/^agent_/, ''), params.arguments || {}).then(
      (text) => reply(id, { content: [{ type: 'text', text }] }),
      (e) => reply(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true }),
    );
  }
  if (id !== undefined && !method?.startsWith('notifications/')) return fail(id, -32601, `Unsupported method: ${method}`);
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return fail(null, -32700, 'Parse error');
  }
  for (const m of Array.isArray(msg) ? msg : [msg]) handle(m);
});
