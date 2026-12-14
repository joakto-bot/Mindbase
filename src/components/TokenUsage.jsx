// Settings → Token Usage: how many tokens chats and Mindbase's background helpers used, per day, project,
// model and purpose, plus the plan limits the CLI reports. Data: GET /api/usage/stats (server/usage.mjs).
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { LIMIT_NAMES } from '../workbench/StatusBar.jsx';
import { useProviders } from './Models.jsx';

const RANGES = [7, 30, 90];
const SOURCES = {
  chat: 'Chats',
  loop: 'Loop mode',
  autopick: 'Auto-pick (choosing skills)',
  capture: 'Memory auto-capture',
  'skill-learning': 'Skill learning',
  explain: 'Plugin explanations',
};
const PROVIDERS = { subscription: 'Claude subscription', codex: 'ChatGPT (Codex)', gemini: 'Google Gemini', copilot: 'GitHub Copilot', qwen: 'Qwen Code', anthropic: 'Anthropic API key', openrouter: 'OpenRouter', ollama: 'Ollama', custom: 'Custom endpoint' };

const total = (r) => r.in + r.cacheRead + r.cacheWrite + r.out;
const fmtNum = (n) => {
  if (!n) return '0';
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
  return String(Math.round(n));
};
const fmtUsd = (n) => `$${(n || 0).toFixed(n >= 100 ? 0 : 2)}`;
const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

