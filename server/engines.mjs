// Chat engines other than Claude Code: OpenAI Codex CLI, Gemini CLI, Qwen Code and GitHub Copilot CLI, each
// signed in with the user's own subscription (see accounts.mjs). One process runs per turn in headless mode;
// its JSON lines are translated into a small set of events the session turns into chat items:
//   { t: 'session', id }            the engine's own conversation id, used to resume the next turn
//   { t: 'delta', text }            streamed text of the current answer
//   { t: 'text', text }             a finished piece of the answer
//   { t: 'thinking', text }
//   { t: 'tool', id, name, input }  and { t: 'toolResult', id, isError, text }
//   { t: 'note', tone, text }
//   { t: 'done', isError, error, usage: { in, out, cacheRead }, model }
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ACCOUNTS, resolveCli } from './accounts.mjs';

const MAX_RESULT_TEXT = 6000;
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v));

// Permission modes of Mindbase mapped to each engine's own switches. Headless engines cannot ask the user, so
// "default" and "plan" mean read-only, "acceptEdits" lets the engine edit files, YOLO allows everything.
function permissionArgs(kind, mode) {
  const yolo = mode === 'bypassPermissions';
  const edits = mode === 'acceptEdits';
  switch (kind) {
    case 'codex':
      return yolo ? ['--dangerously-bypass-approvals-and-sandbox'] : edits ? ['-s', 'workspace-write'] : ['-s', 'read-only'];
    case 'gemini':
    case 'qwen':
      return yolo ? ['--yolo'] : edits ? ['--approval-mode', 'auto_edit'] : [];
    case 'copilot':
      return yolo ? ['--allow-all-tools'] : edits ? ['--allow-tool', 'write'] : [];
    default:
      return [];
  }
}

