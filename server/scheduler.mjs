// Automations (after OpenClaw and Hermes Agent): scheduled prompts and a per-project heartbeat.
// - A schedule runs a prompt in a project (or Quick Chat) every N minutes, daily at a time, or on a cron expression.
// - The heartbeat wakes every N minutes inside active hours, reads HEARTBEAT.md (a checklist the user writes) and
//   either does what is due or answers HEARTBEAT_OK. Anything other than HEARTBEAT_OK becomes a notification.
// Each run is an ordinary Mindbase chat, so it is visible, resumable and uses the user's own Claude login.
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, readJson, writeJson, nowIso } from './util.mjs';
import { getProject, listProjects, saveConfig, QUICK_ID } from './projects.mjs';
import * as sessions from './sessions.mjs';

const FILE = join(DATA_DIR, 'schedules.json');
const OK_TOKEN = 'HEARTBEAT_OK';
let notify = () => {};
const automationKeys = new Set();
export const isAutomationSession = (key) => automationKeys.has(key);
let timer = null;

export function setNotifier(fn) {
  notify = fn;
}

export const HEARTBEAT_TEMPLATE = `# Heartbeat checklist

Claude reads this file on every heartbeat and acts only on what is due. Keep items short and checkable.
If nothing needs attention, Claude answers HEARTBEAT_OK and you are not disturbed.

- [ ] Check whether the tests still pass; if not, find the cause and tell me.
- [ ] Look for new TODO/FIXME comments added since the last heartbeat.
- [ ] If PROJECT.md has a task marked [~] with no progress in the log for 2 days, ask me about it.
`;

// ---------- cron (5 fields: minute hour day-of-month month day-of-week) ----------

function field(spec, min, max) {
  const out = new Set();
  for (const part of String(spec).split(',')) {
    const [range, stepS] = part.split('/');
    const step = Number(stepS) || 1;
    let lo = min;
    let hi = max;
    if (range !== '*') {
      const [a, b] = range.split('-').map(Number);
      if (!Number.isFinite(a)) throw new Error(`Bad cron field: ${spec}`);
      lo = a;
      hi = Number.isFinite(b) ? b : stepS ? max : a;
    }
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}

export function parseCron(expr) {
  const f = String(expr || '').trim().split(/\s+/);
  if (f.length !== 5) throw new Error('A cron expression has 5 fields: minute hour day month weekday');
  return { m: field(f[0], 0, 59), h: field(f[1], 0, 23), dom: field(f[2], 1, 31), mon: field(f[3], 1, 12), dow: field(f[4].replace(/7/g, '0'), 0, 6), domAny: f[2] === '*', dowAny: f[4] === '*' };
}

function cronMatches(c, d) {
  if (!c.m.has(d.getMinutes()) || !c.h.has(d.getHours()) || !c.mon.has(d.getMonth() + 1)) return false;
  const dom = c.dom.has(d.getDate());
  const dow = c.dow.has(d.getDay());
  return c.domAny && c.dowAny ? true : c.domAny ? dow : c.dowAny ? dom : dom || dow;
}

// Is a schedule due at `now`, given when it last ran?
export function isDue(sch, lastRun, now = new Date()) {
  const last = lastRun ? new Date(lastRun) : null;
  const minuteKey = (d) => Math.floor(d.getTime() / 60000);
  if (last && minuteKey(last) === minuteKey(now)) return false;
  switch (sch?.type) {
    case 'interval': {
      const mins = Math.max(5, Number(sch.minutes) || 60);
      return !last || now - last >= mins * 60000 - 15000;
    }
    case 'daily': {
      const [hh, mm] = String(sch.time || '09:00').split(':').map(Number);
      const days = Array.isArray(sch.days) && sch.days.length ? sch.days : [0, 1, 2, 3, 4, 5, 6];
      return now.getHours() === hh && now.getMinutes() === mm && days.includes(now.getDay());
    }
    case 'cron':
      return cronMatches(parseCron(sch.expr), now);
    default:
      return false;
  }
}

// ---------- storage ----------

export function listSchedules() {
  return readJson(FILE, []);
}

function save(list) {
  writeJson(FILE, list);
  return list;
}

export function upsertSchedule(input) {
  const list = listSchedules();
  const sch = input.schedule || {};
  if (sch.type === 'cron') parseCron(sch.expr);
  if (!['interval', 'daily', 'cron'].includes(sch.type)) throw new Error('Choose how often it runs');
  if (!String(input.prompt || '').trim()) throw new Error('Write what Claude should do');
  getProject(input.projectId || QUICK_ID);
  const item = {
    id: input.id || randomUUID(),
    name: String(input.name || input.prompt).slice(0, 80),
    projectId: input.projectId || QUICK_ID,
    prompt: String(input.prompt),
    schedule: sch,
    permissionMode: ['default', 'acceptEdits', 'plan', 'bypassPermissions'].includes(input.permissionMode) ? input.permissionMode : 'acceptEdits',
    model: input.model || undefined,
    notify: input.notify !== false,
    enabled: input.enabled !== false,
    lastRun: list.find((x) => x.id === input.id)?.lastRun || null,
    lastSession: list.find((x) => x.id === input.id)?.lastSession || null,
    createdAt: list.find((x) => x.id === input.id)?.createdAt || nowIso(),
  };
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) list[i] = item;
  else list.push(item);
  save(list);
  return item;
}

