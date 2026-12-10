// Claude sessions: one `claude -p` stream-json process per conversation, driven from the UI.
// The CLI is the user's own logged-in Claude Code, so it runs on their subscription with full CLI quality.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryStore } from '../memory-engine/store.mjs';
import { readJson, writeJson, readText, slugify, nowIso } from './util.mjs';
import { getProject, saveConfig, parsePlan, MEMORY_FOLDER, RESEARCH_FOLDER, httpError } from './projects.mjs';
import { buildSkillPack, pluginIdsForToggles } from './catalog.mjs';
import { processEnv } from './providers.mjs';
import { renderModePrompt, skillDirsFor } from './extensions.mjs';
import { pickForTask } from './autopick.mjs';
import { getSettings } from './settings.mjs';
import { shouldCapture, captureTurn } from './autocapture.mjs';
import { profileForPrompt } from '../memory-engine/profile.mjs';
import { snapshot } from './checkpoints.mjs';
import { recordUse, maybeLearn } from './skilllearn.mjs';
import { recordUsage, turnModels } from './usage.mjs';

const sessions = new Map(); // key -> session
let broadcast = () => {};
let turnEndHook = () => {};
export function setTurnEndHook(fn) {
  turnEndHook = fn;
}
// One-shot callbacks for the end of the next turn of a session (used by automations).
const resultWaiters = new Map(); // key -> [fn(text, ev)]
export function onceResult(key, fn) {
  resultWaiters.set(key, [...(resultWaiters.get(key) || []), fn]);
}
// Listeners for permission questions (the gateway relays them to the phone, automations notify).
const permissionListeners = new Set();
export function onPermission(fn) {
  permissionListeners.add(fn);
  return () => permissionListeners.delete(fn);
}
export function setBroadcaster(fn) {
  broadcast = fn;
}
export let limits = null;

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), '..', 'memory-engine', 'mcp-server.mjs');
export const engineOn = (p) => (p.config.mcp?.memory ?? p.config.mcp?.pamiec) !== false;
// Under Electron, process.execPath is the app binary: it runs scripts as plain Node only with this flag.
const NODE_ENV = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {};

const DONE_TOKEN = '<promise>DONE</promise>';
// YOLO = bypassPermissions. The CLI still asks the host for a few things even then (writes to .claude/, .git and
// settings files, leaving plan mode), so in YOLO Mindbase answers every such request itself. Only questions meant
// for the user (AskUserQuestion) still reach the UI.
export const YOLO = 'bypassPermissions';
const ASK_USER = new Set(['AskUserQuestion']);
const isYolo = (s) => s.options?.permissionMode === YOLO;
const MAX_RESULT_TEXT = 6000;

const sessionsDir = (p) => join(p.dir, '.mindbase', 'sessions');
const indexFile = (p) => join(sessionsDir(p), 'index.json');
const transcriptFile = (p, key) => join(sessionsDir(p), `${key}.jsonl`);

function meta(s) {
  return {
    key: s.key,
    projectId: s.projectId,
    title: s.title,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    claudeSessionId: s.claudeSessionId,
    status: s.status,
    group: s.group || null,
    lane: s.lane || null,
    options: s.options,
    loop: s.loop ? { ...s.loop } : null,
    usage: s.usage,
    context: s.context,
    pending: [...s.pending.values()],
    tools: s.init?.tools?.length || 0,
    skills: s.init?.skills || [],
    plugins: (s.init?.plugins || []).map((x) => x.source),
    mcp: s.init?.mcp_servers || [],
    slashCommands: s.init?.slash_commands || [],
    model: s.init?.model || null,
    pick: s.pick || null,
  };
}

