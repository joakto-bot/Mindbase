// Pure helpers for the benchmark runner (scripts/bench.mjs) and report (scripts/bench-report.mjs).
// No AI calls and no server here, so everything is unit-tested in scripts/bench.test.mjs.
// Spec: docs/superpowers/specs/2026-12-13-benchmark-suite-design.md

export const NUDGE =
  'Continue until everything in the task works and its tests pass. Do not ask me questions; make reasonable choices and note them.';
export const MAX_NUDGES = 3;
export const QUIET_MS = 15000;

const ZERO = () => ({ in: 0, out: 0, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 0 });

// Sum ~/.mindbase/usage.jsonl lines of one project (all its sessions: sub-agents, Auto-pick and routing count too).
export function sumUsage(text, projectId) {
  const total = { ...ZERO(), models: {} };
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (!r || r.projectId !== projectId || !r.models || typeof r.models !== 'object') continue;
    total.turns++;
    for (const [model, u] of Object.entries(r.models)) {
      const m = (total.models[model] ||= ZERO());
      m.turns++;
      for (const k of ['in', 'out', 'cacheRead', 'cacheWrite', 'cost']) {
        const v = Number(u?.[k]) || 0;
        m[k] += v;
        total[k] += v;
      }
    }
  }
  total.cost = Math.round(total.cost * 1e6) / 1e6;
  // every token the models processed: fresh input, cache writes, cache reads and output
  total.total = total.in + total.out + total.cacheRead + total.cacheWrite;
  return total;
}

// What a transcript tells about a run: Auto-pick picks, Auto routing, failover switches and the last answer.
export function parseTranscript(items = []) {
  const out = { skills: [], plugins: [], routes: [], failovers: 0, assistantTurns: 0, lastText: '' };
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    if (it.kind === 'note' && it.pick) {
      for (const s of it.pick.skills || []) if (!out.skills.includes(s)) out.skills.push(s);
      for (const p of it.pick.plugins || []) if (!out.plugins.includes(p)) out.plugins.push(p);
    }
    if (it.kind === 'note' && it.route) out.routes.push([it.route.provider, it.route.model].filter(Boolean).join('/') || JSON.stringify(it.route));
    if (it.kind === 'note' && it.failover) out.failovers++;
    if (it.kind === 'assistant' && !it.parent) {
      const text = (it.blocks || [])
        .filter((b) => b && b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      if (text) {
        out.assistantTurns++;
        out.lastText = text;
      }
    }
  }
  return out;
}

