// Messaging gateway (after OpenClaw and Hermes Agent): talk to Mindbase from your phone through your own
// Telegram or Discord bot. Each chat is an ordinary Mindbase chat in the chosen project, so you can continue it
// on the desktop. Only allowlisted user IDs are served; anyone else gets their ID and a note to ask the owner,
// and the attempt shows in Mindbase so you can allow them with one click (pairing, as in OpenClaw).
// Tokens live in ~/.mindbase/gateway.json and never go to the UI.
import { join } from 'node:path';
import WebSocket from 'ws';
import { DATA_DIR, readJson, writeJson, nowIso } from './util.mjs';
import { getProject, listProjects, QUICK_ID } from './projects.mjs';
import * as sessions from './sessions.mjs';

const FILE = join(DATA_DIR, 'gateway.json');
const STATE = join(DATA_DIR, 'gateway-state.json');
let notify = () => {};
const running = { telegram: null, discord: null };
const status = { telegram: { state: 'off' }, discord: { state: 'off' } };

export function setNotifier(fn) {
  notify = fn;
}

// ---------- config ----------

function cfg() {
  return readJson(FILE, { telegram: { enabled: false, token: '', allow: [] }, discord: { enabled: false, token: '', allow: [] }, permissionMode: 'acceptEdits', pending: [] });
}

export function publicConfig() {
  const c = cfg();
  const hide = (x) => ({ enabled: !!x?.enabled, hasToken: !!x?.token, tokenHint: x?.token ? `…${String(x.token).slice(-4)}` : '', allow: x?.allow || [] });
  return { telegram: hide(c.telegram), discord: hide(c.discord), permissionMode: c.permissionMode || 'acceptEdits', pending: c.pending || [], status };
}

export function saveConfig(patch) {
  const c = cfg();
  for (const k of ['telegram', 'discord']) {
    if (!patch[k]) continue;
    const cur = c[k] || {};
    const next = { ...cur, enabled: patch[k].enabled ?? cur.enabled };
    if (typeof patch[k].token === 'string' && patch[k].token.trim()) next.token = patch[k].token.trim();
    if (patch[k].clearToken) next.token = '';
    if (Array.isArray(patch[k].allow)) next.allow = [...new Set(patch[k].allow.map(String).map((x) => x.trim()).filter(Boolean))];
    c[k] = next;
  }
  if (['default', 'acceptEdits', 'bypassPermissions'].includes(patch.permissionMode)) c.permissionMode = patch.permissionMode;
  writeJson(FILE, c);
  restart();
  return publicConfig();
}

export function allowPending(platform, userId) {
  const c = cfg();
  c[platform].allow = [...new Set([...(c[platform].allow || []), String(userId)])];
  c.pending = (c.pending || []).filter((x) => !(x.platform === platform && x.userId === String(userId)));
  writeJson(FILE, c);
  return publicConfig();
}

export function dismissPending(platform, userId) {
  const c = cfg();
  c.pending = (c.pending || []).filter((x) => !(x.platform === platform && x.userId === String(userId)));
  writeJson(FILE, c);
  return publicConfig();
}

function rememberStranger(platform, userId, name) {
  const c = cfg();
  const known = (c.pending || []).some((x) => x.platform === platform && x.userId === String(userId));
  const list = (c.pending || []).filter((x) => !(x.platform === platform && x.userId === String(userId)));
  list.unshift({ platform, userId: String(userId), name: String(name || '').slice(0, 60), at: nowIso() });
  c.pending = list.slice(0, 10);
  writeJson(FILE, c);
  if (!known) notify({ title: `${platform === 'telegram' ? 'Telegram' : 'Discord'}: someone new messaged your bot`, body: `${name || userId} is not on the allowlist. Allow them in Automations → Gateway if you know them.` });
}

// ---------- conversations: one Mindbase chat per (platform, chat) ----------

function convState() {
  return readJson(STATE, {});
}
function setConv(id, patch) {
  const st = convState();
  st[id] = { ...(st[id] || { projectId: QUICK_ID, key: null }), ...patch };
  writeJson(STATE, st);
  return st[id];
}

const HELP = `Mindbase gateway. Write a message to talk to Claude.
/projects – list projects
/use <name> – work in a project (or /use quick for Quick Chat)
/new – start a new chat
/status – what is running
/stop – stop the current reply
/allow, /deny – answer Claude's permission question`;

function findProject(q) {
  const n = String(q || '').trim().toLowerCase();
  if (!n || n === 'quick') return { id: QUICK_ID, name: 'Quick Chat' };
  const list = listProjects();
  return list.find((p) => p.name.toLowerCase() === n) || list.find((p) => p.name.toLowerCase().includes(n)) || null;
}

