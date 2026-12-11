// Freshness: how long ago each note was last updated, one row per branch, plus the notes worth reviewing first
// (old and well linked). Stale memory was the most common failure in the memory research: in one 2026 study,
// 16 of 25 wrong recommendations came from old information that was never retired (research/ report, Uddin 2026).
import { useMemo } from 'react';
import * as d3 from 'd3';
import { alpha, clip, usePalette, useSize, useTip } from './common.jsx';
import { NodeTip } from './Constellation.jsx';
import { ago } from './model.js';

const DAY = 864e5;
const TICKS = [
  [0, 'today'],
  [7, '1 week'],
  [30, '1 month'],
  [90, '3 months'],
  [180, '6 months'],
  [365, '1 year'],
  [730, '2 years'],
];

export default function Freshness({ data, branches, onSelect, selectedId, colorOf, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const [tip, show, hide] = useTip(wrap);
  const now = useMemo(() => Date.now(), [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const notes = useMemo(() => data.nodes.filter((n) => (n.group === 'knowledge' || n.group === 'claude') && !n.generated && n.updated && n.type !== 'index').map((n) => ({ n, age: Math.max(0, (now - new Date(n.updated).getTime()) / DAY) })), [data, now]);
  const rows = useMemo(() => {
    const by = new Map();
    for (const it of notes) {
      const b = branchOf(it.n);
      const k = b?.id || 'other';
      if (!by.has(k)) by.set(k, { id: k, title: b?.title || 'Other', items: [] });
      by.get(k).items.push(it);
    }
    const rank = new Map((branches || []).map((b, i) => [b.id, i]));
    return [...by.values()].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
  }, [notes, branches, branchOf]);

  const active = notes.filter((x) => !['outdated', 'archived'].includes(x.n.status));
  const fresh = active.filter((x) => x.age < 7).length;
  const stale = active.filter((x) => x.age >= 90).length;
  const retired = notes.length - active.length;
  const review = active
    .filter((x) => x.age >= 30)
    .sort((a, b) => b.age * (1 + (b.n.degree || 0)) - a.age * (1 + (a.n.degree || 0)))
    .slice(0, 8);

  const listW = size.width > 860 ? 300 : 0;
  const W = size.width - listW;
  const left = 150;
  const right = 28;
  const laneH = 38;
  const maxAge = Math.max(30, d3.max(notes, (x) => x.age) || 0);
  const x = d3.scaleSymlog().constant(7).domain([0, maxAge * 1.08]).range([left, Math.max(left + 120, W - right)]);
  const top = x(90) < W - right - 60 ? 40 : 16; // room for the "3+ months" label only when that region shows
  const ticks = TICKS.filter(([d]) => d <= maxAge * 1.08);
  const H = top + rows.length * laneH + 40;

  if (!notes.length) return <div ref={wrap} className="empty" style={{ margin: 22 }}>Notes appear here with their age once the memory has some.</div>;

  return (
    <div ref={wrap} className="viz-wrap fresh">
      <div className="fresh-main">
        <p className="fresh-sum">
          {notes.length} notes. {fresh} updated in the last week, {stale} not touched for three months or more, {retired} marked outdated or archived.
        </p>
        <svg width={W} height={H} role="img" aria-label="Age of notes by branch">
          {x(90) < W - right && <rect x={x(90)} y={top - 8} width={W - right - x(90)} height={rows.length * laneH + 8} fill={alpha(pal.ink3, 0.08)} />}
          {x(90) < W - right - 60 && (
            <text x={x(90) + 6} y={top - 14} fill={pal.ink3} fontSize="11">
              Not touched for 3+ months
            </text>
          )}
          {ticks.map(([d, l]) => (
            <g key={d}>
              <line x1={x(d)} x2={x(d)} y1={top - 8} y2={top + rows.length * laneH} stroke={pal.grid} />
              <text x={x(d)} y={top + rows.length * laneH + 18} fill={pal.ink3} fontSize="11.5" textAnchor="middle">
                {l}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const y = top + i * laneH + laneH / 2;
            const c = colorOf(r.items[0].n);
            return (
              <g key={r.id}>
                <line x1={left} x2={W - right} y1={y + laneH / 2} y2={y + laneH / 2} stroke={pal.grid} />
                <circle cx={16} cy={y} r={4} fill={c} />
                <text x={26} y={y} dy="0.35em" fill={pal.ink} fontSize="12.5">
                  {clip(r.title, 17)}
                </text>
                {r.items.map(({ n, age }, k) => {
                  const old = ['outdated', 'archived'].includes(n.status);
                  const rad = 3.5 + Math.min(Math.sqrt(n.degree || 0) * 1.2, 5);
                  const jitter = ((k % 5) - 2) * 4;
                  return (
                    <g key={n.id} style={{ cursor: 'pointer' }} onMouseEnter={(e) => show(e, { node: n, color: colorOf(n) })} onMouseMove={(e) => show(e, { node: n, color: colorOf(n) })} onMouseLeave={hide} onClick={() => onSelect(n)}>
                      <circle cx={x(age)} cy={y + jitter} r={rad + 5} fill="transparent" />
                      <circle cx={x(age)} cy={y + jitter} r={rad} fill={old ? pal.surface : alpha(colorOf(n), 0.85)} stroke={old ? pal.ink3 : pal.surface} strokeWidth="1.5" strokeDasharray={old ? '2 2' : undefined} />
                      {n.id === selectedId && <circle cx={x(age)} cy={y + jitter} r={rad + 4} fill="none" stroke={pal.strong} strokeWidth="1.5" />}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        <p className="viz-note">Dot size: number of links. Hollow, dashed dots are outdated or archived notes. In one 2026 study, 16 of 25 wrong answers came from old memory that was never retired, so old notes that many others link to are worth checking first.</p>
      </div>
      {listW > 0 && (
        <aside className="fresh-list" aria-label="Review first">
          <h3>Review first</h3>
          {review.length === 0 ? (
            <p className="muted small-text">Nothing to review yet: every active note was updated in the last month.</p>
          ) : (
            review.map(({ n }) => (
              <button key={n.id} className="fresh-item" onClick={() => onSelect(n)}>
                <span className="dot" style={{ background: colorOf(n) }} aria-hidden="true" />
                <span className="t">{n.title}</span>
                <span className="m">
                  {ago(n.updated)}, {n.degree || 0} links
                </span>
              </button>
            ))
          )}
        </aside>
      )}
      {tip && <NodeTip node={tip.node} x={tip.x} y={tip.y} w={tip.w} h={tip.h} color={tip.color} branch={branchOf?.(tip.node)?.title} />}
    </div>
  );
}