export function deleteSchedule(id) {
  save(listSchedules().filter((x) => x.id !== id));
}

// ---------- running ----------

function startRun({ projectId, title, prompt, permissionMode, model, onDone }) {
  const p = getProject(projectId);
  const options = { ...p.config.defaults, permissionMode, ...(model ? { model } : {}) };
  const meta = sessions.send(projectId, null, { text: prompt, mode: 'chat', options });
  sessions.renameSession(projectId, meta.key, title);
  automationKeys.add(meta.key);
  if (onDone) sessions.onceResult(meta.key, onDone);
  return meta.key;
}

export function runSchedule(id) {
  const list = listSchedules();
  const job = list.find((x) => x.id === id);
  if (!job) throw new Error('No such automation');
  const key = startRun({
    projectId: job.projectId,
    title: `⏱ ${job.name}`,
    prompt: `[Automation "${job.name}", run at ${new Date().toLocaleString()}]\n${job.prompt}\n\nYou are running unattended: do the work, then end with a short summary of what you did or found.`,
    permissionMode: job.permissionMode,
    model: job.model,
    onDone: (text, ev) => {
      if (job.notify) notify({ title: `${job.name}: ${ev?.is_error ? 'failed' : 'done'}`, body: String(text || '').trim().slice(0, 300), projectId: job.projectId, sessionKey: key });
    },
  });
  job.lastRun = nowIso();
  job.lastSession = key;
  save(list);
  return { session: key };
}

export function heartbeatFile(p) {
  return join(p.dir, 'HEARTBEAT.md');
}

export function ensureHeartbeatFile(p) {
  const f = heartbeatFile(p);
  if (!existsSync(f)) writeFileSync(f, HEARTBEAT_TEMPLATE, 'utf8');
  return f;
}

export function runHeartbeat(projectId) {
  const p = getProject(projectId);
  ensureHeartbeatFile(p);
  const hb = p.config.heartbeat || {};
  saveConfig(projectId, { heartbeat: { ...hb, lastRun: nowIso() } });
  return startRun({
    projectId,
    title: `♥ Heartbeat ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    prompt: `[Heartbeat at ${new Date().toLocaleString()}]\nRead HEARTBEAT.md in the project root. For each item decide whether it needs attention NOW. Do what is due (small, safe steps only) and report it briefly. If nothing needs attention, reply with exactly ${OK_TOKEN} and nothing else.`,
    permissionMode: hb.permissionMode || 'acceptEdits',
    model: hb.model || 'sonnet',
    onDone: (text, ev) => {
      const t = String(text || '').trim();
      if (!ev?.is_error && t.includes(OK_TOKEN) && t.length < OK_TOKEN.length + 40) return;
      notify({ title: `${p.name}: heartbeat`, body: t.slice(0, 300) || 'The heartbeat run ended with an error.', projectId, sessionKey: null });
    },
  });
}

function inActiveHours(hb, now) {
  const [fh, fm] = String(hb.from || '08:00').split(':').map(Number);
  const [th, tm] = String(hb.to || '22:00').split(':').map(Number);
  const cur = now.getHours() * 60 + now.getMinutes();
  const a = fh * 60 + fm;
  const b = th * 60 + tm;
  return a <= b ? cur >= a && cur < b : cur >= a || cur < b;
}

function tick() {
  const now = new Date();
  const list = listSchedules();
  for (const job of list) {
    if (!job.enabled) continue;
    try {
      if (!isDue(job.schedule, job.lastRun, now)) continue;
      if (sessions.runningCount() >= 6) continue;
      runSchedule(job.id);
    } catch (e) {
      notify({ title: `Automation "${job.name}" could not run`, body: e.message, projectId: job.projectId });
    }
  }
  for (const p of listProjects()) {
    let full;
    try {
      full = getProject(p.id);
    } catch {
      continue;
    }
    const hb = full.config.heartbeat;
    if (!hb?.enabled || !inActiveHours(hb, now)) continue;
    if (!isDue({ type: 'interval', minutes: hb.minutes || 30 }, hb.lastRun, now)) continue;
    try {
      runHeartbeat(p.id);
    } catch (e) {
      notify({ title: `${p.name}: heartbeat could not run`, body: e.message, projectId: p.id });
    }
  }
}

export function start() {
  if (timer) return;
  timer = setInterval(() => {
    try {
      tick();
    } catch {
      // the scheduler must never crash the server
    }
  }, 30000);
  timer.unref?.();
}

export function stop() {
  clearInterval(timer);
  timer = null;
}