// Handles one incoming message; `reply(text)` sends back to the same chat. Returns nothing.
async function onMessage(convId, text, reply) {
  const conv = convState()[convId] || setConv(convId, {});
  const t = String(text || '').trim();
  if (!t) return;
  const [cmd, ...rest] = t.split(/\s+/);
  const arg = rest.join(' ');
  switch (cmd.toLowerCase().replace(/@.*$/, '')) {
    case '/start':
    case '/help':
      return reply(HELP);
    case '/projects':
      return reply(['Quick Chat (quick)', ...listProjects().map((p) => `${p.name}`)].map((x) => `• ${x}`).join('\n') + `\n\nNow: ${conv.projectId === QUICK_ID ? 'Quick Chat' : getProject(conv.projectId).name}`);
    case '/use': {
      const p = findProject(arg);
      if (!p) return reply(`No project matches "${arg}". Try /projects.`);
      setConv(convId, { projectId: p.id, key: null });
      return reply(`Now working in ${p.name}. Your next message starts a new chat there.`);
    }
    case '/new':
      setConv(convId, { key: null });
      return reply('The next message starts a new chat.');
    case '/status': {
      const list = sessions.listSessions(conv.projectId).filter((s) => s.status === 'running' || s.status === 'permission');
      return reply(list.length ? list.map((s) => `• ${s.title}: ${s.status === 'permission' ? 'waiting for permission' : 'working'}`).join('\n') : 'Nothing is running.');
    }
    case '/stop':
      if (conv.key) sessions.interrupt(conv.projectId, conv.key);
      return reply('Stopped.');
    case '/allow':
    case '/deny': {
      const s = conv.key && sessions.listSessions(conv.projectId).find((x) => x.key === conv.key);
      const req = s?.pending?.[0];
      if (!req) return reply('No question is waiting.');
      sessions.answerPermission(conv.projectId, conv.key, req.id, { allow: cmd.toLowerCase() === '/allow', message: 'The user declined from the gateway.' });
      return reply(cmd.toLowerCase() === '/allow' ? `Allowed: ${req.display}` : `Denied: ${req.display}`);
    }
    default:
      break;
  }
  const p = getProject(conv.projectId);
  const options = { ...p.config.defaults, permissionMode: cfg().permissionMode || 'acceptEdits' };
  let meta;
  try {
    meta = sessions.send(conv.projectId, conv.key || null, { text: t, mode: 'chat', options });
  } catch (e) {
    if (conv.key) {
      setConv(convId, { key: null });
      meta = sessions.send(conv.projectId, null, { text: t, mode: 'chat', options });
    } else throw e;
  }
  if (!conv.key) {
    sessions.renameSession(conv.projectId, meta.key, `📱 ${t.replace(/\s+/g, ' ').slice(0, 60)}`);
    setConv(convId, { key: meta.key });
  }
  sessions.onceResult(meta.key, (answer, ev) => reply(ev?.is_error ? `Claude stopped with an error.${answer ? `\n${answer}` : ''}` : String(answer || '(no text reply)').trim()));
}

// Relay permission questions of gateway chats to the phone.
sessions.onPermission(({ key, req }) => {
  const st = convState();
  const convId = Object.keys(st).find((id) => st[id].key === key);
  if (!convId) return;
  const detail = req.input?.command || req.input?.file_path || req.input?.url || req.description || '';
  const send = convId.startsWith('tg:') ? running.telegram?.send : running.discord?.send;
  send?.(convId, `Claude wants to use ${req.display}${detail ? `:\n${String(detail).slice(0, 500)}` : ''}\n\nReply /allow or /deny.`);
});

function chunks(text, n) {
  const out = [];
  let s = String(text || '');
  while (s.length > n) {
    let cut = s.lastIndexOf('\n', n);
    if (cut < n * 0.5) cut = n;
    out.push(s.slice(0, cut));
    s = s.slice(cut);
  }
  if (s.trim()) out.push(s);
  return out.length ? out : ['(empty)'];
}

// ---------- Telegram (Bot API, long polling) ----------

