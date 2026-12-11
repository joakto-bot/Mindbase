// Timeline (one lane per branch), goal map (radial tree of PROJECT.md), mosaic (treemap) and the notes table.
// Colour = memory space everywhere (viz/model.js); plan status uses the reserved status colours with icons.
import { useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { alpha, clip, RadialLabel, radialLayout, textWidth, usePalette, useFit, useSize, useTip, useZoom, ZoomTools } from './common.jsx';
import { NodeTip } from './Constellation.jsx';
import { ago, STATUS_LABEL, stripLinks } from './model.js';

export function Timeline({ data, sessions, branches, onSelect, colorOf, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const [tip, show, hide] = useTip(wrap);

  const { marks, lanes } = useMemo(() => {
    const out = [];
    for (const n of data.nodes) {
      if (n.group === 'missing' || n.group === 'plan' || !n.updated) continue;
      const b = branchOf(n);
      out.push({ lane: b?.id || 'other', t: new Date(n.updated), t0: n.created ? new Date(n.created) : null, node: n });
    }
    for (const j of data.journal || []) out.push({ lane: 'log', t: new Date(`${j.date}T12:00:00`), journal: j });
    for (const s of sessions || []) if (s.createdAt) out.push({ lane: 'chats', t: new Date(s.createdAt), t2: new Date(s.updatedAt || s.createdAt), session: s });
    const used = new Set(out.map((m) => m.lane));
    const ls = [{ id: 'log', label: 'Plan log', color: pal.memPlan }, ...(branches || []).filter((b) => used.has(b.id)).map((b) => ({ id: b.id, label: b.title, color: b.color })), ...(used.has('other') ? [{ id: 'other', label: 'Other', color: pal.memOther }] : []), { id: 'chats', label: 'Chats', color: pal.ink3 }];
    return { marks: out.filter((m) => !Number.isNaN(m.t.getTime())), lanes: ls };
  }, [data, sessions, branches, branchOf, pal]);

  const left = 168;
  const right = 24;
  const bottom = 46; // room for the caption under the last lane
  const laneH = Math.max(26, Math.min(72, (size.height - 34 - bottom) / lanes.length));
  const ext = d3.extent(marks.flatMap((m) => [m.t, m.t2 || m.t, ...(m.t0 && !Number.isNaN(m.t0.getTime()) ? [m.t0] : [])]));
  if (!marks.length) return <div ref={wrap} className="empty" style={{ margin: 22 }}>Notes, log entries and chats will appear on the timeline.</div>;
  const span = Math.max((ext[1] - ext[0]) * 0.04, 3600e3);
  const x = d3.scaleTime().domain([new Date(+ext[0] - span), new Date(+ext[1] + span)]).range([left, Math.max(left + 100, size.width - right)]);
  const laneY = (id) => 34 + lanes.findIndex((l) => l.id === id) * laneH + laneH / 2;
  const ticks = x.ticks(Math.max(2, Math.floor(size.width / 150)));
  const fmt = x.tickFormat();

  // Spread dots that share a moment vertically inside their lane.
  const offsets = new Map();
  const jitter = (m) => {
    const k = `${m.lane}:${Math.round(x(m.t) / 9)}`;
    const i = offsets.get(k) || 0;
    offsets.set(k, i + 1);
    return ((i % 5) - 2) * Math.min(8, laneH / 7);
  };

  return (
    <div ref={wrap} className="viz-wrap" style={{ overflow: 'auto', scrollbarGutter: 'stable' }}>
      {/* display:block drops the inline baseline gap; with a stable gutter the scrollbar can't toggle and resize in a loop (the shaking). */}
      <svg width={size.width} height={Math.floor(34 + laneH * lanes.length + bottom)} role="img" aria-label="Project memory timeline" style={{ display: 'block' }}>
        {lanes.map((l) => (
          <g key={l.id}>
            <line x1={left} x2={size.width - right} y1={laneY(l.id) + laneH / 2} y2={laneY(l.id) + laneH / 2} stroke={pal.grid} />
            <circle cx={18} cy={laneY(l.id)} r={4} fill={l.color} />
            <text x={28} y={laneY(l.id)} dy="0.35em" fill={pal.ink} fontSize="12.5">
              {clip(l.label, 20)}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <g key={+t}>
            <line x1={x(t)} x2={x(t)} y1={26} y2={34 + laneH * lanes.length} stroke={pal.grid} />
            <text x={x(t)} y={18} fill={pal.ink3} fontSize="11.5" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {fmt(t)}
            </text>
          </g>
        ))}
        {marks.map((m, i) => {
          const y = laneY(m.lane) + jitter(m);
          const enter = (e) => show(e, { m });
          if (m.session) {
            const x1 = x(m.t);
            const w = Math.max(8, x(m.t2) - x1);
            return <rect key={i} x={x1} y={y - 3.5} width={w} height={7} rx={3.5} fill={alpha(pal.ink3, 0.7)} stroke={pal.surface} strokeWidth="1.5" onMouseEnter={enter} onMouseMove={enter} onMouseLeave={hide} />;
          }
          if (m.journal) {
            const cx = x(m.t);
            return <path key={i} d={`M${cx} ${y - 6} L${cx + 6} ${y} L${cx} ${y + 6} L${cx - 6} ${y} Z`} fill={pal.memPlan} stroke={pal.surface} strokeWidth="1.5" onMouseEnter={enter} onMouseMove={enter} onMouseLeave={hide} />;
          }
          const c = colorOf(m.node);
          const x0 = m.t0 && !Number.isNaN(m.t0.getTime()) ? x(m.t0) : null;
          return (
            <g key={i} onMouseEnter={enter} onMouseMove={enter} onMouseLeave={hide} onClick={() => onSelect(m.node)} style={{ cursor: 'pointer' }}>
              {x0 !== null && x(m.t) - x0 > 4 && <line x1={x0} x2={x(m.t)} y1={y} y2={y} stroke={alpha(c, 0.4)} strokeWidth="2" strokeLinecap="round" />}
              <circle cx={x(m.t)} cy={y} r={12} fill="transparent" />
              <circle cx={x(m.t)} cy={y} r={4.5} fill={c} stroke={pal.surface} strokeWidth="1.5" />
            </g>
          );
        })}
      </svg>
      {tip &&
        (tip.m.node ? (
          <NodeTip node={tip.m.node} x={tip.x} y={tip.y} w={tip.w} h={tip.h} color={colorOf(tip.m.node)} branch={branchOf(tip.m.node)?.title} />
        ) : (
          <div className="viz-tip" style={{ left: Math.min(tip.x + 14, tip.w - 330), top: tip.y + 14 }}>
            <b>{tip.m.journal ? tip.m.journal.date : tip.m.session.title}</b>
            <div className="x">{tip.m.journal ? tip.m.journal.text : `${tip.m.t.toLocaleString()}, ${tip.m.session.usage?.turns || 0} turns`}</div>
          </div>
        ))}
      <div className="viz-caption">A line runs from when a note was created to its last update.</div>
    </div>
  );
}

const STATUS = {
  todo: { key: 'todo' },
  doing: { key: 'warn' },
  done: { key: 'good' },
  blocked: { key: 'bad' },
};

const GOAL_CHARS = 21;

// Goals of PROJECT.md on a radial tree: goals (numbered as in the roadmap) on the first ring, their subtasks outside.
// Status is the node: hollow to do, amber in progress, green done, red blocked.
export function GoalMap({ plan, title }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const svg = useRef(null);
  const g = useRef(null);
  const zoom = useZoom(svg, g, { min: 0.2 });
  const [tip, setTip] = useState(null);
  const laid = useMemo(() => {
    const children = plan.goals.map((goal, i) => ({ name: goal.text, label: `${i + 1}. ${clip(stripLinks(goal.text), GOAL_CHARS - 3)}`, status: goal.status, kind: 'goal', children: goal.tasks.map((t) => ({ name: t.text, status: t.status, kind: 'subtask' })) }));
    if (plan.tasks.length) children.push({ name: 'Tasks without a goal', label: 'Other tasks', kind: 'group', children: plan.tasks.map((t) => ({ name: t.text, status: t.status, kind: 'task' })) });
    const root = d3.hierarchy({ name: title, kind: 'project', children });
    const band = Math.max(60, d3.max(root.children || [], (c) => textWidth(c.data.label, 12.5, true)) || 0);
    return radialLayout(root, { band, sep: 1.4 });
  }, [plan, title]);
  useFit(zoom, [laid, size.width, size.height]);
  if (!plan.goals.length && !plan.tasks.length) return <div ref={wrap} className="empty" style={{ margin: 22 }}>Add goals and tasks in the plan and they will appear here.</div>;
  const link = d3.linkRadial().angle((d) => d.x).radius((d) => d.y);
  const many = laid.root.leaves().length > 30;
  return (
    <div ref={wrap} className="viz-wrap">
      <svg ref={svg} width={size.width} height={size.height} role="img" aria-label="Map of goals and tasks">
        <g ref={g}>
          {laid.rings.map((r) => (
            <circle key={r} r={r} fill="none" stroke={pal.grid} strokeWidth="1" />
          ))}
          {laid.root.links().map((l, i) => (
            <path key={i} d={link(l)} fill="none" stroke={alpha(pal.memPlan, l.target.depth === 1 ? 0.55 : 0.35)} strokeWidth={l.target.depth === 1 ? 1.8 : 1.1} />
          ))}
          {laid.root.descendants().map((d, i) => {
            if (d.depth === 0) return null;
            const st = STATUS[d.data.status];
            const color = st && st.key !== 'todo' ? pal[st.key] : null;
            const goal = d.depth === 1;
            const r = goal ? 6.5 : 4.5;
            return (
              <g key={i} transform={`rotate(${(d.x * 180) / Math.PI - 90}) translate(${d.y},0)`} onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, d })} onMouseLeave={() => setTip(null)}>
                <circle r={r + 5} fill="transparent" />
                <circle r={r} fill={color || pal.bg} stroke={color || (goal ? pal.ink2 : pal.ink3)} strokeWidth="1.5" />
                <RadialLabel d={d} r={r} className={goal ? 'halo' : undefined} fill={goal ? pal.strong : d.data.status === 'done' ? pal.ink3 : pal.ink2} fontSize={goal ? 12.5 : 11.5} fontWeight={goal ? 600 : 400}>
                  {goal ? d.data.label : clip(stripLinks(d.data.name), many ? 22 : 30)}
                </RadialLabel>
              </g>
            );
          })}
          <circle r="30" fill={pal.bg} stroke={alpha(pal.memPlan, 0.7)} strokeWidth="1.2" />
          <text textAnchor="middle" dy="0.35em" fill={pal.strong} fontSize="12.5" fontWeight="600">
            {clip(title || 'Plan', 12)}
          </text>
        </g>
      </svg>
      <ZoomTools onReset={() => zoom.fit()} />
      <div className="legend-float">
        <div className="shape-row">
          {Object.entries(STATUS).map(([k, s]) => (
            <span key={k} className="row" style={{ gap: 6 }}>
              <span className="sw" style={{ width: 9, height: 9, borderRadius: '50%', background: k === 'todo' ? 'transparent' : pal[s.key], border: k === 'todo' ? `1.5px solid ${pal.ink3}` : 'none' }} aria-hidden="true" />
              {STATUS_LABEL[k]}
            </span>
          ))}
        </div>
      </div>
      {tip && (
        <div className="viz-tip" style={{ position: 'fixed', left: tip.x + 14, top: tip.y + 14 }}>
          <b>{stripLinks(tip.d.data.name)}</b>
          <div className="m">
            {tip.d.data.kind === 'subtask' ? 'subtask' : tip.d.data.kind}
            {STATUS_LABEL[tip.d.data.status] ? `, ${STATUS_LABEL[tip.d.data.status].toLowerCase()}` : ''}
            {tip.d.children ? `, ${tip.d.children.filter((c) => c.data.status === 'done').length} of ${tip.d.children.length} done` : ''}
          </div>
        </div>
      )}
    </div>
  );
}

