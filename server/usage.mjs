// Token usage ledger: one JSON line per Claude turn in ~/.mindbase/usage.jsonl, for chats and the background
// helpers (Auto-pick, auto-capture, skill learning, explanations). Settings → Token Usage reads it.
//
// Facts about the CLI's `result` event (checked against Claude Code 2.1): `usage` covers only the last turn,
// while `modelUsage` and `total_cost_usd` are running totals for the whole process. So a chat turn is the
// difference between this result's `modelUsage` and the previous one of the same process.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './util.mjs';

export const USAGE_FILE = join(DATA_DIR, 'usage.jsonl');
const KEYS = { in: 'inputTokens', out: 'outputTokens', cacheRead: 'cacheReadInputTokens', cacheWrite: 'cacheCreationInputTokens', cost: 'costUSD' };
const ZERO = () => ({ in: 0, out: 0, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 0 });

// Per-model usage of one turn: `modelUsage` minus the snapshot taken after the previous turn of the same process.
export function turnModels(modelUsage, prev = {}) {
  const out = {};
  for (const [model, m] of Object.entries(modelUsage || {})) {
    const p = prev[model] || {};
    const d = {};
    let any = false;
    for (const [k, src] of Object.entries(KEYS)) {
      const cur = Number(m?.[src]) || 0;
      const before = Number(p[src]) || 0;
      // a smaller total means the counter restarted: the whole value belongs to this turn
      d[k] = cur >= before ? cur - before : cur;
      if (d[k] > 0) any = true;
    }
    if (any) out[model] = d;
  }
  return out;
}

// For a one-shot `claude -p --output-format json` call the result is the whole run.
export function modelsFromJson(out) {
  try {
    const j = typeof out === 'string' ? JSON.parse(out) : out;
    return turnModels(j?.modelUsage);
  } catch {
    return {};
  }
}

export function recordUsage({ projectId = null, session = null, source = 'chat', provider = 'subscription', route, models }, file = USAGE_FILE) {
  if (!models || !Object.keys(models).length) return;
  try {
    appendFileSync(file, JSON.stringify({ ts: new Date().toISOString(), projectId, session, source, provider, route, models }) + '\n', 'utf8');
  } catch {
    // statistics must never break a chat
  }
}

// Records the usage of a background helper call from its JSON output.
export function trackJson(out, { source, projectId = null, provider = 'subscription' }) {
  recordUsage({ projectId, source, provider, models: modelsFromJson(out) });
}

export function readUsage(file = USAGE_FILE) {
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const list = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      list.push(JSON.parse(line));
    } catch {
      // skip a damaged line
    }
  }
  return list;
}

const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function add(acc, m) {
  for (const k of Object.keys(KEYS)) acc[k] += Number(m[k]) || 0;
}

// Totals plus breakdowns by day (every day of the range, also empty ones), project, model, source and provider.
export function summarize(entries, { days = 30, now = new Date() } = {}) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  const byDay = new Map();
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    byDay.set(localDay(d), { day: localDay(d), ...ZERO() });
  }
  const totals = ZERO();
  const routes = [];
  const previous = new Map();
  const groups = { session: new Map(), project: new Map(), model: new Map(), source: new Map(), provider: new Map() };
  const bump = (map, id) => {
    if (!map.has(id)) map.set(id, { id, ...ZERO() });
    return map.get(id);
  };
  for (const e of entries) {
    const t = new Date(e.ts);
    if (!(t >= start) || t > now) continue;
    if (e.session) {
      const key = [e.projectId, e.session].join('/');
      const model = e.provider + '/' + (e.route?.model || Object.keys(e.models || {})[0]);
      const switched = previous.has(key) && previous.get(key) !== model;
      previous.set(key, model);
      if (e.route) {
        const fresh = Object.values(e.models || {}).reduce((sum, m) => sum + (m.in || 0) + (m.cacheWrite || 0), 0);
        routes.push({ ...e.route, session: e.session, ts: e.ts, provider: e.provider, switched, fresh });
      }
    }
    const day = byDay.get(localDay(t));
    const rows = [totals, day, bump(groups.project, e.projectId || 'none'), bump(groups.source, e.source || 'chat'), bump(groups.provider, e.provider || 'subscription')];
    if (e.session) rows.push(bump(groups.session, [e.projectId, e.session].join('/')));
    for (const r of rows) if (r) r.turns += 1;
    for (const [model, m] of Object.entries(e.models || {})) {
      for (const r of rows) if (r) add(r, m);
      const mr = bump(groups.model, model);
      add(mr, m);
      mr.turns += 1;
    }
  }
  const sorted = (map) => [...map.values()].sort((a, b) => b.cost - a.cost || b.out - a.out);
  return {
    days,
    from: localDay(start),
    totals,
    byDay: [...byDay.values()],
    routes: routes.slice(-100).reverse(),
    bySession: sorted(groups.session),
    byProject: sorted(groups.project),
    byModel: sorted(groups.model),
    bySource: sorted(groups.source),
    byProvider: sorted(groups.provider),
  };
}