// True when the text ends by asking the user something (last non-empty line ends with "?").
export function endsWithQuestion(text) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.replace(/[*_`>\s]+$/g, '').trim())
    .filter(Boolean);
  return lines.length > 0 && lines[lines.length - 1].endsWith('?');
}

// Nudge when the AI stopped but its own tests fail, or it ended with a question; at most MAX_NUDGES times.
export function shouldNudge({ ownTestsPass, lastText, nudges, max = MAX_NUDGES }) {
  if (nudges >= max) return false;
  return ownTestsPass === false || endsWithQuestion(lastText);
}

// Watches the project's sessions; done() is true once every session has been idle (or ended) for quietMs.
export class IdleTracker {
  constructor(quietMs = QUIET_MS) {
    this.quietMs = quietMs;
    this.since = null;
    this.seenWork = false;
  }
  update(sessions, now = Date.now()) {
    const list = Array.isArray(sessions) ? sessions : [];
    const busy = list.some((s) => !['idle', 'ended'].includes(s.status));
    if (busy) this.seenWork = true;
    if (busy || !list.length) this.since = null;
    else if (this.since == null) this.since = now;
    return this.done(now);
  }
  done(now = Date.now()) {
    return this.since != null && now - this.since >= this.quietMs;
  }
  reset() {
    this.since = null;
    this.seenWork = false;
  }
}

// Sessions that need a human: permission prompts and usage-limit waits.
export const pending = (sessions = []) => ({
  permission: sessions.filter((s) => s.status === 'permission'),
  waiting: sessions.filter((s) => s.status === 'waiting'),
});

// node --test reporter output (TAP or spec) → { pass, fail, total }.
export function parseTestSummary(output) {
  const s = String(output || '');
  const num = (re) => {
    const m = re.exec(s);
    return m ? Number(m[1]) : 0;
  };
  const pass = num(/^(?:# |ℹ )pass (\d+)/m);
  const fail = num(/^(?:# |ℹ )fail (\d+)/m) + num(/^(?:# |ℹ )cancelled (\d+)/m);
  return { pass, fail, total: pass + fail };
}

// Test files that never call an assertion (assert.*, expect(...), t.assert, should).
export function assertionlessTests(files) {
  return files.filter(({ text }) => !/\bassert\b|\bexpect\s*\(|\.should\b|\bt\.(ok|equal|deepEqual|is|true|false|throws)\b/.test(String(text || ''))).map((f) => f.path);
}

export function median(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function range(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x));
  return v.length ? [Math.min(...v), Math.max(...v)] : null;
}

export const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

// The metrics the report shows, with the direction that counts as better.
export const METRICS = [
  { path: 'success.skipped', label: 'acceptance skipped', better: 'lower' },
  { path: 'quality.review.nits', label: 'review nits', better: 'lower' },
  { path: 'quality.review.cost', label: 'review cost USD', better: 'lower' },
  { path: 'ui.checkBySeverity.check', label: 'UI checks', better: 'lower' },
  { path: 'ui.checkBySeverity.idea', label: 'UI suggestions', better: null },
  { path: 'usage.cacheWrite', label: 'usage.cacheWrite', better: null },
  { path: 'usage.turns', label: 'usage.turns', better: null },
  { path: 'time.wallMin', label: 'time.wallMin', better: null },
  { path: 'interventions.permissions', label: 'interventions.permissions', better: null },
  { path: 'interventions.nudges', label: 'interventions.nudges', better: null },
  { path: 'interventions.waits', label: 'interventions.waits', better: null },
  { path: 'interventions.failovers', label: 'interventions.failovers', better: null },
  { path: 'picks.skillCount', label: 'picks.skillCount', better: null },
  { path: 'picks.pluginCount', label: 'picks.pluginCount', better: null },
  { path: 'picks.routeCount', label: 'picks.routeCount', better: null },
  { path: 'picks.subAgents', label: 'picks.subAgents', better: null },
  { path: 'quality.files', label: 'quality.files', better: null },
  { path: 'quality.deps', label: 'quality.deps', better: null },
  { path: 'quality.lint.warnings', label: 'quality.lint.warnings', better: null },
  { path: 'quality.ownTests.pass', label: 'quality.ownTests.pass', better: null },
  { path: 'quality.ownTests.fail', label: 'quality.ownTests.fail', better: null },
  { path: 'success.rate', label: 'acceptance pass rate', better: 'higher', guard: true },
  { path: 'success.finished', label: 'finished within budget', better: 'higher' },
  { path: 'usage.total', label: 'tokens (all)', better: 'lower', cost: true },
  { path: 'usage.in', label: 'input tokens', better: 'lower' },
  { path: 'usage.out', label: 'output tokens', better: 'lower' },
  { path: 'usage.cacheRead', label: 'cache read tokens', better: 'lower' },
  { path: 'usage.cost', label: 'cost USD', better: 'lower' },
  { path: 'time.activeMin', label: 'active minutes', better: 'lower' },
  { path: 'interventions.total', label: 'interventions', better: 'lower' },
  { path: 'quality.lint.errors', label: 'lint errors', better: 'lower', guard: true },
  { path: 'quality.types.errors', label: 'type errors', better: 'lower', guard: true },
  { path: 'quality.ownTests.count', label: 'own tests', better: 'higher' },
  { path: 'quality.ownTests.coverage', label: 'own test line coverage %', better: 'higher' },
  { path: 'quality.weakTests', label: 'test files without assertions', better: 'lower' },
  { path: 'quality.review.important', label: 'review findings (important)', better: 'lower', guard: true },
  { path: 'quality.duplication', label: 'duplicated lines %', better: 'lower' },
  { path: 'quality.audit', label: 'npm audit high+critical', better: 'lower', guard: true },
  { path: 'quality.loc', label: 'lines of code', better: null },
  { path: 'ui.check', label: 'ui_check findings (fix+)', better: 'lower', guard: true },
  { path: 'ui.audit', label: 'screenshot audit issues', better: 'lower', guard: true },
];

// One cell per metric: median and range over repetitions.
export function summarize(runs) {
  const out = { runs: runs.length };
  for (const m of METRICS) {
    const vals = runs.map((r) => {
      const v = get(r, m.path);
      return typeof v === 'boolean' ? Number(v) : v;
    });
    out[m.path] = { median: median(vals), range: range(vals), n: vals.filter((x) => typeof x === 'number').length };
  }
  return out;
}

// A configuration is better than the baseline only if no guarded metric got worse and tokens went down.
export function compare(base, cand) {
  const cells = {};
  let guardsOk = true;
  for (const m of METRICS) {
    const b = base[m.path]?.median;
    const c = cand[m.path]?.median;
    if ((m.guard || m.cost) && b != null && (base[m.path]?.n !== base.runs || cand[m.path]?.n !== cand.runs)) guardsOk = false;
    if (b == null || c == null || !m.better) {
      cells[m.path] = null;
      continue;
    }
    const diff = m.better === 'higher' ? c - b : b - c; // > 0 = better
    cells[m.path] = diff > 0 ? 'better' : diff < 0 ? 'worse' : 'same';
    if (m.guard && diff < 0) guardsOk = false;
  }
  const b = base['usage.total']?.median;
  const c = cand['usage.total']?.median;
  const tokenCut = b && c != null ? (b - c) / b : null;
  return { cells, guardsOk, tokenCut, better: guardsOk && tokenCut != null && tokenCut > 0 };
}

// The goal-1 baseline per project: best success first, then fewest tokens.
export function pickBaseline(byConfig) {
  let best = null;
  for (const [config, s] of Object.entries(byConfig)) {
    const rate = s['success.rate']?.median ?? -1;
    const tokens = s['usage.total']?.median ?? Infinity;
    if (!Number.isFinite(tokens) || tokens <= 0 || rate < 0 || s['usage.total'].n !== s.runs || s['success.rate'].n !== s.runs) continue;
    if (METRICS.some(m => m.guard && s[m.path]?.n && s[m.path].n < s.runs)) continue;
    if (!best || rate > best.rate || (rate === best.rate && tokens < best.tokens)) best = { config, rate, tokens };
  }
  return best?.config ?? null;
}

const fmt = (v) => (v == null ? '–' : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Math.round(v * 100) / 100));

// Markdown table for one project: rows = metrics, columns = configurations.
export function projectTable(byConfig, baselineConfig = null) {
  const configs = Object.keys(byConfig);
  const cmp = Object.fromEntries(configs.map((c) => [c, baselineConfig && c !== baselineConfig ? compare(byConfig[baselineConfig], byConfig[c]).cells : {}]));
  const mark = { better: ' ▲', worse: ' ▼', same: '' };
  const rows = [`| Metric | ${configs.map((c) => (c === baselineConfig ? `${c} (baseline)` : c)).join(' | ')} |`, `| --- |${configs.map(() => ' --- |').join('')}`];
  for (const m of METRICS) {
    const cells = configs.map((c) => {
      const s = byConfig[c][m.path];
      if (!s || s.median == null) return '–';
      const r = s.range && s.range[0] !== s.range[1] ? ` (${fmt(s.range[0])}–${fmt(s.range[1])})` : '';
      return `${fmt(s.median)}${r}${mark[cmp[c][m.path]] || ''}`;
    });
    rows.push(`| ${m.label} | ${cells.join(' | ')} |`);
  }
  return rows.join('\n');
}
