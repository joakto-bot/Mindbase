// AI chat sessions, driven from the UI. With Claude (subscription or an API provider) there is one `claude -p`
// stream-json process per conversation: the user's own Claude Code with full CLI quality. With another signed-in
// app (Codex, Gemini CLI, Copilot CLI, Qwen Code) engines.mjs runs one headless process per turn and its events
// are turned into the same chat items.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryStore } from '../memory-engine/store.mjs';
import { readJson, writeJson, readText, slugify, nowIso } from './util.mjs';
import { getProject, saveConfig, parsePlan, listProjects, QUICK_ID, MEMORY_FOLDER, RESEARCH_FOLDER, httpError } from './projects.mjs';
import { buildSkillPack, pluginIdsForToggles } from './catalog.mjs';
import { processEnv, getProvider, listProviders, contextTokens } from './providers.mjs';
import { isEngineKind, ACCOUNTS, accountEnv } from './accounts.mjs';
import { runEngineTurn } from './engines.mjs';
import { renderModePrompt, skillDirsFor } from './extensions.mjs';
import { pickForTask } from './autopick.mjs';
import { askOrchestrator, orchestratorEntry, describeModels, routePrompt, validatePick, withPick, takeOnce, projectDefault, modelLabel, planParts, validateParts, lanePrompt, splitPrompt, summaryPrompt, MAX_PARTS } from './router.mjs';
import { getSettings } from './settings.mjs';
import { shouldCapture, captureTurn } from './autocapture.mjs';
import { profileForPrompt } from '../memory-engine/profile.mjs';
import { snapshot } from './checkpoints.mjs';
import { recordUse, maybeLearn } from './skilllearn.mjs';
import { recordUsage, turnModels } from './usage.mjs';
import { isLimitError, parseReset, applyRateLimit, markExhausted, markWorking, usable, pickEntry, wakeTime, copyClaudeSession, limitState, saveLimitState } from './failover.mjs';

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
// Per-account limit state (failover.mjs): { [providerId]: { windows, exhausted, until, reason } }.
export const accountLimits = () => limitState;
const broadcastLimits = () => broadcast({ t: 'accountLimits', accountLimits: limitState });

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
    queue: (s.queue || []).map((q) => q.id), // ids of the user messages still waiting for their turn
    tools: s.init?.tools?.length || 0,
    skills: s.init?.skills || [],
    plugins: (s.init?.plugins || []).map((x) => x.source),
    mcp: s.init?.mcp_servers || [],
    slashCommands: s.init?.slash_commands || [],
    model: s.init?.model || null,
    pick: s.pick || null,
    route: s.options?.route || null, // 'auto' | 'multi' | null: the orchestrator picks the model (router.mjs)
    autoPick: s.autoPick || null, // { provider, model, why } of the last Auto turn
    parent: s.parent || null, // the Multi chat that started this lane
    engine: s.engine || null,
    home: s.home || null, // the chat's own { provider, model } while a fallback account answers
    waiting: s.waiting || null, // { until, reason, prompt, turnPrompt } while every account is out of its limit
    planKickoff: !!s.planKickoff,
    holderAt: s.holderAt || null,
    claudeDir: s.claudeDir || null,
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
  const items = readText(transcriptFile(p, key))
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
  // a later line with the same id is an update of that item (updateItem): keep its place, take the new content
  const at = new Map();
  const out = [];
  for (const it of items) {
    if (at.has(it.id)) out[at.get(it.id)] = it;
    else {
      at.set(it.id, out.length);
      out.push(it);
    }
  }
  return out;
}

// Rewrites an item (appends the new version with the same id; getTranscript and the UI keep the latest).
function updateItem(s, item) {
  try {
    appendFileSync(transcriptFile(getProject(s.projectId), s.key), JSON.stringify(item) + '\n', 'utf8');
  } catch {
    // see addItem
  }
  broadcast({ t: 'item', key: s.key, item, update: true });
  return item;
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
    autoPick: stored?.autoPick || null,
    parent: stored?.parent || null,
    engine: stored?.engine || null, // { kind, id, provider }: the conversation id of a non-Claude engine, for resuming
    engineRun: null,
    home: stored?.home || null,
    waiting: stored?.waiting || null,
    planKickoff: !!stored?.planKickoff,
    // which conversation store ("claude", or "engine:<provider id>") answered last and when: what another app
    // missed is sent to it as text when it takes over again
    holderAt: stored?.holderAt || {},
    claudeDir: stored?.claudeDir || null, // login folder of the account whose CLI holds the Claude conversation
    turnTried: new Set(),
    turnText: '',
    currentMsg: null,
    init: null,
    queue: [],
  };
  if (s.waiting) {
    s.status = 'waiting';
    s.loop = stored?.loop?.active ? { ...stored.loop } : null;
  }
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