export function Mosaic({ data, onSelect, colorOf, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const [tip, show, hide] = useTip(wrap);
  const nodes = data.nodes.filter((n) => n.group !== 'missing' && n.id !== 'PROJECT' && n.type !== 'goal');
  if (!nodes.length) return <div ref={wrap} className="empty" style={{ margin: 22 }}>The mosaic shows notes by branch and type once the memory has some.</div>;
  const byGroup = d3.group(nodes, (n) => branchOf(n)?.title || 'Other', (n) => n.type);
  const root = d3
    .hierarchy({ children: [...byGroup].map(([g, types]) => ({ name: g, children: [...types].map(([t, list]) => ({ name: t, children: list.map((n) => ({ node: n })) })) })) })
    .sum((d) => (d.node ? Math.max(d.node.words, 25) : 0))
    .sort((a, b) => b.value - a.value);
  d3.treemap().size([size.width - 32, size.height - 48]).paddingOuter(4).paddingTop((d) => (d.depth === 2 ? 18 : d.depth === 1 ? 22 : 0)).paddingInner(2).round(true)(root);
  return (
    <div ref={wrap} className="viz-wrap">
      <svg width={size.width} height={size.height} role="img" aria-label="Notes by branch and type">
        <g transform="translate(16,12)">
          {root.descendants().map((d, i) => {
            const w = d.x1 - d.x0;
            const h = d.y1 - d.y0;
            if (d.depth === 1) {
              const first = d.leaves()[0]?.data.node;
              return (
                <g key={i}>
                  <rect x={d.x0} y={d.y0} width={w} height={h} rx={6} fill={alpha(first ? colorOf(first) : pal.memOther, 0.06)} />
                  <circle cx={d.x0 + 10} cy={d.y0 + 11} r={4} fill={first ? colorOf(first) : pal.memOther} />
                  <text x={d.x0 + 19} y={d.y0 + 15} fill={pal.strong} fontSize="12.5" fontWeight="600">
                    {clip(d.data.name, Math.max(4, Math.floor((w - 24) / 7)))}
                  </text>
                </g>
              );
            }
            if (d.depth === 2)
              return w > 50 ? (
                <text key={i} x={d.x0 + 4} y={d.y0 + 13} fill={pal.ink2} fontSize="11.5">
                  {d.data.name} ({d.children.length})
                </text>
              ) : null;
            if (d.depth !== 3) return null;
            const n = d.data.node;
            const c = colorOf(n);
            return (
              <g key={i} onMouseEnter={(e) => show(e, { n })} onMouseMove={(e) => show(e, { n })} onMouseLeave={hide} onClick={() => onSelect(n)} style={{ cursor: 'pointer' }}>
                <rect x={d.x0} y={d.y0} width={w} height={h} rx={4} fill={alpha(c, 0.55)} />
                {w > 70 && h > 22 && (
                  <text x={d.x0 + 6} y={d.y0 + 15} fill={pal.strong} fontSize="11.5">
                    {clip(n.title, Math.floor(w / 6.8))}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="viz-caption">Tile size: how much is written in the note.</div>
      {tip && <NodeTip node={tip.n} x={tip.x} y={tip.y} w={tip.w} h={tip.h} color={colorOf(tip.n)} branch={branchOf(tip.n)?.title} />}
    </div>
  );
}

const COLS = [
  ['title', 'Title'],
  ['branch', 'Branch'],
  ['type', 'Type'],
  ['updated', 'Updated'],
  ['words', 'Words'],
  ['degree', 'Links'],
];

export function NotesTable({ data, onSelect, selectedId, colorOf, branchOf }) {
  const [sort, setSort] = useState(['updated', -1]);
  const val = (n, k) => (k === 'branch' ? branchOf(n)?.title || '' : n[k] ?? '');
  const rows = [...data.nodes].sort((a, b) => {
    const [k, dir] = sort;
    const va = val(a, k);
    const vb = val(b, k);
    return (va > vb ? 1 : va < vb ? -1 : 0) * dir;
  });
  return (
    <div className="viz-wrap" style={{ overflow: 'auto', padding: '8px 22px 30px' }}>
      <table className="table mem-table">
        <thead>
          <tr>
            {COLS.map(([k, l]) => (
              <th key={k} onClick={() => setSort(([sk, d]) => [k, sk === k ? -d : 1])} aria-sort={sort[0] === k ? (sort[1] > 0 ? 'ascending' : 'descending') : 'none'} className={k === 'words' || k === 'degree' ? 'num' : ''}>
                {l}
                {sort[0] === k ? (sort[1] > 0 ? ' ↑' : ' ↓') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((n) => (
            <tr key={n.id} onClick={() => onSelect(n)} className={n.id === selectedId ? 'sel' : ''}>
              <td>
                <b>{n.title}</b>
                {n.excerpt && <div className="muted small-text">{n.excerpt.slice(0, 120)}</div>}
              </td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <span className="tdot" style={{ background: colorOf(n) }} aria-hidden="true" />
                {branchOf(n)?.title || (n.group === 'missing' ? 'Missing' : '')}
              </td>
              <td>{n.type}</td>
              <td style={{ whiteSpace: 'nowrap' }} title={n.updated ? new Date(n.updated).toLocaleString() : ''}>
                {n.updated ? ago(n.updated) : ''}
              </td>
              <td className="num">{n.words}</td>
              <td className="num">{n.degree}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
