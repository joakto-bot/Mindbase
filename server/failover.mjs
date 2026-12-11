// Account failover: per-account limit state, recognising "limit reached" errors, choosing the next account from
// the fallback order, and computing how long to wait when every account is exhausted.
// The pure functions take `now` and the state as arguments so they can be tested; the module keeps one live state
// object (persisted in providers-meta.json under "limits") for the server.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DATA_DIR, readJson, writeJson } from './util.mjs';

const META = join(DATA_DIR, 'providers-meta.json');
const MIN = 60e3;

// ---------- recognising limit errors ----------

// One table for every app. Messages collected from the apps' own output; extend when a new wording shows up.
export const LIMIT_PATTERNS = {
  claude: [/usage limit reached/i, /\blimit reached\b.*\breset/i, /you(?:'|’)ve hit your (?:usage |session |weekly )?limit/i, /\b(?:5-hour|five-hour|weekly|opus) limit\b/i, /out of (?:extra )?usage/i, /rate_limit_error/i, /\b429\b.*rate limit/i],
  codex: [/usage limit/i, /you(?:'|’)ve hit your usage limit/i, /rate limit reached/i, /\b429\b/],
  gemini: [/RESOURCE_EXHAUSTED/, /quota (?:exceeded|exhausted|reached)/i, /exceeded your current quota/i, /\b429\b/, /rate limit/i],
  copilot: [/rate limit/i, /quota (?:exceeded|exhausted|reached)/i, /exceeded your (?:monthly |premium )?(?:quota|requests|allowance)/i, /\b429\b/],
  qwen: [/quota (?:exceeded|exhausted|reached)/i, /rate limit/i, /free (?:tier|quota).*(?:exceeded|reached)/i, /\b429\b/],
};

// kind: provider kind ('subscription' and the API providers run through Claude Code and use the claude table).
export function isLimitError(kind, text) {
  const t = String(text || '');
  if (!t) return false;
  const table = LIMIT_PATTERNS[kind] || LIMIT_PATTERNS.claude;
  return table.some((re) => re.test(t));
}

// Reset time named in an error message, as epoch ms, or null.
// Handles "…limit reached|1760000000", "resets 3pm", "resets at 15:40", "try again in 2 hours", "in 45 minutes".
export function parseReset(text, now = Date.now()) {
  const t = String(text || '');
  let m = t.match(/\|(\d{10})(?!\d)/);
  if (m) return Number(m[1]) * 1000;
  m = t.match(/(?:try again|retry|resets?|available again)\s+in\s+(?:about\s+)?(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/i);
  if (m) {
    const n = Number(m[1]);
    const u = m[2][0].toLowerCase();
    const ms = u === 's' ? 1e3 : u === 'm' ? MIN : u === 'h' ? 60 * MIN : 24 * 60 * MIN;
    return now + n * ms;
  }
  m = t.match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (m && (m[2] || m[3])) {
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    const ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h > 23 || min > 59) return null;
    const d = new Date(now);
    d.setHours(h, min, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  return null;
}

// ---------- per-account state ----------

// state: { [providerId]: { windows: { [type]: rate_limit_info }, exhausted, until (ms|null), retries, reason, at } }

const fraction = (u) => (typeof u === 'number' && Number.isFinite(u) ? (u > 1 ? u / 100 : u) : null);
const resetMs = (info) => (info?.resetsAt ? (info.resetsAt > 1e12 ? info.resetsAt : info.resetsAt * 1000) : null);

// A rate_limit_event from the Claude CLI. Returns the updated entry.
export function applyRateLimit(state, providerId, info, now = Date.now()) {
  if (!info) return state[providerId];
  const e = { windows: {}, exhausted: false, until: null, retries: 0, ...(state[providerId] || {}) };
  const type = info.rateLimitType || 'default';
  e.windows = { ...e.windows, [type]: { ...info } };
  e.at = now;
  if (info.status === 'rejected') {
    e.exhausted = true;
    e.exhaustedBy = type;
    e.until = Math.max(e.until || 0, resetMs(info) || 0) || now + retryDelay(e.retries || 0);
    e.reason = `${String(type).replace(/_/g, ' ')} limit reached`;
  } else if (e.exhausted && e.exhaustedBy === type) {
    e.exhausted = false;
    e.until = null;
    e.exhaustedBy = null;
  }
  state[providerId] = e;
  return e;
}

// A hard "limit reached" error. `until` is the reset time when known; otherwise the account is retried later
// with growing gaps (30, 60, then 120 minutes), never in a tight loop.
export function markExhausted(state, providerId, { until = null, reason = 'usage limit reached' } = {}, now = Date.now()) {
  const e = { windows: {}, retries: 0, ...(state[providerId] || {}) };
  e.exhausted = true;
  e.reason = reason;
  e.at = now;
  if (until && until > now) {
    e.until = until;
    e.unknownReset = false;
  } else {
    e.until = now + retryDelay(e.retries || 0);
    e.unknownReset = true;
    e.retries = (e.retries || 0) + 1;
  }
  state[providerId] = e;
  return e;
}

export const retryDelay = (retries) => (retries <= 0 ? 30 : retries === 1 ? 60 : 120) * MIN;

// Highest utilization (0..1) among the account's windows that have not reset yet, or null.
export function utilization(state, providerId, now = Date.now()) {
  const e = state[providerId];
  if (!e) return null;
  let max = null;
  for (const w of Object.values(e.windows || {})) {
    const r = resetMs(w);
    if (r && r <= now) continue;
    const f = fraction(w.utilization);
    if (f != null && (max == null || f > max)) max = f;
  }
  return max;
}

// { ok, why: 'exhausted' | 'near' | null, until }
export function usable(state, providerId, now = Date.now(), switchAt = 0.95) {
  const e = state[providerId];
  if (!e) return { ok: true, why: null, until: null };
  if (e.exhausted) {
    if (e.until && e.until <= now) {
      e.exhausted = false;
      e.until = null;
      if (!e.unknownReset) e.retries = 0;
    } else return { ok: false, why: 'exhausted', until: e.until || null };
  }
  const u = utilization(state, providerId, now);
  if (u != null && switchAt > 0 && u >= switchAt) {
    const resets = Object.values(e.windows || {}).filter((w) => (fraction(w.utilization) ?? 0) >= switchAt).map(resetMs).filter(Boolean);
    return { ok: false, why: 'near', until: resets.length ? Math.max(...resets) : null, utilization: u };
  }
  return { ok: true, why: null, until: null };
}

// After a successful turn the account works again: forget the unknown-reset backoff.
export function markWorking(state, providerId) {
  const e = state[providerId];
  if (e && !e.exhausted) e.retries = 0;
}

const same = (a, b) => (a.provider || 'subscription') === (b.provider || 'subscription') && (a.model || '') === (b.model || '');

// Candidates in order: the chat's own model first, then the fallback order. Duplicates and unknown providers drop out.
export function candidates(home, queue = [], exists = () => true) {
  const out = [];
  for (const c of [home, ...(queue || [])]) {
    if (!c || !exists(c.provider || 'subscription')) continue;
    const e = { provider: c.provider || 'subscription', model: c.model || '' };
    if (!out.some((x) => same(x, e))) out.push(e);
  }
  return out;
}

// First usable candidate whose account was not already tried for this turn, or null.
export function pickEntry({ home, queue, tried = new Set(), state, now = Date.now(), switchAt = 0.95, exists }) {
  for (const c of candidates(home, queue, exists)) {
    if (tried.has(c.provider)) continue;
    if (usable(state, c.provider, now, switchAt).ok) return c;
  }
  return null;
}

// When everything is exhausted: the earliest time any candidate account comes back, plus one minute.
// Accounts with no known time count with their retry time (markExhausted always sets one).
export function wakeTime({ home, queue, state, now = Date.now(), exists, retries = 0 }) {
  let best = null;
  for (const c of candidates(home, queue, exists)) {
    const e = state[c.provider];
    let t = null;
    if (e?.exhausted && e.until) t = e.until;
    else if (e) {
      const rs = Object.values(e.windows || {}).map(resetMs).filter((x) => x && x > now);
      if (rs.length) t = Math.max(...rs);
    }
    if (t && (best == null || t < best)) best = t;
  }
  if (best == null || best <= now) return now + retryDelay(retries);
  return best + MIN;
}

// ---------- moving a Claude Code conversation between accounts ----------

export const CLAUDE_HOME = join(homedir(), '.claude');
export const claudeSlug = (cwd) => String(cwd).replace(/[^a-zA-Z0-9]/g, '-');

// The CLI keeps a conversation in <config dir>/projects/<cwd slug>/<session id>.jsonl.
export function findClaudeSession(configDir, cwd, id) {
  const base = join(configDir || CLAUDE_HOME, 'projects');
  const direct = join(base, claudeSlug(cwd), `${id}.jsonl`);
  if (existsSync(direct)) return direct;
  try {
    for (const d of readdirSync(base)) {
      const f = join(base, d, `${id}.jsonl`);
      if (existsSync(f)) return f;
    }
  } catch {
    // no projects folder yet
  }
  return null;
}

// Copies the conversation file so the other account can --resume it. Returns true when the target has it.
export function copyClaudeSession(fromDir, toDir, cwd, id) {
  const from = findClaudeSession(fromDir, cwd, id);
  if (!from) return false;
  const to = join(toDir || CLAUDE_HOME, 'projects', claudeSlug(cwd), `${id}.jsonl`);
  if (from === to) return true;
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  return true;
}

// ---------- the live state ----------

export const limitState = (() => {
  const m = readJson(META, {});
  return m.limits && typeof m.limits === 'object' ? m.limits : {};
})();

export function saveLimitState() {
  try {
    writeJson(META, { ...readJson(META, {}), limits: limitState });
  } catch {
    // the state is also kept in memory
  }
}