// { args, input } for one turn.
export function command(kind, { agents, fileRoot, model, prompt, permissionMode, resumeId }, shell) {
  const m = model && model !== 'default' ? model : '';
  const perm = permissionArgs(kind, permissionMode);
  switch (kind) {
    case 'codex': {
      const args = ['exec', '--json', '--skip-git-repo-check', ...perm];
      if (fileRoot) {
        const script = fileURLToPath(new URL('./project-reader.mjs', import.meta.url));
        const config = { command: process.execPath, args: ['--no-warnings', script, fileRoot], cwd: fileRoot };
        if (process.versions.electron) args.push('-c', 'mcp_servers.mindbase_files.env.ELECTRON_RUN_AS_NODE="1"');
        for (const [key, value] of Object.entries(config)) {
          args.push('-c', 'mcp_servers.mindbase_files.' + key + '=' + JSON.stringify(value));
        }
        prompt = 'Prefer mindbase_files.read_files for batched project reads and line ranges. Use apply_patch for edits when permitted.\n' + prompt;
      }
      if (agents) {
        const config = {
          command: process.execPath, args: ['--no-warnings', agents.script],
          env_vars: ['MINDBASE_URL', 'MINDBASE_AGENT_TOKEN'],
          tool_timeout_sec: 270, required: true,
        };
        if (process.versions.electron) args.push('-c', 'mcp_servers.agents.env.ELECTRON_RUN_AS_NODE="1"');
        for (const [key, value] of Object.entries(config)) {
          args.push('-c', 'mcp_servers.agents.' + key + '=' + JSON.stringify(value));
        }
      }
      if (m) args.push('-m', m);
      if (resumeId) args.push('resume', resumeId);
      args.push('-'); // the prompt comes on stdin
      return { args, input: prompt };
    }
    case 'gemini':
    case 'qwen': {
      const args = ['-p', 'Carry out the request given on standard input.', '--output-format', 'stream-json', ...perm];
      if (m) args.push('-m', m);
      if (resumeId) args.push('--resume', resumeId);
      return { args, input: prompt };
    }
    case 'copilot': {
      // Copilot takes the prompt only as an argument; through a cmd shell it must stay on one line
      const p = shell ? prompt.replace(/\s+/g, ' ').replace(/"/g, "'") : prompt;
      const args = ['-p', shell ? `"${p}"` : p, ...perm];
      if (m) args.push('--model', m);
      return { args, input: '' };
    }
    default:
      throw new Error(`Unknown engine ${kind}`);
  }
}

function killTree(proc) {
  if (!proc?.pid) return;
  execFile('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true }, () => {});
}

// Starts one turn. Returns { kill() }. `emit` receives the events listed at the top.
export async function runEngineTurn(kind, opts, emit) {
  const a = ACCOUNTS[kind];
  const c = await resolveCli(a.cli);
  if (!c) throw new Error(`${a.app} is not installed. Install it in Settings → AI Accounts & Models.`);
  const { args, input } = command(kind, opts, !!c.shell);
  const started = Date.now();
  const proc = spawn(c.cmd, [...c.pre, ...args], { cwd: opts.cwd, windowsHide: true, shell: !!c.shell, env: { ...process.env, ...c.env, ...(opts.env || {}), ...(opts.agents ? { MINDBASE_AGENT_TOKEN: opts.agents.token } : {}), NO_COLOR: '1', FORCE_COLOR: '0' } });
  const st = { seg: '', text: '', usage: { in: 0, out: 0, cacheRead: 0 }, model: opts.model && opts.model !== 'default' ? opts.model : '', error: '', failed: false, done: false, open: new Set(), plain: kind === 'copilot' };
  let buf = '';
  let stderr = '';
  let killed = false;

  const flush = () => {
    if (st.seg.trim()) emit({ t: 'text', text: st.seg.trim() });
    st.seg = '';
  };
  const finish = (code) => {
    if (st.done) return;
    st.done = true;
    flush();
    const isError = killed || st.failed || (code !== 0 && code !== null);
    let error = st.error;
    if (!error && killed) error = 'Interrupted';
    if (!error && isError) error = stderr.trim().split(/\r?\n/).slice(-8).join('\n') || `${a.app} exited with code ${code}`;
    emit({ t: 'done', isError, error, durationMs: Date.now() - started, usage: st.usage, model: st.model || kind });
  };

  proc.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      handleLine(kind, line, st, emit, flush);
    }
  });
  proc.stderr.on('data', (d) => (stderr = (stderr + d).slice(-6000)));
  proc.on('error', (e) => {
    st.failed = true;
    st.error = `Could not start ${a.app}: ${e.message}`;
    finish(1);
  });
  proc.on('close', (code) => {
    if (buf) handleLine(kind, buf, st, emit, flush);
    buf = '';
    finish(code);
  });
  proc.stdin.on('error', () => {});
  proc.stdin.end(input || '');
  return {
    kill() {
      killed = true;
      killTree(proc);
    },
  };
}

function handleLine(kind, line, st, emit, flush) {
  if (!line.trim()) return;
  if (st.plain) {
    st.seg += `${line}\n`;
    emit({ t: 'delta', text: `${line}\n` });
    return;
  }
  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    // not JSON (a banner or a warning): keep it as text only if nothing structured came yet
    if (!/^\s*(\[|warning|info|debug|loaded cached)/i.test(line)) st.stray = `${st.stray || ''}${line}\n`.slice(-2000);
    return;
  }
  if (kind === 'codex') return codexEvent(ev, st, emit);
  return geminiEvent(ev, st, emit, flush);
}

// ---------- Codex CLI (`codex exec --json`) ----------