function persistIndex(p) {
  const list = [...sessions.values()].filter((s) => s.projectId === p.id).map((s) => {
    const m = meta(s);
    delete m.pending;
    return m;
  });
  const old = readJson(indexFile(p), []).filter((o) => !list.some((n) => n.key === o.key));
  writeJson(indexFile(p), [...old, ...list].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')));
}

function emitMeta(s) {
  s.updatedAt = nowIso();
  broadcast({ t: 'session', session: meta(s) });
}

function addItem(s, item) {
  const full = { id: randomUUID(), ts: nowIso(), ...item };
  try {
    appendFileSync(transcriptFile(getProject(s.projectId), s.key), JSON.stringify(full) + '\n', 'utf8');
  } catch {
    // project folder may have been removed; keep the live session working
  }
  broadcast({ t: 'item', key: s.key, item: full });
  return full;
}

export function listSessions(projectId) {
  const p = getProject(projectId);
  const stored = readJson(indexFile(p), []);
  const live = [...sessions.values()].filter((s) => s.projectId === projectId).map(meta);
  const merged = new Map(stored.map((x) => [x.key, { ...x, status: 'ended', pending: [] }]));
  for (const l of live) merged.set(l.key, l);
  return [...merged.values()].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function getTranscript(projectId, key) {
  const p = getProject(projectId);
  return readText(transcriptFile(p, key))
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function loadOrCreate(projectId, key) {
  if (key && sessions.has(key)) return sessions.get(key);
  const p = getProject(projectId);
  const stored = key ? readJson(indexFile(p), []).find((x) => x.key === key) : null;
  if (key && !stored) throw httpError(404, 'No such session');
  const s = {
    key: stored?.key || randomUUID(),
    projectId,
    title: stored?.title || 'New chat',
    createdAt: stored?.createdAt || nowIso(),
    updatedAt: nowIso(),
    claudeSessionId: stored?.claudeSessionId || null,
    group: stored?.group || null,
    lane: stored?.lane || null,
    options: stored?.options || { ...p.config.defaults },
    usage: stored?.usage || { costUsd: 0, costBase: 0, turns: 0, outputTokens: 0 },
    context: stored?.context || 0,
    status: 'idle',
    proc: null,
    sig: null,
    buf: '',
    pending: new Map(),
    loop: null,
    pick: stored?.pick || null,
    turnText: '',
    currentMsg: null,
    init: null,
    queue: [],
  };
  sessions.set(s.key, s);
  return s;
}

// Everything that requires a fresh process when it changes.
function signature(p, opts, pick) {
  return JSON.stringify({
    pick: opts.autoPick && pick ? pick : null,
    model: opts.model,
    provider: opts.provider || 'subscription',
    effort: opts.effort,
    permissionMode: opts.permissionMode,
    plugins: p.config.plugins,
    skills: p.config.skills,
    mcp: p.config.mcp,
    extensions: p.config.extensions || [],
  });
}

function memoryRules(p) {
  if (!engineOn(p)) {
    return `- Project memory is the ${MEMORY_FOLDER}/ folder of .md notes. Each note has frontmatter (title, type: decision | knowledge | problem | idea | resource | session, tags: [..], created, updated) and links to others with [[note title]]; always link to [[PROJECT]] or a goal. ${MEMORY_FOLDER}/INDEX.md is the table of contents: one line per note.
- At the start of a task read INDEX.md and the notes relevant to it. After an important decision, discovery, solved problem or finished milestone, write or update a note and its INDEX.md line.`;
  }
  let brief = '';
  try {
    const st = new MemoryStore({ projectDir: p.dir });
    st.sync();
    brief = st.brief({ budget: p.config.memory?.briefBudget || 1200 }).text;
    st.close();
  } catch (e) {
    brief = `(could not load the memory brief: ${e.message})`;
  }
  return `- You keep the project memory with the MCP tools of the "memory" server (memory_brief, memory_search, memory_read, memory_write, memory_update, memory_supersede, memory_link, memory_list, memory_schema). Notes are .md files in ${MEMORY_FOLDER}/; INDEX.md is generated, never edit it.
- Before a task: memory_search with words from the task (the brief below is only a start). After an important decision (with reasoning and rejected options), a discovery, a solved problem (cause + fix) or a user preference: memory_write. One note = one topic; link with [[Title]]. When something changed: memory_supersede, do not overwrite. Do not store what is obvious from the code or git history.
- At the end of a larger piece of work write a note of type session: what was done, what was learned, what is next.
- The user sees and edits this memory as a mind map: each space is a branch (a "hub" note with part_of [[PROJECT]] names it), and a note with the relation part_of [[Other note]] or part_of [[a goal]] hangs under it. When you write a note, choose its space and give it a part_of relation to the topic it details, so it lands on the right branch. Notes the user added on the map (source: user) are their own thoughts: read them and respect them.

${brief}`;
}

// USER.md: what Claude knows about the user across all projects (Hermes-style user model).
function userSection(p) {
  const prof = profileForPrompt(2000);
  const tools = engineOn(p) ? 'When you learn a lasting fact about the user (a stated preference, their role, tools, goals), save it with user_profile_update. For earlier conversations use session_search.' : '';
  if (!prof && !tools) return '';
  return `\n\nAbout the user (USER.md, shared by all projects; the user can edit it):\n${prof || '(nothing yet)'}${tools ? `\n- ${tools}` : ''}`;
}

function projectPrompt(p) {
  if (p.kind === 'quick') {
    return `You are chatting with the user in Mindbase Quick Chat (a desktop workbench on top of Claude Code). This chat belongs to no project. Reply in the language the user writes in.${userSection(p)} Answer directly and conversationally; use tools only when they help (for example web search, or a file the user asks for). Files you create go to the working folder ${p.dir} unless the user names another place.${engineOn(p) ? `
${memoryRules(p).replace(/project memory/g, 'personal memory')}` : ''}`;
  }
  const bm = p.config.mcp?.basicMemory
    ? `\n- You also have the basic-memory MCP server (project "mindbase-${p.slug}") pointing at ${MEMORY_FOLDER}/: use it to search and write notes.`
    : '';
  return `You are working on the project "${p.name}" in Mindbase (a desktop workbench on top of Claude Code). Reply in the language the user writes in.${userSection(p)}
- PROJECT.md in the root holds the main goal, context, goals (a "- [ ]" list with subtasks indented by 2 spaces), tasks and a log. Read it at the start of work. Keep statuses current: [ ] todo, [~] in progress, [x] done, [!] blocked. Do not rename the headings.
${memoryRules(p)}
- Save research reports in ${RESEARCH_FOLDER}/.
- After finishing a larger piece of work add one line to "## Log" in PROJECT.md: "- YYYY-MM-DD: what was done".${bm}`;
}

async function spawnProcess(s) {
  const p = getProject(s.projectId);
  const o = s.options;
  const { env, model, provider } = await processEnv(o.provider, o.model);
  s.providerKind = provider?.kind || 'subscription';
  // Auto-pick replaces the project's plugin and skill set with the one chosen for the task.
  const auto = o.autoPick && s.pick;
  const enabled = {};
  for (const id of pluginIdsForToggles()) enabled[id] = auto ? s.pick.plugins.includes(id) : !!p.config.plugins[id];
  const args = [
    '-p',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--permission-prompt-tool', 'stdio',
    '--model', model,
    '--permission-mode', o.permissionMode || 'acceptEdits',
    '--settings', JSON.stringify({ enabledPlugins: enabled }),
    '--append-system-prompt', projectPrompt(p),
  ];
  if (o.effort) args.push('--effort', o.effort);
  const pack = buildSkillPack(p.dir, auto ? s.pick.skills : p.config.skills, skillDirsFor(p));
  if (pack) args.push('--plugin-dir', pack);
  const servers = {};
  if (engineOn(p)) servers.memory = { command: process.execPath, args: ['--no-warnings', ENGINE, '--project', p.dir], env: { ...NODE_ENV, MINDBASE_SESSION: s.key } };
  if (p.config.mcp?.basicMemory) servers['basic-memory'] = { command: 'basic-memory', args: ['mcp', '--project', `mindbase-${p.slug}`] };
  if (Object.keys(servers).length) args.push('--mcp-config', JSON.stringify({ mcpServers: servers }));
  if (servers.memory) args.push('--allowedTools', 'mcp__memory');
  if (s.claudeSessionId) args.push('--resume', s.claudeSessionId);

  const proc = spawn('claude', args, { cwd: p.dir, windowsHide: true, env });
  s.proc = proc;
  s.sig = signature(p, o, s.pick);
  s.buf = '';
  s.init = null;
  s.usage.costBase = (s.usage.costBase || 0) + (s.usage.procCost || 0);
  s.usage.procCost = 0;
  s.modelSnap = {};
  let stderr = '';
  proc.stdout.on('data', (d) => {
    s.buf += d;
    let i;
    while ((i = s.buf.indexOf('\n')) >= 0) {
      const line = s.buf.slice(0, i);
      s.buf = s.buf.slice(i + 1);
      if (!line.trim()) continue;
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        continue;
      }
      try {
        handleEvent(s, ev);
      } catch (e) {
        addItem(s, { kind: 'note', tone: 'error', text: `Event handling error: ${e.message}` });
      }
    }
  });
  proc.stderr.on('data', (d) => (stderr = (stderr + d).slice(-4000)));
  proc.on('error', (e) => {
    addItem(s, { kind: 'note', tone: 'error', text: `Could not start claude: ${e.message}` });
  });
  proc.on('exit', (code) => {
    if (s.proc !== proc) return;
    s.proc = null;
    s.pending.clear();
    const wasRunning = s.status === 'running' || s.status === 'permission';
    s.status = 'idle';
    if (code && code !== 0 && !s.killedOnPurpose) {
      addItem(s, { kind: 'note', tone: 'error', text: `The Claude process exited with code ${code}.${stderr ? `\n${stderr.trim().slice(-1500)}` : ''}` });
      if (s.loop?.active) s.loop.active = false;
    } else if (wasRunning && !s.killedOnPurpose) {
      addItem(s, { kind: 'note', tone: 'warn', text: 'The Claude process stopped.' });
    }
    s.killedOnPurpose = false;
    emitMeta(s);
    persistIndex(getProject(s.projectId));
  });
}

function write(s, obj) {
  if (!s.proc) return false;
  s.proc.stdin.write(JSON.stringify(obj) + '\n');
  return true;
}

function handleEvent(s, ev) {
  switch (ev.type) {
    case 'system':
      if (ev.subtype === 'init') {
        s.init = ev;
        if (ev.session_id && s.claudeSessionId !== ev.session_id) s.claudeSessionId = ev.session_id;
        const mem = (ev.memory_paths && (ev.memory_paths.auto || ev.memory_paths.project)) || null;
        if (typeof mem === 'string' && mem) {
          const p = getProject(s.projectId);
          if (p.config.claudeMemoryDir !== mem) saveConfig(s.projectId, { claudeMemoryDir: mem });
        }
        emitMeta(s);
        persistIndex(getProject(s.projectId));
      } else if (ev.subtype === 'compact_boundary') {
        addItem(s, { kind: 'note', tone: 'info', text: 'The conversation was compacted to fit the context window.' });
      } else if (ev.subtype === 'api_retry' || ev.subtype === 'api_error') {
        broadcast({ t: 'transient', key: s.key, text: ev.error || 'Retrying the API connection…' });
      }
      break;
    case 'stream_event': {
      if (ev.parent_tool_use_id) break;
      const e = ev.event || {};
      if (e.type === 'message_start') s.currentMsg = e.message?.id || null;
      else if (e.type === 'content_block_delta') {
        const d = e.delta || {};
        if (d.type === 'text_delta') broadcast({ t: 'delta', key: s.key, msgId: s.currentMsg, index: e.index, kind: 'text', text: d.text });
        else if (d.type === 'thinking_delta') broadcast({ t: 'delta', key: s.key, msgId: s.currentMsg, index: e.index, kind: 'thinking', text: d.thinking });
      }
      break;
    }
    case 'assistant': {
      const m = ev.message || {};
      const blocks = (m.content || []).map((b) => {
        if (b.type === 'text') return { type: 'text', text: b.text };
        if (b.type === 'thinking') return { type: 'thinking', text: b.thinking || '' };
        if (b.type === 'tool_use') return { type: 'tool_use', id: b.id, name: b.name, input: b.input };
        return { type: b.type };
      });
      if (!ev.parent_tool_use_id) {
        for (const b of blocks) if (b.type === 'text') s.turnText += `${b.text}\n`;
        for (const b of blocks) if (b.type === 'tool_use') (s.turnTools ||= []).push(b.name);
        const u = m.usage;
        if (u) {
          s.context = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        }
      }
      for (const b of blocks) {
        if (b.type !== 'tool_use') continue;
        const i = b.input || {};
        (s.turnSteps ||= []).push(`${b.name}: ${String(i.command || i.file_path || i.path || i.pattern || i.url || i.query || i.skill || i.description || '').replace(/\s+/g, ' ').slice(0, 140)}`);
        if (b.name === 'Skill' && (i.skill || i.name || i.command)) (s.turnSkills ||= []).push(String(i.skill || i.name || i.command));
      }
      addItem(s, { kind: 'assistant', msgId: m.id, parent: ev.parent_tool_use_id || null, blocks });
      break;
    }
    case 'user': {
      const content = ev.message?.content;
      if (!Array.isArray(content)) break;
      const results = content
        .filter((c) => c.type === 'tool_result')
        .map((c) => ({
          tool_use_id: c.tool_use_id,
          is_error: !!c.is_error,
          text: (Array.isArray(c.content) ? c.content.map((x) => (x.type === 'text' ? x.text : `[${x.type}]`)).join('\n') : String(c.content ?? '')).slice(0, MAX_RESULT_TEXT),
        }));
      if (results.length) addItem(s, { kind: 'tool_result', parent: ev.parent_tool_use_id || null, results });
      break;
    }
    case 'control_request': {
      const r = ev.request || {};
      if (r.subtype === 'can_use_tool') {
        const req = { id: ev.request_id, tool: r.tool_name, display: r.display_name || r.tool_name, input: r.input, description: r.description, suggestions: r.permission_suggestions || [], toolUseId: r.tool_use_id };
        if (isYolo(s) && !ASK_USER.has(req.tool)) {
          autoAllow(s, req);
          break;
        }
        s.pending.set(ev.request_id, req);
        s.status = 'permission';
        emitMeta(s);
        for (const fn of permissionListeners) {
          try {
            fn({ projectId: s.projectId, key: s.key, title: s.title, req });
          } catch {
            // listeners are best effort
          }
        }
      } else {
        write(s, { type: 'control_response', response: { subtype: 'error', request_id: ev.request_id, error: `Unsupported request: ${r.subtype}` } });
      }
      break;
    }
    case 'rate_limit_event':
      limits = { ...(limits || {}), [ev.rate_limit_info?.rateLimitType || 'default']: ev.rate_limit_info, at: nowIso() };
      broadcast({ t: 'limits', limits });
      break;
    case 'result':
      setTimeout(() => turnEndHook(s.projectId), 0);
      onResult(s, ev);
      break;
    default:
      break;
  }
}

function onResult(s, ev) {
  s.usage.procCost = ev.total_cost_usd || s.usage.procCost || 0;
  s.usage.costUsd = (s.usage.costBase || 0) + s.usage.procCost;
  s.usage.turns += 1;
  s.usage.outputTokens += ev.usage?.output_tokens || 0;
  if (ev.modelUsage) {
    recordUsage({ projectId: s.projectId, session: s.key, source: s.loop?.active ? 'loop' : 'chat', provider: s.providerKind, models: turnModels(ev.modelUsage, s.modelSnap) });
    s.modelSnap = ev.modelUsage;
  }
  addItem(s, {
    kind: 'result',
    subtype: ev.subtype,
    isError: !!ev.is_error,
    durationMs: ev.duration_ms,
    numTurns: ev.num_turns,
    costUsd: ev.total_cost_usd,
    errors: ev.errors || null,
  });
  const text = s.turnText;
  s.turnText = '';
  s.status = 'idle';
  maybeCapture(s, text, ev);
  maybeLearnSkill(s, text, ev);
  const waiters = resultWaiters.get(s.key);
  if (waiters) {
    resultWaiters.delete(s.key);
    for (const fn of waiters) {
      try {
        fn(text, ev);
      } catch {
        // a waiter must not break the session
      }
    }
  }

  if (s.queue.length) {
    const next = s.queue.shift();
    sendRaw(s, next);
  } else if (s.loop?.active) {
    if (text.includes(DONE_TOKEN)) {
      s.loop.active = false;
      s.loop.finished = true;
      addItem(s, { kind: 'note', tone: 'good', text: `Loop finished: goal reached after ${s.loop.iter} iterations.` });
    } else if (ev.is_error) {
      s.loop.active = false;
      addItem(s, { kind: 'note', tone: 'warn', text: 'Loop paused: the turn ended with an error or an interrupt.' });
    } else if (s.loop.iter >= s.loop.max) {
      s.loop.active = false;
      addItem(s, { kind: 'note', tone: 'warn', text: `Loop stopped at the limit of ${s.loop.max} iterations. The goal was not confirmed.` });
    } else {
      s.loop.iter += 1;
      const prompt = `[Mode: Loop, iteration ${s.loop.iter}/${s.loop.max}]\nKeep working on the goal: ${s.loop.goal}\nDone when: ${s.loop.doneWhen}\nCheck the current state, do the next most important step, update PROJECT.md and the memory. When the condition is met and verified, write exactly ${DONE_TOKEN}.`;
      addItem(s, { kind: 'user', text: prompt, mode: 'loop', auto: true });
      sendRaw(s, prompt);
    }
  }
  emitMeta(s);
  persistIndex(getProject(s.projectId));
}

// After a successful turn, save durable memory the turn produced if Claude did not do it itself.
function maybeCapture(s, assistantText, ev) {
  const p = getProject(s.projectId);
  const info = { userText: s.lastUserText || '', assistantText, tools: s.turnTools || [] };
  s.turnTools = [];
  if (ev.is_error || !engineOn(p) || !shouldCapture(info)) return;
  captureTurn(p, { ...info, session: s.key })
    .then((r) => {
      if (!r) return;
      const parts = [r.notes.length ? `${r.notes.length} note${r.notes.length > 1 ? 's' : ''} (${r.notes.join('; ')})` : '', r.user ? `${r.user} fact${r.user > 1 ? 's' : ''} about you in USER.md` : ''].filter(Boolean);
      addItem(s, { kind: 'note', tone: 'good', memory: r, text: `Memory saved automatically: ${parts.join(' and ')}.` });
      broadcast({ t: 'memory', projectId: s.projectId });
    })
    .catch(() => {});
}

// Self-improving skills: record which skills were used; after a long task, maybe write or refine a learned skill.
function maybeLearnSkill(s, assistantText, ev) {
  const steps = s.turnSteps || [];
  const used = s.turnSkills || [];
  s.turnSteps = [];
  s.turnSkills = [];
  try {
    recordUse(used);
  } catch {
    // usage stats are best effort
  }
  if (ev.is_error) return;
  const p = getProject(s.projectId);
  maybeLearn(p, { userText: s.lastUserText || '', assistantText, steps, usedSkills: used })
    .then((r) => {
      if (!r) return;
      addItem(s, { kind: 'note', tone: 'good', skill: r, text: r.action === 'update' ? `Improved the learned skill ${r.name} with what this task taught.` : `Learned a new skill from this task: ${r.name}. It is in your skill library; Auto-pick can choose it next time.` });
    })
    .catch(() => {});
}

async function sendRaw(s, text) {
  const p = getProject(s.projectId);
  s.status = 'running';
  s.turnText = '';
  s.turnTools = [];
  s.turnSteps = [];
  s.turnSkills = [];
  s.lastUserText = String(text).slice(0, 6000);
  emitMeta(s);
  if (!s.proc || s.sig !== signature(p, s.options, s.pick)) {
    if (s.proc) {
      s.killedOnPurpose = true;
      s.proc.kill();
      s.proc = null;
    }
    try {
      await spawnProcess(s);
    } catch (e) {
      s.status = 'idle';
      addItem(s, { kind: 'note', tone: 'error', text: e.message });
      emitMeta(s);
      return;
    }
  }
  // checkpoint of the project files before Claude can change them (not in plan mode, not in Quick Chat)
  if (s.options.permissionMode !== 'plan' && p.kind !== 'quick' && getSettings()['checkpoints.enabled'] !== false) {
    const cp = await snapshot(p, s.title || 'turn');
    if (cp && cp.commit !== s.lastCheckpoint) {
      s.lastCheckpoint = cp.commit;
      addItem(s, { kind: 'checkpoint', commit: cp.commit, changed: cp.changed });
    }
  }
  write(s, { type: 'user', message: { role: 'user', content: text } });
}

const today = () => new Date().toISOString().slice(0, 10);

// Turn a chat-box submission (text + mode + mode options) into the prompt Claude receives.
function composePrompt(mode, text, mo = {}) {
  switch (mode) {
    case 'loop':
      return `[Mode: Loop, iteration 1/${mo.max}]\nGoal: ${mo.goal}\nDone when: ${mo.doneWhen}\n${text ? `Extra guidance: ${text}\n` : ''}Work on your own, step by step. At the end of each iteration say briefly what was done and what is next. When the done condition is met and VERIFIED (tests, a run, a screenshot), write exactly ${DONE_TOKEN}. Do not write it earlier.`;
    case 'research': {
      const n = { quick: 3, standard: 5, deep: 8 }[mo.depth] || 5;
      return `[Mode: Deep research, depth: ${mo.depth || 'standard'}]\nTopic: ${text}\n1. Write ${n} research questions that together cover the topic.\n2. Launch ${n} subagents in parallel (the Agent tool, all in one message); each researches one question with WebSearch and WebFetch and returns facts with sources and dates.\n3. Compare the results, explain contradictions, judge source reliability and freshness.\n4. Save the report to ${RESEARCH_FOLDER}/${today()}-${slugify(text).slice(0, 40)}.md (frontmatter: title, type: research, created, tags; sections: Findings, Details, Sources with links).\n5. Reply with a short summary and the report path.\nIf a deep-research skill is available, use it.`;
    }
    case 'swarm':
      return `[Mode: Agent swarm, ${mo.agents} parallel subagents]\nTask: ${text}\nSplit the task into ${mo.agents} independent parts that touch disjoint files. Launch ${mo.agents} subagents at once (one message, several Agent tool calls), each with a full description of its part and acceptance criteria. Then integrate the results, run verification (build, tests, preview) and resolve conflicts. If the superpowers:dispatching-parallel-agents skill is available, use it. Update PROJECT.md and the memory.`;
    default:
      return text;
  }
}

// Public: send a message from the UI. Creates the session when key is missing.
export function send(projectId, key, body) {
  const s = loadOrCreate(projectId, key);
  const mode = body.mode || 'chat';
  const text = String(body.text || '').trim();
  const mo = body.modeOptions || {};
  if (mode === 'loop' && !String(mo.goal || '').trim()) throw httpError(400, 'A loop needs a goal');
  if (mode !== 'loop' && !text) throw httpError(400, 'Write a message');
  if (s.status === 'running' || s.status === 'permission') {
    if (mode !== 'chat') throw httpError(409, 'Claude is still working. Wait or stop it.');
    addItem(s, { kind: 'user', text, mode, queued: true });
    s.queue.push(text);
    emitMeta(s);
    return meta(s);
  }
  if (body.options) s.options = { ...s.options, ...body.options };
  if (mode === 'plan') s.options.permissionMode = 'plan';
  else if (s.options.permissionMode === 'plan' && body.options?.permissionMode !== 'plan') {
    s.options.permissionMode = getProject(projectId).config.defaults.permissionMode || 'acceptEdits';
  }
  if (s.title === 'New chat' || s.title === 'Nowa rozmowa') s.title = (mode === 'loop' ? mo.goal : text).replace(/\s+/g, ' ').slice(0, 70);
  if (mode === 'loop') {
    s.loop = { active: true, goal: String(mo.goal).trim(), doneWhen: String(mo.doneWhen || 'the goal is reached and verified').trim(), max: Math.min(Math.max(Number(mo.max) || 10, 1), 100), iter: 1 };
  } else s.loop = null;
  let prompt;
  if (String(mode).startsWith('ext:')) {
    const [, extId, modeId] = mode.split(':');
    const p = getProject(projectId);
    const r = renderModePrompt(p, extId, modeId, text, mo, parsePlan(readText(join(p.dir, 'PROJECT.md'))).mainGoal);
    prompt = r.prompt;
    if (r.permissionMode) s.options.permissionMode = r.permissionMode;
    if (r.model) s.options.model = r.model;
  } else prompt = composePrompt(mode, text, mo);
  addItem(s, { kind: 'user', text: mode === 'chat' || mode === 'plan' ? text : prompt, mode, shown: text });
  startTurn(s, prompt, mode === 'loop' ? `${mo.goal}\n${mo.doneWhen || ''}\n${text}` : text, !!body.repick);
  persistIndex(getProject(projectId));
  return meta(s);
}

// Auto-pick runs once per conversation (or on request), before the first turn that needs it.
async function startTurn(s, prompt, task, repick) {
  if (s.options.autoPick && (!s.pick || repick)) {
    s.status = 'running';
    broadcast({ t: 'transient', key: s.key, text: 'Choosing skills and plugins for this task…' });
    emitMeta(s);
    try {
      const p = getProject(s.projectId);
      const info = p.kind === 'quick' ? 'Quick Chat (no project)' : `${p.name}: ${parsePlan(readText(join(p.dir, 'PROJECT.md'))).mainGoal || ''}`;
      s.pick = await pickForTask(task, info, { projectId: s.projectId });
      const parts = [s.pick.skills.length ? `skills: ${s.pick.skills.join(', ')}` : 'no library skills', s.pick.plugins.length ? `plugins: ${s.pick.plugins.join(', ')}` : 'no plugins'];
      addItem(s, { kind: 'note', tone: 'info', pick: s.pick, text: `Auto-picked ${parts.join('; ')}.${s.pick.why ? ` ${s.pick.why}` : ''}` });
    } catch (e) {
      addItem(s, { kind: 'note', tone: 'warn', text: `Auto-pick failed (${e.message}). Using the project's own skills and plugins.` });
      s.pick = null;
    }
  }
  return sendRaw(s, prompt);
}

export function repick(projectId, key) {
  const s = loadOrCreate(projectId, key);
  s.pick = null;
  emitMeta(s);
  persistIndex(getProject(projectId));
  return meta(s);
}

// Swarm across processes: one session per task, running in parallel.
export function startSwarm(projectId, body) {
  const p = getProject(projectId);
  let tasks = String(body.tasks || '')
    .split(/\r?\n/)
    .map((t) => t.trim().replace(/^[-*]\s*(\[.\]\s*)?/, ''))
    .filter(Boolean);
  if (!tasks.length && body.fromPlan) {
    const plan = parsePlan(readText(join(p.dir, 'PROJECT.md')));
    tasks = [...plan.goals.flatMap((g) => g.tasks), ...plan.tasks].filter((t) => t.status === 'todo').map((t) => t.text);
  }
  tasks = tasks.slice(0, Math.min(Number(body.max) || 4, 8));
  if (!tasks.length) throw httpError(400, 'No tasks for the swarm');
  const group = randomUUID();
  const list = tasks.map((t, i) => `${i + 1}. ${t}`).join('\n');
  return tasks.map((task, i) => {
    const s = loadOrCreate(projectId, null);
    s.group = group;
    s.lane = i + 1;
    s.title = `Swarm ${i + 1}/${tasks.length}: ${task}`.slice(0, 70);
    if (body.options) s.options = { ...s.options, ...body.options };
    const prompt = `[Mode: Process swarm, agent ${i + 1} of ${tasks.length}]\nYour task: ${task}\nThe other agents work in parallel on:\n${list}\nWork only on your task and the files it needs; do not edit files the others work on. In PROJECT.md change only the status of your own task. At the end verify the result, write a memory note and describe briefly what you did.${body.text ? `\nShared guidance: ${body.text}` : ''}`;
    addItem(s, { kind: 'user', text: prompt, mode: 'swarm', shown: task });
    startTurn(s, prompt, task);
    persistIndex(p);
    return meta(s);
  });
}

// YOLO: allow without asking, keep "always" rules so the CLI stops asking for the same thing in this session.
function autoAllow(s, req) {
  const response = { behavior: 'allow', updatedInput: req.input };
  if (req.suggestions?.length) response.updatedPermissions = req.suggestions;
  if (req.tool === 'ExitPlanMode') response.updatedPermissions = [{ type: 'setMode', mode: YOLO, destination: 'session' }];
  write(s, { type: 'control_response', response: { subtype: 'success', request_id: req.id, response } });
  s.usage.autoApproved = (s.usage.autoApproved || 0) + 1;
}

// Switching to YOLO while Claude waits: approve what is already waiting.
function flushYolo(s) {
  if (!isYolo(s) || !s.pending.size) return;
  for (const req of [...s.pending.values()]) {
    if (ASK_USER.has(req.tool)) continue;
    s.pending.delete(req.id);
    autoAllow(s, req);
  }
  if (s.status === 'permission' && !s.pending.size) s.status = 'running';
}

export function answerPermission(projectId, key, reqId, decision) {
  const s = sessions.get(key);
  if (!s || s.projectId !== projectId) throw httpError(404, 'The session is not running');
  const req = s.pending.get(reqId);
  if (!req) throw httpError(404, 'This question is no longer waiting for an answer');
  s.pending.delete(reqId);
  let response;
  if (decision.allow) {
    response = { behavior: 'allow', updatedInput: decision.updatedInput && typeof decision.updatedInput === 'object' ? decision.updatedInput : req.input };
    if (decision.always && req.suggestions?.length) response.updatedPermissions = req.suggestions;
    if (req.tool === 'ExitPlanMode') {
      const def = getProject(projectId).config.defaults.permissionMode || 'acceptEdits';
      const mode = def === 'plan' ? 'acceptEdits' : def;
      response.updatedPermissions = [{ type: 'setMode', mode, destination: 'session' }];
      s.options.permissionMode = mode;
      s.sig = signature(getProject(projectId), s.options, s.pick);
    }
  } else {
    response = { behavior: 'deny', message: decision.message || 'The user declined in Mindbase.' };
  }
  write(s, { type: 'control_response', response: { subtype: 'success', request_id: reqId, response } });
  addItem(s, { kind: 'note', tone: decision.allow ? 'info' : 'warn', text: `${decision.allow ? 'Allowed' : 'Denied'}: ${req.display}` });
  s.status = s.pending.size ? 'permission' : 'running';
  emitMeta(s);
}

export function interrupt(projectId, key) {
  const s = sessions.get(key);
  if (!s || !s.proc) throw httpError(404, 'The session is not running');
  if (s.loop) s.loop.active = false;
  s.queue = [];
  write(s, { type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } });
  emitMeta(s);
}

export function stopLoop(projectId, key) {
  const s = sessions.get(key);
  if (!s?.loop) throw httpError(404, 'No active loop');
  s.loop.active = false;
  addItem(s, { kind: 'note', tone: 'warn', text: 'Loop stopped by the user. The current turn will finish.' });
  emitMeta(s);
}

export function closeSession(projectId, key) {
  const s = sessions.get(key);
  if (s?.proc) {
    s.killedOnPurpose = true;
    s.proc.kill();
  }
  if (s) {
    persistIndex(getProject(projectId));
    sessions.delete(key);
  }
}

export function renameSession(projectId, key, title) {
  const s = loadOrCreate(projectId, key);
  s.title = String(title || '').slice(0, 90) || s.title;
  emitMeta(s);
  persistIndex(getProject(projectId));
}

export function setSessionOptions(projectId, key, options) {
  const s = loadOrCreate(projectId, key);
  s.options = { ...s.options, ...options };
  flushYolo(s);
  emitMeta(s);
  persistIndex(getProject(projectId));
  return meta(s);
}

export function shutdownAll() {
  for (const s of sessions.values()) {
    if (s.proc) {
      s.killedOnPurpose = true;
      s.proc.kill();
    }
  }
}

export function runningCount() {
  return [...sessions.values()].filter((s) => s.status === 'running' || s.status === 'permission').length;
}

export function sessionExists(projectId, key) {
  return sessions.has(key) || existsSync(transcriptFile(getProject(projectId), key));
}