// Engines other than Claude Code get no MCP servers: they keep the memory as plain files, plus the brief.
function memoryRules(p, plain = false) {
  if (plain && engineOn(p)) {
    let brief = '';
    try {
      const st = new MemoryStore({ projectDir: p.dir });
      st.sync();
      brief = st.brief({ budget: p.config.memory?.briefBudget || 1200 }).text;
      st.close();
    } catch {
      // the brief is optional
    }
    return `- Project memory is the ${MEMORY_FOLDER}/ folder of .md notes. Each note has frontmatter (title, type: decision | knowledge | problem | idea | resource | session, tags: [..], created, updated, source: ai) and links to others with [[Note title]]. ${MEMORY_FOLDER}/INDEX.md is generated: never edit it.
- Before a task read the notes relevant to it. After an important decision (with reasoning), a discovery, a solved problem (cause + fix) or a user preference, write a new note file. Do not store what is obvious from the code or git history.

${brief}`;
  }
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
function userSection(p, plain = false) {
  const prof = profileForPrompt(2000);
  const tools = engineOn(p) && !plain ? 'When you learn a lasting fact about the user (a stated preference, their role, tools, goals), save it with user_profile_update. For earlier conversations use session_search.' : '';
  if (!prof && !tools) return '';
  return `\n\nAbout the user (USER.md, shared by all projects; the user can edit it):\n${prof || '(nothing yet)'}${tools ? `\n- ${tools}` : ''}`;
}

function projectPrompt(p, plain = false) {
  if (p.kind === 'quick') {
    return `You are chatting with the user in Mindbase Quick Chat (a desktop AI workbench). This chat belongs to no project. Reply in the language the user writes in.${userSection(p, plain)} Answer directly and conversationally; use tools only when they help (for example web search, or a file the user asks for). Files you create go to the working folder ${p.dir} unless the user names another place.${engineOn(p) ? `
${memoryRules(p, plain).replace(/project memory/g, 'personal memory')}` : ''}`;
  }
  const bm = p.config.mcp?.basicMemory
    ? `\n- You also have the basic-memory MCP server (project "mindbase-${p.slug}") pointing at ${MEMORY_FOLDER}/: use it to search and write notes.`
    : '';
  return `You are working on the project "${p.name}" in Mindbase (a desktop AI workbench). Reply in the language the user writes in.${userSection(p, plain)}
- PROJECT.md in the root holds the main goal, context, goals (a "- [ ]" list with subtasks indented by 2 spaces), tasks and a log. Read it at the start of work. Keep statuses current: [ ] todo, [~] in progress, [x] done, [!] blocked. Do not rename the headings.
${memoryRules(p, plain)}
- Save research reports in ${RESEARCH_FOLDER}/.
- After finishing a larger piece of work add one line to "## Log" in PROJECT.md: "- YYYY-MM-DD: what was done".${bm}`;
}

async function spawnProcess(s) {
  const p = getProject(s.projectId);
  const o = s.options;
  const { env, model, provider } = await processEnv(o.provider, o.model);
  s.providerKind = provider?.kind || 'subscription';
  // Another Claude account keeps its conversations in its own folder: copy this one over so --resume finds it
  // (context mode "full"), or start fresh and get the summary as text (mode "summary" or nothing to copy).
  const dir = provider?.configDir || null;
  if (s.claudeSessionId && (s.claudeDir || null) !== dir) {
    let kept = false;
    if (getSettings()['failover.context'] !== 'summary') {
      try {
        kept = copyClaudeSession(s.claudeDir, dir, p.dir, s.claudeSessionId);
      } catch {
        kept = false;
      }
    }
    if (!kept) s.claudeSessionId = null;
  }
  s.claudeDir = dir;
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
    if (wasRunning && !s.killedOnPurpose && isLimitError(s.providerKind, stderr)) {
      // the CLI quit because the account is out of its limit: treat it like a limit result
      s.killedOnPurpose = false;
      if (failoverAfterLimit(s, stderr.trim().slice(-600))) {
        emitMeta(s);
        persistIndex(getProject(s.projectId));
        return;
      }
    }
    if (code && code !== 0 && !s.killedOnPurpose) {
      addItem(s, { kind: 'note', tone: 'error', text: `The Claude process exited with code ${code}.${stderr ? `\n${stderr.trim().slice(-1500)}` : ''}` });
      if (s.loop?.active) s.loop.active = false;
    } else if (wasRunning && !s.killedOnPurpose) {
      addItem(s, { kind: 'note', tone: 'warn', text: 'The Claude process stopped.' });
    }
    s.killedOnPurpose = false;
    emitMeta(s);
    persistIndex(getProject(s.projectId));
    if (wasRunning) afterLaneTurn(s);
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
        // the CLI reports a reached limit as a made-up ("synthetic") assistant message
        if (m.model === '<synthetic>') {
          const t = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
          if (isLimitError(s.providerKind, t)) s.turnLimited = t;
        }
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
      if (ev.rate_limit_info) {
        applyRateLimit(limitState, s.options.provider || 'subscription', ev.rate_limit_info);
        if (ev.rate_limit_info.status === 'rejected') s.turnRejected = true;
        saveLimitState();
        broadcastLimits();
      }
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
  if (s.turnHolder) s.holderAt = { ...(s.holderAt || {}), [s.turnHolder]: nowIso() };
  // A turn cut off by a usage limit is retried on the next account (or waits for the reset).
  const limitText = s.turnLimited || (ev.is_error && (s.turnRejected || isLimitError(s.providerKind, `${ev.result || ''}\n${(ev.errors || []).join('\n')}`)) ? `${s.turnLimited || ev.result || (ev.errors || []).join('\n') || 'usage limit reached'}` : '');
  s.turnLimited = null;
  s.turnRejected = false;
  if (limitText && failoverAfterLimit(s, limitText)) {
    s.turnTools = [];
    s.turnSteps = [];
    s.turnSkills = [];
    emitMeta(s);
    persistIndex(getProject(s.projectId));
    return;
  }
  if (!ev.is_error) {
    markWorking(limitState, s.options.provider || 'subscription');
    s.waitRetries = 0;
  }
  maybeCapture(s, text, ev);
  maybeLearnSkill(s, text, ev);
  fireWaiters(s, text, ev);

  if (s.handoff) {
    handoffPlan(s);
  } else if (s.queue.length) {
    const next = s.queue.shift();
    sendRaw(s, next.text);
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
  afterLaneTurn(s);
}

function fireWaiters(s, text, ev) {
  const waiters = resultWaiters.get(s.key);
  if (!waiters) return;
  resultWaiters.delete(s.key);
  for (const fn of waiters) {
    try {
      fn(text, ev);
    } catch {
      // a waiter must not break the session
    }
  }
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

const RETRY_PREFIX = 'The previous answer was cut off by a usage limit; continue where it stopped.';
const providerLabel = (e) => {
  try {
    const p = getProvider(e.provider);
    return `${p.name}${e.model ? ` · ${e.model}` : ''}`;
  } catch {
    return e.provider;
  }
};
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const providerIds = () => new Set(listProviders().map((p) => p.id));
const entryOf = (o) => ({ provider: o.provider || 'subscription', model: o.model || '' });
const sameEntry = (a, b) => a.provider === b.provider && (a.model || '') === (b.model || '');
// Where a provider keeps its own copy of the conversation: every Claude Code account shares one (the file is
// copied between login folders), each other app account has its own.
const holderOf = (prov) => (isEngineKind(prov.kind) ? `engine:${prov.id}` : 'claude');

// Before a turn: stay on the chat's account while it has room, otherwise move to the next usable entry of the
// fallback order, and back to the chat's own account once its limit has reset. Returns false when the turn waits.
function chooseAccount(s, text) {
  const set = getSettings();
  if (set['failover.enabled'] === false) return true;
  const cur = entryOf(s.options);
  const home = s.home || cur;
  const queue = Array.isArray(set['failover.queue']) ? set['failover.queue'] : [];
  const ids = providerIds();
  const exists = (id) => ids.has(id);
  // a removed provider: getProvider falls back to the first one, as before
  if (!exists(cur.provider) && !exists(home.provider)) return true;
  const switchAt = Number(set['failover.switchAt']) || 0.95;
  if (s.forceTry) {
    // "Resume now": try the current account even if it is marked as out of its limit
    s.forceTry = false;
    return true;
  }
  let pick = pickEntry({ home, queue, tried: s.turnTried, state: limitState, switchAt, exists });
  // nothing below the threshold: an account that is nearly full still beats waiting
  if (!pick) pick = pickEntry({ home, queue, tried: s.turnTried, state: limitState, switchAt: 2, exists });
  if (!pick) {
    startWaiting(s, text, `${providerLabel(cur)} and every account in the fallback order are out of their limits.`);
    return false;
  }
  if (sameEntry(pick, cur)) return true;
  const st = usable(limitState, cur.provider, Date.now(), switchAt);
  let why;
  if (sameEntry(pick, home)) why = `${providerLabel(home)} has its limit back; switched back to it.`;
  else if (st.why === 'near') why = `${providerLabel(cur)} is at ${Math.round((st.utilization || 0) * 100)}% of its limit; switched to ${providerLabel(pick)}.`;
  else if (st.why === 'exhausted') why = `${providerLabel(cur)} is out of its limit${st.until ? ` until ${clock(st.until)}` : ''}; switched to ${providerLabel(pick)}.`;
  else if (s.turnTried.has(cur.provider)) why = `Retrying on ${providerLabel(pick)}.`;
  else why = `Switched to ${providerLabel(pick)}.`;
  s.home = sameEntry(pick, home) ? null : home;
  s.options = { ...s.options, provider: pick.provider, model: pick.model || s.options.model };
  addItem(s, { kind: 'note', tone: 'warn', failover: { from: cur, to: pick }, text: why });
  return true;
}

// A turn ended with "usage limit reached". Marks the account, then retries the turn on the next account.
// Returns false when failover is off (the error stays as it is).
function failoverAfterLimit(s, limitText) {
  const prov = s.options.provider || 'subscription';
  const until = parseReset(limitText);
  const e = markExhausted(limitState, prov, { until, reason: 'usage limit reached' });
  saveLimitState();
  broadcastLimits();
  if (getSettings()['failover.enabled'] === false) return false;
  s.turnTried.add(prov);
  addItem(s, { kind: 'note', tone: 'warn', text: `${providerLabel(entryOf(s.options))} reached its usage limit${e.until && !e.unknownReset ? ` (resets ${clock(e.until)})` : ''}.` });
  const base = s.turnPrompt || s.lastUserText || '';
  const prompt = base.startsWith(RETRY_PREFIX) ? base : `${RETRY_PREFIX}\n\n${base}`;
  sendRaw(s, prompt, { retry: true });
  return true;
}

// Every account is out of its limit: wait for the earliest reset (or retry later), then resume by itself.
function startWaiting(s, prompt, reason) {
  const set = getSettings();
  s.status = 'idle';
  if (set['failover.wait'] === false) {
    addItem(s, { kind: 'note', tone: 'error', text: `${reason} Turn on "Wait for the limit and continue" in Settings → AI Accounts & Models to have Mindbase resume by itself.` });
    if (s.loop?.active) s.loop.active = false;
    fireWaiters(s, '', { is_error: true, result: reason });
    emitMeta(s);
    persistIndex(getProject(s.projectId));
    afterLaneTurn(s);
    return;
  }
  const ids = providerIds();
  const home = s.home || entryOf(s.options);
  const until = wakeTime({ home, queue: set['failover.queue'] || [], state: limitState, exists: (id) => ids.has(id), retries: s.waitRetries || 0 });
  s.waitRetries = (s.waitRetries || 0) + 1;
  s.waiting = { until, reason, prompt, turnPrompt: s.turnPrompt || prompt, at: Date.now() };
  s.status = 'waiting';
  addItem(s, { kind: 'note', tone: 'warn', waiting: true, text: `${reason} Waiting for a limit to reset; resuming at ${clock(until)}.` });
  emitMeta(s);
  persistIndex(getProject(s.projectId));
}

function resumeWaiting(s, now = false) {
  const w = s.waiting;
  if (!w) return;
  s.waiting = null;
  s.status = 'idle';
  s.turnTried = new Set();
  s.turnPrompt = w.turnPrompt || w.prompt;
  if (now) s.forceTry = true;
  addItem(s, { kind: 'note', tone: 'info', text: now ? 'Resuming now.' : 'A limit has reset; resuming.' });
  sendRaw(s, w.prompt, { retry: true });
}

// Public: the waiting card's buttons.
export function waitAction(projectId, key, action) {
  const s = sessions.get(key);
  if (!s || s.projectId !== projectId || !s.waiting) throw httpError(404, 'This chat is not waiting');
  if (action === 'resume') resumeWaiting(s, true);
  else {
    s.waiting = null;
    s.status = 'idle';
    s.queue = [];
    if (s.loop?.active) s.loop.active = false;
    addItem(s, { kind: 'note', tone: 'warn', text: 'Stopped waiting for the limit.' });
    emitMeta(s);
    persistIndex(getProject(projectId));
  }
  return meta(s);
}

// Re-arms chats that were waiting when the app closed, and resumes waits that are due (every 30 s).
let failoverTimer = null;
export function startFailover() {
  if (failoverTimer) return;
  for (const p of [...listProjects(), { id: QUICK_ID }]) {
    let full;
    try {
      full = getProject(p.id);
    } catch {
      continue;
    }
    for (const x of readJson(indexFile(full), [])) {
      if (!x.waiting) continue;
      try {
        loadOrCreate(full.id, x.key);
      } catch {
        // a broken entry must not stop the others
      }
    }
  }
  failoverTimer = setInterval(() => {
    const now = Date.now();
    for (const s of sessions.values()) {
      if (!s.waiting || s.waiting.until > now) continue;
      try {
        resumeWaiting(s);
      } catch {
        // retried on the next tick
      }
    }
  }, 30000);
  failoverTimer.unref?.();
}

async function sendRaw(s, text, { retry = false } = {}) {
  const p = getProject(s.projectId);
  if (!retry) {
    s.turnTried = new Set();
    s.turnPrompt = String(text);
  }
  s.turnTools = [];
  s.turnSteps = [];
  s.turnSkills = [];
  s.turnLimited = null;
  s.turnRejected = false;
  if (!chooseAccount(s, text)) return;
  s.status = 'running';
  s.turnText = '';
  s.lastUserText = String(s.turnPrompt || text).slice(0, 6000);
  emitMeta(s);
  let prov;
  try {
    prov = getProvider(s.options.provider);
  } catch (e) {
    s.status = 'idle';
    addItem(s, { kind: 'note', tone: 'error', text: e.message });
    emitMeta(s);
    afterLaneTurn(s);
    return;
  }
  const engine = isEngineKind(prov.kind);
  if (engine) {
    // a Claude process from earlier turns of this chat is not needed while another app answers
    if (s.proc) {
      s.killedOnPurpose = true;
      s.proc.kill();
      s.proc = null;
    }
  } else if (!s.proc || s.sig !== signature(p, s.options, s.pick)) {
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
      afterLaneTurn(s);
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
  s.turnHolder = holderOf(prov);
  if (engine) return startEngineTurn(s, text, prov);
  // A Claude conversation that is new, or that missed turns answered by another app, gets them as text.
  let content = text;
  if (!s.claudeSessionId) {
    const history = transferHistory(s, prov);
    if (history) content = `Earlier in this conversation (it ran on another AI account; continue from here):\n${history}\n\n---\n\n${text}`;
  } else {
    const gap = missedTurns(s, 'claude');
    if (gap) content = `Meanwhile this conversation continued on another AI app:\n${gap}\n\n---\n\n${text}`;
  }
  write(s, { type: 'user', message: { role: 'user', content } });
}

// The chat's messages as plain text, oldest first, without the message being sent now.
// `since`: only items after this time; `maxChars`: trimmed from the oldest side.
function historyText(s, { since = null, maxChars = 12000, perItem = 1500 } = {}) {
  let items = [];
  try {
    items = getTranscript(s.projectId, s.key);
  } catch {
    return '';
  }
  const lines = [];
  for (const it of items) {
    if (since && !(it.ts > since)) continue;
    if (it.kind === 'user' && !it.auto) lines.push({ user: true, text: `User: ${String(it.shown || it.text || '').slice(0, perItem)}` });
    else if (it.kind === 'assistant' && !it.parent) {
      const t = (it.blocks || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      if (t) lines.push({ user: false, text: `Assistant: ${t.slice(0, perItem)}` });
    }
  }
  while (lines.length && lines[lines.length - 1].user) lines.pop(); // the message(s) being sent now
  let out = '';
  for (const l of lines.reverse()) {
    if (out.length + l.text.length > maxChars) break;
    out = `${l.text}\n\n${out}`;
  }
  return out.trim();
}

// The last messages of this chat, for an app that starts without its own copy of the conversation.
function recentHistory(s) {
  return historyText(s);
}

// What to give an app that starts this conversation fresh: the whole transcript (context mode "full", trimmed
// to ~60% of the model's context window) or the last messages (mode "summary").
function transferHistory(s, prov) {
  if (getSettings()['failover.context'] === 'summary') return recentHistory(s);
  const chars = Math.floor(contextTokens(prov.id, s.options.model) * 0.6 * 3.5);
  return historyText(s, { maxChars: Math.max(12000, chars), perItem: 20000 });
}

// Turns another app answered since this conversation store last did.
function missedTurns(s, holder) {
  const since = s.holderAt?.[holder];
  if (!since) return '';
  const others = Object.entries(s.holderAt || {}).some(([h, at]) => h !== holder && at > since);
  if (!others) return '';
  return historyText(s, { since, maxChars: 60000, perItem: 6000 });
}

// One turn on a non-Claude engine (Codex, Gemini CLI, Copilot CLI, Qwen Code).
async function startEngineTurn(s, text, prov) {
  const p = getProject(s.projectId);
  const kind = prov.kind;
  s.providerKind = kind;
  const req = s.options.model;
  const model = req && !['opus', 'sonnet', 'haiku', 'fable'].includes(req) ? req : 'default';
  // resume only this account's own conversation (a second Codex account cannot see the first one's)
  const own = s.engine && (s.engine.provider ? s.engine.provider === prov.id : s.engine.kind === kind && prov.id === kind);
  const resumeId = own && kind !== 'copilot' ? s.engine.id : null;
  let prompt = text;
  if (!resumeId) {
    const history = transferHistory(s, prov);
    prompt = `${projectPrompt(p, true)}\n\n${history ? `Earlier in this conversation:\n${history}\n\n` : ''}---\n\n${text}`;
  } else {
    const gap = missedTurns(s, holderOf(prov));
    if (gap) prompt = `Meanwhile this conversation continued on another AI app:\n${gap}\n\n---\n\n${text}`;
  }
  s.init = { model: model === 'default' ? `${ACCOUNTS[kind].app} (default model)` : model, tools: [], skills: [], plugins: [], mcp_servers: [], slash_commands: [] };
  emitMeta(s);
  let msgId = randomUUID();
  const onEvent = (e) => {
    switch (e.t) {
      case 'session':
        s.engine = { kind, id: e.id, provider: prov.id };
        break;
      case 'delta':
        broadcast({ t: 'delta', key: s.key, msgId, index: 0, kind: 'text', text: e.text });
        break;
      case 'text':
        s.turnText += `${e.text}\n`;
        addItem(s, { kind: 'assistant', msgId, parent: null, blocks: [{ type: 'text', text: e.text }] });
        msgId = randomUUID();
        break;
      case 'thinking':
        addItem(s, { kind: 'assistant', msgId: randomUUID(), parent: null, blocks: [{ type: 'thinking', text: e.text }] });
        break;
      case 'tool': {
        const i = e.input || {};
        (s.turnTools ||= []).push(e.name);
        (s.turnSteps ||= []).push(`${e.name}: ${String(i.command || i.file_path || i.path || i.query || '').replace(/\s+/g, ' ').slice(0, 140)}`);
        addItem(s, { kind: 'assistant', msgId: randomUUID(), parent: null, blocks: [{ type: 'tool_use', id: e.id, name: e.name, input: i }] });
        break;
      }
      case 'toolResult':
        addItem(s, { kind: 'tool_result', parent: null, results: [{ tool_use_id: e.id, is_error: !!e.isError, text: e.text || '' }] });
        break;
      case 'note':
        addItem(s, { kind: 'note', tone: e.tone || 'info', text: e.text });
        break;
      case 'done': {
        s.engineRun = null;
        const u = e.usage || {};
        s.context = (u.in || 0) + (u.cacheRead || 0);
        if (u.in || u.out || u.cacheRead) recordUsage({ projectId: s.projectId, session: s.key, source: s.loop?.active ? 'loop' : 'chat', provider: kind, models: { [e.model || kind]: { in: u.in || 0, out: u.out || 0, cacheRead: u.cacheRead || 0, cacheWrite: 0, cost: 0 } } });
        if (e.isError && e.error) addItem(s, { kind: 'note', tone: e.error === 'Interrupted' ? 'warn' : 'error', text: `${ACCOUNTS[kind].app}: ${e.error}` });
        setTimeout(() => turnEndHook(s.projectId), 0);
        onResult(s, { subtype: e.isError ? 'error_during_execution' : 'success', is_error: !!e.isError, result: e.error || '', duration_ms: e.durationMs, num_turns: 1, total_cost_usd: 0, usage: { output_tokens: u.out || 0 }, errors: null });
        break;
      }
      default:
        break;
    }
  };
  try {
    s.engineRun = await runEngineTurn(kind, { model, prompt, cwd: p.dir, permissionMode: s.options.permissionMode, resumeId, env: accountEnv(kind, prov.configDir) }, onEvent);
  } catch (e) {
    s.engineRun = null;
    s.status = 'idle';
    addItem(s, { kind: 'note', tone: 'error', text: e.message });
    emitMeta(s);
    afterLaneTurn(s);
  }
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
  const multi = mode === 'chat' && (body.options && 'route' in body.options ? body.options.route : s.options.route) === 'multi';
  if (mode !== 'loop' && !text && !multi) throw httpError(400, 'Write a message');
  if (s.status === 'running' || s.status === 'permission' || s.status === 'waiting') {
    if (mode !== 'chat') throw httpError(409, s.status === 'waiting' ? 'The chat is waiting for a usage limit to reset. Resume or cancel the wait first.' : 'The AI is still working. Wait or stop it.');
    const it = addItem(s, { kind: 'user', text, mode, queued: true });
    s.queue.push({ id: it.id, text });
    emitMeta(s);
    return meta(s);
  }
  if (body.options) {
    // a model the user picked replaces the one a fallback switch was going back to
    if (body.options.provider && !sameEntry(entryOf(body.options), entryOf(s.options))) s.home = null;
    s.options = { ...s.options, ...body.options };
  }
  if (body.planKickoff) s.planKickoff = true;
  if (mode === 'plan') s.options.permissionMode = 'plan';
  else if (s.options.permissionMode === 'plan' && body.options?.permissionMode !== 'plan') {
    s.options.permissionMode = getProject(projectId).config.defaults.permissionMode || 'acceptEdits';
  }
  if (s.title === 'New chat' || s.title === 'Nowa rozmowa') s.title = (mode === 'loop' ? mo.goal : text || 'Multi: PROJECT.md tasks').replace(/\s+/g, ' ').slice(0, 70);
  if (multi) {
    addItem(s, { kind: 'user', text: text || 'Work on the open tasks from PROJECT.md.', mode: 'chat' });
    planMulti(s, text).catch(() => {});
    persistIndex(getProject(projectId));
    return meta(s);
  }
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

// Auto routing runs before every turn of an Auto chat. Auto-pick of skills runs once per conversation (or on
// request), before the first turn that needs it.
async function startTurn(s, prompt, task, repick) {
  let engine = false;
  if (s.options.route === 'auto') await autoRoute(s, task).catch(() => {});
  try {
    engine = isEngineKind(getProvider(s.options.provider).kind);
  } catch {
    // sendRaw reports a missing provider
  }
  if (s.options.autoPick && !engine && (!s.pick || repick)) {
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

// Auto: the orchestrator picks one of the project's models for this message. A failure keeps the current model.
async function autoRoute(s, task) {
  const p = getProject(s.projectId);
  const models = p.config.models || [];
  // the user picked a model for this one message from the "Auto →" line
  const once = takeOnce(s.options, models);
  s.options = once.options;
  if (once.pick) {
    s.autoPick = once.pick;
    s.home = null;
    addItem(s, { kind: 'note', tone: 'info', route: once.pick, text: `Auto → ${modelLabel(once.pick, listProviders())}: ${once.pick.why}` });
    return emitMeta(s);
  }
  if (models.length < 2) return;
  s.status = 'running';
  broadcast({ t: 'transient', key: s.key, text: 'Choosing a model for this task…' });
  emitMeta(s);
  const providers = listProviders();
  const current = entryOf(s.options);
  try {
    const entry = orchestratorEntry(getSettings(), providers, models);
    const answer = await askOrchestrator(routePrompt(task, describeModels(models, providers), current), { projectId: s.projectId, entry });
    const pick = validatePick(answer, models);
    if (!pick) throw new Error('it named a model that is not in this project');
    s.options = withPick(s.options, pick);
    s.autoPick = pick;
    s.home = null;
    addItem(s, { kind: 'note', tone: 'info', route: pick, text: `Auto → ${modelLabel(pick, providers)}${pick.why ? `: ${pick.why}` : ''}` });
  } catch (e) {
    const def = projectDefault(p.config);
    const ok = models.some((m) => sameEntry(entryOf(m), current));
    if (!ok && def) s.options = withPick(s.options, def);
    addItem(s, { kind: 'note', tone: 'warn', text: `Auto could not pick a model (${String(e.message || e).slice(0, 200)}). Using ${modelLabel(entryOf(s.options), providers)}.` });
  }
  emitMeta(s);
}

export function repick(projectId, key) {
  const s = loadOrCreate(projectId, key);
  s.pick = null;
  emitMeta(s);
  persistIndex(getProject(projectId));
  return meta(s);
}

// ---------- Multi: the orchestrator splits a task into parallel lanes, one model each ----------

function todoTasks(p) {
  const plan = parsePlan(readText(join(p.dir, 'PROJECT.md')));
  return [...plan.goals.flatMap((g) => g.tasks), ...plan.tasks].filter((t) => t.status === 'todo').map((t) => t.text).slice(0, MAX_PARTS);
}

// Plans the parts of a Multi message and shows them as a card in the chat. YOLO starts them right away.
// An empty message works on the open PROJECT.md tasks; the orchestrator then only assigns the models.
async function planMulti(s, text) {
  const p = getProject(s.projectId);
  const models = p.config.models || [];
  const providers = listProviders();
  const fallback = projectDefault(p.config) || entryOf(s.options);
  s.status = 'running';
  broadcast({ t: 'transient', key: s.key, text: 'Splitting the task into parts…' });
  emitMeta(s);
  let parts = [];
  try {
    const entry = orchestratorEntry(getSettings(), providers, models);
    const ask = (prompt) => askOrchestrator(prompt, { projectId: s.projectId, entry });
    const modelsText = describeModels(models, providers);
    if (text) parts = await planParts(text, models, { ask, fallback, modelsText });
    else {
      const tasks = todoTasks(p);
      if (!tasks.length) throw new Error('PROJECT.md has no open tasks; write what to do');
      if (models.length < 2) parts = tasks.map((task) => ({ task, ...fallback, why: 'only model in the project' }));
      else {
        const list = tasks.map((t, i) => `${i + 1}. ${t}`).join('\n');
        parts = validateParts(await ask(splitPrompt(`Use exactly these tasks as the parts, one part each, in this order, and only choose the models:\n${list}`, modelsText, tasks.length)), models, fallback);
        // keep the user's task texts even if the orchestrator rephrased them
        parts = tasks.map((task, i) => ({ ...(parts[i] || { ...fallback, why: '' }), task }));
      }
    }
    if (!parts.length) throw new Error('it gave no usable parts');
  } catch (e) {
    s.status = 'idle';
    addItem(s, { kind: 'note', tone: 'warn', text: `Multi could not split this task (${String(e.message || e).slice(0, 200)}).` });
    emitMeta(s);
    return;
  }
  s.status = 'idle';
  const item = addItem(s, { kind: 'multi-plan', parts, task: text, status: 'pending' });
  emitMeta(s);
  if (isYolo(s)) runPlanItem(s, item, parts);
}

// Starts one chat per part, as one group in the chats list. Each lane runs on its part's model.
export function startLanes(projectId, parts, { group = randomUUID(), parent = null, whole = '' } = {}) {
  const p = getProject(projectId);
  return parts.map((part, i) => {
    const s = loadOrCreate(projectId, null);
    s.group = group;
    s.lane = i + 1;
    s.parent = parent?.key || null;
    s.title = `Multi ${i + 1}/${parts.length}: ${part.task}`.replace(/\s+/g, ' ').slice(0, 70);
    s.options = { ...s.options, ...(parent ? parent.options : {}), provider: part.provider, model: part.model, route: null };
    const prompt = lanePrompt(i, parts, whole);
    addItem(s, { kind: 'user', text: prompt, mode: 'multi', shown: part.task });
    startTurn(s, prompt, part.task);
    persistIndex(p);
    return meta(s);
  });
}

function runPlanItem(s, item, parts) {
  const lanes = startLanes(s.projectId, parts, { parent: s, whole: item.task || '' });
  updateItem(s, { ...item, parts, status: 'started', lanes: lanes.map((l) => l.key) });
  persistIndex(getProject(s.projectId));
  return lanes;
}

function planItem(s, itemId) {
  const item = getTranscript(s.projectId, s.key).find((x) => x.id === itemId && x.kind === 'multi-plan');
  if (!item) throw httpError(404, 'No such Multi plan');
  if (item.status !== 'pending') throw httpError(409, `This plan was already ${item.status}`);
  return item;
}

// Run: the user confirmed the (possibly edited) parts.
export function runMulti(projectId, key, body = {}) {
  const s = loadOrCreate(projectId, key);
  const item = planItem(s, body.itemId);
  const p = getProject(projectId);
  const parts = validateParts({ parts: Array.isArray(body.parts) ? body.parts : item.parts }, p.config.models || [], projectDefault(p.config) || entryOf(s.options));
  if (!parts.length) throw httpError(400, 'The plan has no parts with a task');
  return runPlanItem(s, item, parts);
}

export function cancelMulti(projectId, key, body = {}) {
  const s = loadOrCreate(projectId, key);
  const item = planItem(s, body.itemId);
  updateItem(s, { ...item, status: 'cancelled' });
  return { ok: true };
}

const BUSY = new Set(['running', 'permission', 'waiting']);
const summarizing = new Set(); // multi-plan item ids being summarized

// What a lane did: its answers (newest kept when trimmed), whether its work has ended, and the last error.
function laneState(projectId, key) {
  const live = sessions.get(key);
  let items = [];
  try {
    items = getTranscript(projectId, key);
  } catch {
    return { ended: true, text: '', error: 'the chat is missing' };
  }
  const text = items
    .filter((x) => x.kind === 'assistant' && !x.parent)
    .map((x) => (x.blocks || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'))
    .filter((t) => t.trim())
    .join('\n\n');
  const last = [...items].reverse().find((x) => x.kind === 'result' || (x.kind === 'note' && x.tone === 'error'));
  const busy = live && (BUSY.has(live.status) || live.queue?.length);
  const error = !last ? '' : last.kind === 'note' ? last.text : last.isError ? (last.errors || []).join('; ') || last.subtype || 'error' : '';
  return { ended: !!last && !busy, text, error };
}

// A Multi lane finished a turn: when every lane of its plan has ended, the orchestrator summarizes their work
// in the chat that started them.
function afterLaneTurn(s) {
  if (!s.parent) return;
  setTimeout(() => {
    let parent;
    try {
      parent = loadOrCreate(s.projectId, s.parent);
    } catch {
      return; // the Multi chat was deleted
    }
    const item = getTranscript(s.projectId, parent.key).find((x) => x.kind === 'multi-plan' && x.status === 'started' && (x.lanes || []).includes(s.key));
    if (!item || summarizing.has(item.id)) return;
    const states = item.lanes.map((k) => laneState(s.projectId, k));
    if (!states.every((x) => x.ended)) return;
    summarizing.add(item.id);
    summarizeMulti(parent, item, states).finally(() => summarizing.delete(item.id));
  }, 0);
}

async function summarizeMulti(parent, item, states) {
  const p = getProject(parent.projectId);
  const providers = listProviders();
  const lanes = item.lanes.map((k, i) => ({ task: item.parts[i]?.task || '', model: modelLabel(item.parts[i], providers), ...states[i] }));
  updateItem(parent, { ...item, status: 'summarizing' });
  broadcast({ t: 'transient', key: parent.key, text: 'The orchestrator is summarizing the agents’ work…' });
  let text = '';
  try {
    const entry = orchestratorEntry(getSettings(), providers, p.config.models || []);
    const answer = await askOrchestrator(summaryPrompt(item.task || '', lanes), { projectId: p.id, entry });
    text = String(answer?.summary || '').trim();
    if (!text) throw new Error('it gave an empty summary');
  } catch (e) {
    addItem(parent, { kind: 'note', tone: 'warn', text: `The orchestrator could not summarize the agents’ work (${String(e.message || e).slice(0, 200)}). Their reports are below.` });
    text = lanes.map((l, i) => `**${i + 1}. ${l.task}**${l.error ? ` (error: ${l.error})` : ''}\n\n${l.text.trim().slice(-1500) || '(no answer)'}`).join('\n\n');
  }
  addItem(parent, { kind: 'assistant', msgId: randomUUID(), parent: null, multiSummary: item.id, blocks: [{ type: 'text', text }] });
  updateItem(parent, { ...item, status: 'done' });
  emitMeta(parent);
  persistIndex(p);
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
      if (s.planKickoff) {
        // The first chat of a new project only plans. After approval it saves the plan and stops; a fresh chat
        // executes it, so the long planning talk is not carried along as context.
        s.handoff = { plan: planText(req.input) };
        write(s, { type: 'control_request', request_id: randomUUID(), request: { subtype: 'set_permission_mode', mode: 'acceptEdits' } });
        response = {
          behavior: 'deny',
          message:
            'The user APPROVED this plan. Do not implement anything in this chat: a fresh chat will execute the plan. Now only save the approved plan to PROJECT.md in its current format (main goal with a done criterion, goals with subtasks, order of work) and create the first memory notes. Then stop with one short sentence.',
        };
      }
    }
  } else {
    response = { behavior: 'deny', message: decision.message || 'The user declined in Mindbase.' };
  }
  write(s, { type: 'control_response', response: { subtype: 'success', request_id: reqId, response } });
  if (s.handoff && req.tool === 'ExitPlanMode') addItem(s, { kind: 'note', tone: 'good', text: 'Plan approved. The AI saves it to PROJECT.md, then a fresh chat executes it.' });
  else addItem(s, { kind: 'note', tone: decision.allow ? 'info' : 'warn', text: `${decision.allow ? 'Allowed' : 'Denied'}: ${req.display}` });
  s.status = s.pending.size ? 'permission' : 'running';
  emitMeta(s);
}

// The plan from an ExitPlanMode request: inline text, or the plan file newer CLI versions write.
function planText(input = {}) {
  if (input.plan) return String(input.plan);
  const f = input.planFilePath || input.plan_file_path || input.filePath;
  return f ? readText(f) : '';
}

// Ends the planning chat and starts "Execute plan" with only the approved plan (PROJECT.md and the memory come
// with the system prompt as in every chat). The UI opens the new chat.
function handoffPlan(s) {
  const plan = s.handoff?.plan || '';
  s.handoff = null;
  s.planKickoff = false;
  const p = getProject(s.projectId);
  if (!/^Plan: /.test(s.title)) s.title = `Plan: ${s.title}`.slice(0, 90);
  if (s.proc) {
    s.killedOnPurpose = true;
    s.proc.kill();
  }
  const t = loadOrCreate(s.projectId, null);
  const def = { ...p.config.defaults };
  if (!def.permissionMode || def.permissionMode === 'plan') def.permissionMode = 'acceptEdits';
  t.options = { ...def, provider: def.provider || s.options.provider, model: def.model || s.options.model };
  t.title = 'Execute plan';
  const prompt = `${plan.trim() ? `The approved plan:\n\n${plan.trim()}\n\n` : ''}Execute this plan. PROJECT.md holds the goals; update statuses as you go.`;
  addItem(s, { kind: 'note', tone: 'good', openSession: t.key, text: 'Plan saved. Execution continues in a new chat, "Execute plan", which starts with only the approved plan, PROJECT.md and the memory.' });
  addItem(t, { kind: 'user', text: prompt, mode: 'chat', shown: 'Execute the approved plan.' });
  startTurn(t, prompt, plan || 'Execute the plan from PROJECT.md');
  persistIndex(p);
  broadcast({ t: 'openChat', projectId: s.projectId, key: t.key });
}

export function interrupt(projectId, key) {
  const s = sessions.get(key);
  if (s?.waiting) {
    waitAction(projectId, key, 'cancel');
    return;
  }
  if (s?.engineRun) {
    if (s.loop) s.loop.active = false;
    s.queue = [];
    s.engineRun.kill();
    emitMeta(s);
    return;
  }
  if (!s || !s.proc) throw httpError(404, 'The session is not running');
  if (s.loop) s.loop.active = false;
  s.queue = [];
  write(s, { type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } });
  emitMeta(s);
}

// Send a queued message now: it goes first, the running turn is interrupted and the queue then continues from it.
export function sendQueuedNow(projectId, key, itemId) {
  const s = sessions.get(key);
  const i = s ? s.queue.findIndex((q) => q.id === itemId) : -1;
  if (i < 0) throw httpError(404, 'That message is no longer queued');
  if (s.status === 'waiting') throw httpError(409, 'The chat is waiting for a usage limit to reset. Resume or cancel the wait first.');
  s.queue.unshift(...s.queue.splice(i, 1));
  if (s.engineRun) s.engineRun.kill();
  else if (s.proc) write(s, { type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } });
  else throw httpError(404, 'The session is not running');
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
  if (s?.waiting) waitAction(projectId, key, 'cancel');
  s?.engineRun?.kill();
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
  if (options?.provider && !sameEntry(entryOf(options), entryOf(s.options))) s.home = null;
  // picking a normal model leaves Auto/Multi
  const next = (options?.model || options?.provider) && !('route' in options) ? { ...options, route: null } : options;
  s.options = { ...s.options, ...next };
  flushYolo(s);
  emitMeta(s);
  persistIndex(getProject(projectId));
  return meta(s);
}

export function shutdownAll() {
  for (const s of sessions.values()) {
    s.engineRun?.kill();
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