function codexItem(item, phase, st, emit) {
  const id = item.id || randomUUID();
  switch (item.type) {
    case 'agent_message':
      if (phase === 'completed' && item.text) emit({ t: 'text', text: item.text });
      break;
    case 'reasoning':
      if (phase === 'completed' && item.text) emit({ t: 'thinking', text: item.text });
      break;
    case 'command_execution':
      if (!st.open.has(id)) {
        st.open.add(id);
        emit({ t: 'tool', id, name: 'Bash', input: { command: item.command } });
      }
      if (phase === 'completed') emit({ t: 'toolResult', id, isError: item.status === 'failed' || (item.exit_code != null && item.exit_code !== 0), text: str(item.aggregated_output).slice(0, MAX_RESULT_TEXT) || `exit code ${item.exit_code ?? '?'}` });
      break;
    case 'file_change':
      if (phase === 'completed') {
        const files = (item.changes || []).map((c) => `${c.kind || 'update'} ${c.path}`);
        emit({ t: 'tool', id, name: 'Edit', input: { file_path: (item.changes || [])[0]?.path || '', changes: files } });
        emit({ t: 'toolResult', id, isError: item.status === 'failed', text: files.join('\n') });
      }
      break;
    case 'mcp_tool_call':
      if (!st.open.has(id)) {
        st.open.add(id);
        emit({ t: 'tool', id, name: `mcp__${item.server}__${item.tool}`, input: item.arguments || {} });
      }
      if (phase === 'completed') emit({ t: 'toolResult', id, isError: item.status === 'failed' || !!item.error, text: str(item.error?.message || item.result?.content || item.result).slice(0, MAX_RESULT_TEXT) });
      break;
    case 'web_search':
      if (phase === 'completed') {
        emit({ t: 'tool', id, name: 'WebSearch', input: { query: item.query } });
        emit({ t: 'toolResult', id, isError: false, text: 'searched' });
      }
      break;
    case 'todo_list':
      if (phase === 'completed') emit({ t: 'note', tone: 'info', text: `Plan:\n${(item.items || []).map((x) => `${x.completed ? '[x]' : '[ ]'} ${x.text}`).join('\n')}` });
      break;
    case 'error':
      if (item.message) emit({ t: 'note', tone: 'warn', text: item.message });
      break;
    default:
      break;
  }
}

function codexEvent(ev, st, emit) {
  switch (ev.type) {
    case 'thread.started':
      if (ev.thread_id) emit({ t: 'session', id: ev.thread_id });
      break;
    case 'item.started':
    case 'item.updated':
      if (ev.item?.type === 'command_execution' || ev.item?.type === 'mcp_tool_call') codexItem(ev.item, 'started', st, emit);
      break;
    case 'item.completed':
      if (ev.item) codexItem(ev.item, 'completed', st, emit);
      break;
    case 'turn.completed': {
      const u = ev.usage || {};
      st.usage = { in: Math.max(0, (u.input_tokens || 0) - (u.cached_input_tokens || 0)), out: u.output_tokens || 0, cacheRead: u.cached_input_tokens || 0 };
      break;
    }
    case 'turn.failed':
      st.failed = true;
      st.error = ev.error?.message || 'The turn failed';
      break;
    case 'error':
      st.failed = true;
      st.error = ev.message || 'Error';
      break;
    default:
      break;
  }
}

// ---------- Gemini CLI and Qwen Code (`--output-format stream-json`) ----------
// Gemini emits init / message / tool_use / tool_result / error / result. Qwen Code may use the Claude-style
// shape (system / assistant / user / result); both are handled here.