function startTelegram(c) {
  const token = c.telegram.token;
  const api = (method, body) =>
    fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(65000) }).then((r) => r.json());
  let stop = false;
  let offset = 0;
  const send = async (convId, text) => {
    const chatId = convId.slice(3);
    for (const part of chunks(text, 3900)) await api('sendMessage', { chat_id: chatId, text: part }).catch(() => {});
  };
  (async () => {
    const me = await api('getMe').catch((e) => ({ ok: false, description: e.message }));
    if (!me.ok) {
      status.telegram = { state: 'error', error: me.description || 'Invalid token' };
      return;
    }
    status.telegram = { state: 'on', bot: `@${me.result.username}` };
    while (!stop) {
      try {
        const r = await api('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
        if (!r.ok) throw new Error(r.description);
        for (const u of r.result) {
          offset = u.update_id + 1;
          const m = u.message;
          if (!m?.text || !m.from) continue;
          const allow = cfg().telegram.allow || [];
          const convId = `tg:${m.chat.id}`;
          if (!allow.includes(String(m.from.id))) {
            rememberStranger('telegram', m.from.id, [m.from.first_name, m.from.username && `@${m.from.username}`].filter(Boolean).join(' '));
            await send(convId, `You are not allowed to use this Mindbase yet. Your Telegram ID is ${m.from.id}. Ask the owner to allow it.`);
            continue;
          }
          api('sendChatAction', { chat_id: m.chat.id, action: 'typing' }).catch(() => {});
          onMessage(convId, m.text, (text) => send(convId, text)).catch((e) => send(convId, `Error: ${e.message}`));
        }
        status.telegram.error = undefined;
      } catch (e) {
        if (stop) break;
        status.telegram = { ...status.telegram, error: e.message };
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  })();
  return { stop: () => (stop = true), send };
}

// ---------- Discord (Gateway WebSocket + REST) ----------

function startDiscord(c) {
  const token = c.discord.token;
  const rest = (path, body) =>
    fetch(`https://discord.com/api/v10${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bot ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());
  let ws = null;
  let hb = null;
  let seq = null;
  let stop = false;
  let me = null;
  const send = async (convId, text) => {
    for (const part of chunks(text, 1900)) await rest(`/channels/${convId.slice(3)}/messages`, { content: part }).catch(() => {});
  };
  const connect = () => {
    ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json');
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.s) seq = msg.s;
      if (msg.op === 10) {
        clearInterval(hb);
        hb = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ op: 1, d: seq })), msg.d.heartbeat_interval);
        // intents: GUILD_MESSAGES (1<<9) | DIRECT_MESSAGES (1<<12) | MESSAGE_CONTENT (1<<15)
        ws.send(JSON.stringify({ op: 2, d: { token, intents: (1 << 9) | (1 << 12) | (1 << 15), properties: { os: 'windows', browser: 'mindbase', device: 'mindbase' } } }));
      } else if (msg.op === 0 && msg.t === 'READY') {
        me = msg.d.user;
        status.discord = { state: 'on', bot: `${me.username}` };
      } else if (msg.op === 0 && msg.t === 'MESSAGE_CREATE') {
        const m = msg.d;
        if (!m.content || m.author?.bot) return;
        const isDm = !m.guild_id;
        const mentioned = (m.mentions || []).some((u) => u.id === me?.id);
        if (!isDm && !mentioned) return; // in servers, only answer when mentioned
        const text = m.content.replace(/<@!?\d+>/g, '').trim();
        const convId = `dc:${m.channel_id}`;
        if (!(cfg().discord.allow || []).includes(String(m.author.id))) {
          rememberStranger('discord', m.author.id, m.author.username);
          send(convId, `You are not allowed to use this Mindbase yet. Your Discord ID is ${m.author.id}. Ask the owner to allow it.`);
          return;
        }
        rest(`/channels/${m.channel_id}/typing`, {}).catch(() => {});
        onMessage(convId, text, (t) => send(convId, t)).catch((e) => send(convId, `Error: ${e.message}`));
      } else if (msg.op === 9) {
        status.discord = { state: 'error', error: 'Discord refused the session. Check the token and enable MESSAGE CONTENT INTENT for the bot.' };
      }
    });
    ws.on('close', (code) => {
      clearInterval(hb);
      if (code === 4004) status.discord = { state: 'error', error: 'Invalid bot token' };
      else if (code === 4014) status.discord = { state: 'error', error: 'Enable MESSAGE CONTENT INTENT in the Discord developer portal (Bot → Privileged Gateway Intents).' };
      if (!stop && code !== 4004 && code !== 4014) setTimeout(connect, 5000);
    });
    ws.on('error', (e) => (status.discord = { ...status.discord, error: e.message }));
  };
  connect();
  return {
    stop: () => {
      stop = true;
      clearInterval(hb);
      ws?.close();
    },
    send,
  };
}

// ---------- lifecycle ----------

export function restart() {
  for (const k of ['telegram', 'discord']) {
    running[k]?.stop();
    running[k] = null;
    status[k] = { state: 'off' };
  }
  const c = cfg();
  if (c.telegram?.enabled && c.telegram.token) {
    status.telegram = { state: 'connecting' };
    running.telegram = startTelegram(c);
  }
  if (c.discord?.enabled && c.discord.token) {
    status.discord = { state: 'connecting' };
    running.discord = startDiscord(c);
  }
}

export function stopAll() {
  for (const k of ['telegram', 'discord']) running[k]?.stop();
}