export default function TokenUsage() {
  const { state, toast } = useStore();
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('tokens');
  const [data, setData] = useState(null);

  useEffect(() => {
    let live = true;
    api
      .get(`/api/usage/stats?days=${days}`)
      .then((d) => live && setData(d))
      .catch((e) => toast(e.message, 'error'));
    return () => {
      live = false;
    };
  }, [days]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: provs } = useProviders();
  // limits per account (a second Claude account has its own); older data only has one set
  const perAccount = Object.entries(state.accountLimits || data?.accountLimits || {}).filter(([, e]) => e && (Object.keys(e.windows || {}).length || e.exhausted));
  const accountName = (id) => provs?.providers.find((p) => p.id === id)?.name || id;
  const limits = perAccount.length
    ? perAccount.flatMap(([id, e]) => [
        ...Object.entries(e.windows || {}).map(([k, v]) => [`${id}:${k}`, v, `${accountName(id)} · ${LIMIT_NAMES[k] || k}`]),
        ...(e.exhausted && e.until > Date.now() && !Object.values(e.windows || {}).some((w) => w.status === 'rejected') ? [[`${id}:x`, { status: 'out_of_limit', resetsAt: e.until / 1000 }, `${accountName(id)} · ${e.reason || 'limit'}`]] : []),
      ])
    : Object.entries(state.limits || data?.limits || {}).filter(([k, v]) => k !== 'at' && v);
  const onlySubscription = !data || data.byProvider.every((p) => p.id === 'subscription');
  const t = data?.totals;
  const input = t ? t.in + t.cacheRead + t.cacheWrite : 0;

  return (
    <div className="usage">
      <h2>Token Usage</h2>
      <div className="usage-bar">
        <div className="seg" role="group" aria-label="Time range">
          {RANGES.map((d) => (
            <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>
              {d} days
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Measure">
          <button aria-pressed={metric === 'tokens'} onClick={() => setMetric('tokens')}>
            Tokens
          </button>
          <button aria-pressed={metric === 'cost'} onClick={() => setMetric('cost')}>
            API-price value
          </button>
        </div>
      </div>

      <div className="usage-note">
        <b>What do the dollars mean?</b>{' '}
        {onlySubscription ? (
          <>
            On the Claude subscription you are <b>not charged per token</b>. Your monthly plan price is all you pay. The dollar figures show what the
            same work would cost at Anthropic API list prices. Use them to compare chats and features, not as a bill. What actually limits you on a
            subscription are the usage windows below (the 5-hour and weekly limits).
          </>
        ) : (
          <>
            Turns that ran on an Anthropic API key or a paid provider are billed by that provider at about these prices. Turns on the Claude
            subscription are not charged per token: for them the dollars are only a usage gauge at API list prices.
          </>
        )}
      </div>

      {limits.length > 0 && (
        <div className="usage-limits">
          {limits.map(([k, v, title]) => {
            const bad = v.status && v.status !== 'allowed';
            return (
              <div key={k} className={`usage-limit ${bad ? 'bad' : ''}`}>
                <span className="lbl">{title || LIMIT_NAMES[k] || k}</span>
                <span className="val">
                  {bad ? '⚠ ' : '✓ '}
                  {String(v.status || 'unknown').replace(/_/g, ' ')}
                  {typeof v.utilization === 'number' ? ` · ${Math.round(v.utilization * (v.utilization <= 1 ? 100 : 1))}% used` : ''}
                </span>
                {v.resetsAt ? <span className="sub">resets {new Date(v.resetsAt * 1000).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span> : null}
              </div>
            );
          })}
        </div>
      )}

      {!data ? (
        <p className="muted">Loading…</p>
      ) : !t.turns ? (
        <p className="muted">
          No usage recorded in the last {days} days yet. Mindbase records every turn from now on, including its background helpers. Chats from before
          this version are not included.
        </p>
      ) : (
        <>
          <div className="usage-tiles">
            <Tile label="Tokens processed" value={fmtNum(total(t))} sub={`${t.turns} turns`} />
            <Tile label="Input" value={fmtNum(input)} sub={`${input ? Math.round((t.cacheRead / input) * 100) : 0}% read from cache`} />
            <Tile label="Output" value={fmtNum(t.out)} sub="written by Claude" />
            <Tile label="API-price value" value={fmtUsd(t.cost)} sub={onlySubscription ? 'not billed on a subscription' : 'see the note above'} />
          </div>

          <h3>
            Per day: {metric === 'tokens' ? 'tokens processed' : 'API-price value'}, last {days} days
          </h3>
          <DailyBars rows={data.byDay} metric={metric} />

          <Breakdown title="By project" rows={data.byProject} name={(r) => r.name} />
          {!!data.bySession?.length && <Breakdown title="By chat ? cache hit rate" rows={data.bySession} name={(r) => `${r.id} ? ${Math.round(100 * r.cacheRead / (r.in + r.cacheRead + r.cacheWrite || 1))}%`} />}
          {!!data.routes?.length && <details><summary>Recent Auto routes</summary>
            {data.routes.map((r, i) => <p key={i}>{new Date(r.ts).toLocaleString()} ? {r.session} ? {r.provider}/{r.model} ? {r.outcome} ? {r.reason}{r.switched && ` ? model changed, ${fmtNum(r.fresh)} uncached input tokens`}</p>)}
          </details>}
          <Breakdown title="By purpose" rows={data.bySource} name={(r) => SOURCES[r.id] || r.id} />
          <Breakdown title="By model" rows={data.byModel} name={(r) => r.id} />
          {data.byProvider.length > 1 && <Breakdown title="By provider" rows={data.byProvider} name={(r) => PROVIDERS[r.id] || r.id} />}
          <p className="muted usage-foot">
            Cache reads are re-used context: they count toward tokens but cost about a tenth of fresh input. A high cache share means cheaper chats.
            Recorded since this version of Mindbase; earlier chats are not included.
          </p>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub }) {
  return (
    <div className="usage-tile">
      <div className="lbl">{label}</div>
      <div className="val">{value}</div>
      <div className="sub">{sub}</div>
    </div>
  );
}

// One series, one colour (the theme accent): bars per day with a hover tooltip.
function DailyBars({ rows, metric }) {
  const [hover, setHover] = useState(null);
  const [box, setBox] = useState(null);
  const [W, setW] = useState(760);
  // draw at the real width so text keeps its size in a narrow editor
  useEffect(() => {
    if (!box) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(160, Math.floor(e.contentRect.width))));
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  const val = (r) => (metric === 'tokens' ? total(r) : r.cost);
  const fmt = metric === 'tokens' ? fmtNum : fmtUsd;
  const max = Math.max(...rows.map(val), 0);
  const ticks = useMemo(() => niceTicks(max), [max]);
  const top = ticks.at(-1) || 1;
  const H = 180;
  const padL = 48;
  const padB = 22;
  const plotW = W - padL - 8;
  const plotH = H - padB - 8;
  const step = plotW / rows.length;
  const bw = Math.max(2, Math.min(18, step - 2));
  const y = (v) => 8 + plotH - (v / top) * plotH;
  const labelEvery = Math.ceil(rows.length / Math.max(2, Math.floor(plotW / 70)));
  const tipX = hover ? padL + hover.i * step + step / 2 : 0;
  return (
    <div className="usage-chart" ref={setBox} onMouseLeave={() => setHover(null)}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily ${metric === 'tokens' ? 'tokens' : 'API-price value'}`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - 8} y1={y(v)} y2={y(v)} className="grid" />
            <text x={padL - 6} y={y(v) + 4} textAnchor="end" className="tick">
              {fmt(v)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const v = val(r);
          const x = padL + i * step + (step - bw) / 2;
          const h = Math.max(v > 0 ? 2 : 0, y(0) - y(v));
          return (
            <g key={r.day}>
              {/* the hit target is the whole column, wider and taller than the bar */}
              <rect x={padL + i * step} y={8} width={step} height={plotH} fill="transparent" onMouseEnter={() => setHover({ i, r })} />
              {h > 0 && <path d={barPath(x, y(0) - h, bw, h, Math.min(4, bw / 2))} className={`bar ${hover?.i === i ? 'on' : ''}`} pointerEvents="none" />}
              {((i % labelEvery === 0 && rows.length - 1 - i >= labelEvery / 2) || i === rows.length - 1) && (
                <text x={i === rows.length - 1 ? padL + plotW : padL + i * step + step / 2} y={H - 6} textAnchor={i === rows.length - 1 ? 'end' : 'middle'} className="tick">
                  {fmtDay(r.day)}
                </text>
              )}
            </g>
          );
        })}
        <line x1={padL} x2={W - 8} y1={y(0)} y2={y(0)} className="axis" />
      </svg>
      {hover && (
        // keep the tooltip inside the chart: it opens towards the side with more room
        <div className="usage-tip" style={tipX > W / 2 ? { right: W - tipX + 8 } : { left: tipX + 8 }}>
          <b>{fmtDay(hover.r.day)}</b>
          <span>{fmtNum(total(hover.r))} tokens · {hover.r.turns} turns</span>
          <span>
            input {fmtNum(hover.r.in + hover.r.cacheWrite)} · cache {fmtNum(hover.r.cacheRead)} · output {fmtNum(hover.r.out)}
          </span>
          <span>{fmtUsd(hover.r.cost)} at API prices</span>
        </div>
      )}
    </div>
  );
}

// A bar with rounded top corners, square at the baseline.
function barPath(x, y, w, h, r) {
  const rr = Math.min(r, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function niceTicks(max) {
  if (!max) return [0];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = [];
  for (let v = 0; v <= max + step * 0.999; v += step) out.push(Number(v.toPrecision(6)));
  return out;
}

function Breakdown({ title, rows, name }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map(total), 1);
  return (
    <>
      <h3>{title}</h3>
      <div className="usage-scroll">
      <table className="usage-table">
        <thead>
          <tr>
            <th>Name</th>
            <th className="num">Turns</th>
            <th className="num">Input</th>
            <th className="num">Cache read</th>
            <th className="num">Output</th>
            <th className="num">Tokens</th>
            <th className="num">API-price value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <span className="usage-share" style={{ '--w': `${(total(r) / max) * 100}%` }} />
                {name(r)}
              </td>
              <td className="num">{r.turns}</td>
              <td className="num">{fmtNum(r.in + r.cacheWrite)}</td>
              <td className="num">{fmtNum(r.cacheRead)}</td>
              <td className="num">{fmtNum(r.out)}</td>
              <td className="num">{fmtNum(total(r))}</td>
              <td className="num">{fmtUsd(r.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}