function geminiEvent(ev, st, emit, flush) {
  switch (ev.type) {
    case 'init':
      if (ev.session_id) emit({ t: 'session', id: ev.session_id });
      if (ev.model) st.model = ev.model;
      break;
    case 'message':
      if (ev.role === 'assistant' && ev.content) {
        st.sawText = true;
        if (ev.delta) {
          st.seg += ev.content;
          emit({ t: 'delta', text: ev.content });
        } else {
          flush();
          emit({ t: 'text', text: ev.content });
        }
      }
      break;
    case 'thought':
    case 'thinking':
      if (ev.content || ev.text) emit({ t: 'thinking', text: ev.content || ev.text });
      break;
    case 'tool_use':
      flush();
      emit({ t: 'tool', id: ev.tool_id || randomUUID(), name: ev.tool_name || 'tool', input: ev.parameters || {} });
      break;
    case 'tool_result':
      emit({ t: 'toolResult', id: ev.tool_id, isError: ev.status === 'error', text: str(ev.output || ev.error?.message || ev.error).slice(0, MAX_RESULT_TEXT) });
      break;
    case 'error':
      if (ev.severity === 'warning') emit({ t: 'note', tone: 'warn', text: ev.message });
      else {
        st.failed = true;
        st.error = ev.message || 'Error';
      }
      break;
    case 'result': {
      const s = ev.stats || {};
      const u = ev.usage || {};
      st.usage = { in: s.input_tokens || u.input_tokens || 0, out: s.output_tokens || u.output_tokens || 0, cacheRead: s.cached || u.cache_read_input_tokens || 0 };
      if (ev.status === 'error' || ev.is_error) {
        st.failed = true;
        st.error = ev.error?.message || str(ev.error) || str(ev.result) || 'Error';
      } else if (typeof ev.result === 'string' && !st.sawText && ev.result.trim()) {
        emit({ t: 'text', text: ev.result });
      }
      break;
    }
    // Claude-style lines (Qwen Code)
    case 'system':
      if (ev.session_id) emit({ t: 'session', id: ev.session_id });
      if (ev.model) st.model = ev.model;
      break;
    case 'assistant':
      for (const b of ev.message?.content || []) {
        if (b.type === 'text' && b.text) {
          st.sawText = true;
          emit({ t: 'text', text: b.text });
        } else if (b.type === 'thinking') emit({ t: 'thinking', text: b.thinking || '' });
        else if (b.type === 'tool_use') emit({ t: 'tool', id: b.id, name: b.name, input: b.input });
      }
      break;
    case 'user':
      for (const c of Array.isArray(ev.message?.content) ? ev.message.content : []) {
        if (c.type === 'tool_result') emit({ t: 'toolResult', id: c.tool_use_id, isError: !!c.is_error, text: (Array.isArray(c.content) ? c.content.map((x) => x.text || '').join('\n') : str(c.content)).slice(0, MAX_RESULT_TEXT) });
      }
      break;
    default:
      break;
  }
}

// Translates captured output lines into events, without running anything (for tests).
export function translate(kind, lines) {
  const out = [];
  const emit = (e) => out.push(e);
  const st = { seg: '', usage: { in: 0, out: 0, cacheRead: 0 }, open: new Set(), plain: kind === 'copilot' };
  const flush = () => {
    if (st.seg.trim()) emit({ t: 'text', text: st.seg.trim() });
    st.seg = '';
  };
  for (const l of lines) handleLine(kind, typeof l === 'string' ? l : JSON.stringify(l), st, emit, flush);
  flush();
  return { events: out, usage: st.usage, failed: !!st.failed, error: st.error || '' };
}

// One-shot answer, used by the provider test. Resolves { ok, text, model }.
export function askOnce(kind, { model, cwd, prompt, env, maxChars = 400, timeoutMs = 120000 }) {
  return new Promise((resolve) => {
    let text = '';
    let run = null;
    const timer = setTimeout(() => run?.kill(), timeoutMs);
    runEngineTurn(kind, { model, cwd, prompt, env, permissionMode: 'plan' }, (e) => {
      if (e.t === 'text') text += `${e.text}\n`;
      if (e.t === 'done') {
        clearTimeout(timer);
        resolve({ ok: !e.isError && !!text.trim(), model: e.model, usage: e.usage, text: (e.isError ? e.error : text.trim()).slice(0, maxChars) || 'No answer' });
      }
    })
      .then((r) => (run = r))
      .catch((e) => {
        clearTimeout(timer);
        resolve({ ok: false, model, text: e.message });
      });
  });
}
