// Timeline, goal map (radial tree), mosaic (treemap) and the notes table.
import { useMemo, useState } from 'react';
import * as d3 from 'd3';
import { usePalette, useSize, GROUPS } from './common.jsx';
import { NodeTip } from './Constellation.jsx';

const LANES = [
  { id: 'plan', label: 'Plan and log' },
  { id: 'knowledge', label: 'Project knowledge' },
  { id: 'claude', label: 'Claude memory' },
  { id: 'sessions', label: 'Chats' },
];

export function Timeline({ data, sessions, onSelect }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const [tip, setTip] = useState(null);
  const marks = useMemo(() => {
    const out = [];
    for (const n of data.nodes) {
      if (n.group === 'missing' || n.group === 'plan' || !n.updated) continue;
      out.push({ lane: n.group, t: new Date(n.updated), node: n });
    }
    for (const j of data.journal || []) out.push({ lane: 'plan', t: new Date(`${j.date}T12:00:00`), journal: j });
    for (const s of sessions || []) if (s.createdAt) out.push({ lane: 'sessions', t: new Date(s.createdAt), t2: new Date(s.updatedAt || s.createdAt), session: s });
    return out.filter((m) => !Number.isNaN(m.t.getTime()));
  }, [data, sessions]);

  const left = 140;
  const right = 24;
  const laneH = Math.max(64, Math.min(110, (size.height - 70) / LANES.length));
  const ext = d3.extent(marks.flatMap((m) => [m.t, m.t2 || m.t]));
  if (!marks.length) return <div ref={wrap} className="empty" style={{ margin: 22 }}>Notes, log entries and chats will appear on the timeline.</div>;
  const span = Math.max((ext[1] - ext[0]) * 0.04, 3600e3);
  const x = d3.scaleTime().domain([new Date(+ext[0] - span), new Date(+ext[1] + span)]).range([left, Math.max(left + 100, size.width - right)]);
  const laneY = (id) => 30 + LANES.findIndex((l) => l.id === id) * laneH + laneH / 2;
  const ticks = x.ticks(Math.max(2, Math.floor(size.width / 140)));

  // Spread dots that share a moment vertically inside their lane.
  const offsets = new Map();
  const jitter = (m) => {
    const k = `${m.lane}:${Math.round(x(m.t) / 10)}`;
    const i = offsets.get(k) || 0;
    offsets.set(k, i + 1);
    return ((i % 5) - 2) * 9;
  };

  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
      <svg width={size.width} height={30 + laneH * LANES.length + 30} role="img" aria-label="Project memory timeline">
        {LANES.map((l) => (
          <g key={l.id}>
            <line x1={left} x2={size.width - right} y1={laneY(l.id) + laneH / 2} y2={laneY(l.id) + laneH / 2} stroke={pal.grid} />
            <text x={16} y={laneY(l.id) + 4} fill={pal.ink2} fontSize="12.5">
              {l.label}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <g key={+t}>
            <line x1={x(t)} x2={x(t)} y1={24} y2={30 + laneH * LANES.length} stroke={pal.grid} />
            <text x={x(t)} y={16} fill={pal.ink3} fontSize="11.5" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {t.toLocaleDateString([], { day: 'numeric', month: 'short' })}
            </text>
          </g>
        ))}
        {marks.map((m, i) => {
          const y = laneY(m.lane) + jitter(m);
          const show = (e) => setTip({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY, m });
          if (m.session) {
            const x1 = x(m.t);
            const w = Math.max(8, x(m.t2) - x1);
            return <rect key={i} x={x1} y={y - 4} width={w} height={8} rx={4} fill={pal.ink3} stroke={pal.surface} strokeWidth="2" onMouseEnter={show} onMouseLeave={() => setTip(null)} style={{ cursor: 'default' }} />;
          }
          if (m.journal) {
            const cx = x(m.t);
            return <path key={i} d={`M${cx} ${y - 6} L${cx + 6} ${y} L${cx} ${y + 6} L${cx - 6} ${y} Z`} fill={pal.plan} stroke={pal.surface} strokeWidth="2" onMouseEnter={show} onMouseLeave={() => setTip(null)} />;
          }
          return (
            <g key={i} onMouseEnter={show} onMouseLeave={() => setTip(null)} onClick={() => onSelect(m.node)} style={{ cursor: 'pointer' }}>
              <circle cx={x(m.t)} cy={y} r={12} fill="transparent" />
              <circle cx={x(m.t)} cy={y} r={4.5} fill={pal[m.lane]} stroke={pal.surface} strokeWidth="2" />
            </g>
          );
        })}
      </svg>
      {tip &&
        (tip.m.node ? (
          <NodeTip node={tip.m.node} x={tip.x} y={tip.y} />
        ) : (
          <div className="viz-tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>
            <b>{tip.m.journal ? tip.m.journal.date : tip.m.session.title}</b>
            <div>{tip.m.journal ? tip.m.journal.text : `${tip.m.t.toLocaleString()}, turns: ${tip.m.session.usage?.turns || 0}`}</div>
          </div>
        ))}
    </div>
  );
}

const STATUS = {
  todo: { label: 'To do', icon: '○', key: 'todo' },
  doing: { label: 'In progress', icon: '◐', key: 'warn' },
  done: { label: 'Done', icon: '✓', key: 'good' },
  blocked: { label: 'Blocked', icon: '!', key: 'bad' },
};

export function GoalMap({ plan, title }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const [tip, setTip] = useState(null);
  const root = useMemo(() => {
    const children = plan.goals.map((g) => ({ name: g.text, status: g.status, kind: 'goal', children: g.tasks.map((t) => ({ name: t.text, status: t.status, kind: 'task' })) }));
    if (plan.tasks.length) children.push({ name: 'Tasks without a goal', kind: 'group', children: plan.tasks.map((t) => ({ name: t.text, status: t.status, kind: 'task' })) });
    return d3.hierarchy({ name: title, kind: 'project', children });
  }, [plan, title]);
  if (!plan.goals.length && !plan.tasks.length) return <div ref={wrap} className="empty" style={{ margin: 22 }}>Add goals and tasks in the plan and they will appear here.</div>;
  const radius = Math.max(120, Math.min(size.width, size.height) / 2 - 150);
  const tree = d3.tree().size([2 * Math.PI, radius]).separation((a, b) => (a.parent === b.parent ? 1 : 2) / a.depth)(root);
  const cx = size.width / 2;
  const cy = size.height / 2;
  const link = d3.linkRadial().angle((d) => d.x).radius((d) => d.y);
  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }}>
      <svg width={size.width} height={size.height} role="img" aria-label="Map of goals and tasks">
        <g transform={`translate(${cx},${cy})`}>
          {tree.links().map((l, i) => (
            <path key={i} d={link(l)} fill="none" stroke={pal.line} strokeWidth="1.2" />
          ))}
          {tree.descendants().map((d, i) => {
            const st = STATUS[d.data.status];
            const color = d.depth === 0 ? pal.plan : st ? pal[st.key] : pal.ink3;
            const angle = (d.x * 180) / Math.PI - 90;
            const flip = d.x >= Math.PI;
            const label = d.data.name.length > 40 ? `${d.data.name.slice(0, 39)}…` : d.data.name;
            return (
              <g key={i} transform={`rotate(${angle}) translate(${d.y},0)`} onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, d })} onMouseLeave={() => setTip(null)}>
                <circle r={d.depth === 0 ? 10 : d.depth === 1 ? 7 : 5} fill={color} stroke={pal.surface} strokeWidth="2" />
                {d.depth > 0 && (
                  <text transform={`rotate(${flip ? 180 : 0})`} x={flip ? -12 : 12} dy="0.32em" textAnchor={flip ? 'end' : 'start'} fill={d.depth === 1 ? pal.ink : pal.ink2} fontSize={d.depth === 1 ? 13 : 11.5} fontWeight={d.depth === 1 ? 600 : 400}>
                    {st && d.depth > 1 ? `${st.icon} ` : ''}
                    {label}
                  </text>
                )}
              </g>
            );
          })}
          <text textAnchor="middle" dy="2.4em" fill={pal.ink} fontSize="14" fontWeight="600">
            {title}
          </text>
        </g>
      </svg>
      <div className="legend-float">
        <div className="shape-row">
          {Object.values(STATUS).map((s) => (
            <span key={s.label} className="row" style={{ gap: 5 }}>
              <span className="sw" style={{ width: 10, height: 10, borderRadius: '50%', background: pal[s.key] }} aria-hidden="true" />
              {s.icon} {s.label}
            </span>
          ))}
        </div>
      </div>
      {tip && (
        <div className="viz-tip" style={{ position: 'fixed', left: tip.x + 14, top: tip.y + 14 }}>
          <b>{tip.d.data.name}</b>
          <div className="m">
            {tip.d.data.kind}
            {STATUS[tip.d.data.status] ? `, ${STATUS[tip.d.data.status].label.toLowerCase()}` : ''}
            {tip.d.children ? `, ${tip.d.children.length} items` : ''}
          </div>
        </div>
      )}
    </div>
  );
}

export function Mosaic({ data, onSelect }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const [tip, setTip] = useState(null);
  const nodes = data.nodes.filter((n) => n.group !== 'missing' && n.id !== 'PROJECT' && n.type !== 'goal');
  if (!nodes.length) return <div ref={wrap} className="empty" style={{ margin: 22 }}>The mosaic shows notes by group and type once the memory has some.</div>;
  const byGroup = d3.group(nodes, (n) => n.group, (n) => n.type);
  const root = d3
    .hierarchy({ children: [...byGroup].map(([g, types]) => ({ name: g, children: [...types].map(([t, list]) => ({ name: t, children: list.map((n) => ({ node: n })) })) })) })
    .sum((d) => (d.node ? Math.max(d.node.words, 25) : 0))
    .sort((a, b) => b.value - a.value);
  d3.treemap().size([size.width - 32, size.height - 32]).paddingOuter(4).paddingTop((d) => (d.depth === 2 ? 18 : d.depth === 1 ? 20 : 0)).paddingInner(2).round(true)(root);
  const groupLabel = Object.fromEntries(GROUPS.map((g) => [g.id, g.label]));
  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }}>
      <svg width={size.width} height={size.height} role="img" aria-label="Notes by group and type" style={{ padding: 16 }}>
        <g transform="translate(16,16)">
          {root.descendants().map((d, i) => {
            const w = d.x1 - d.x0;
            const h = d.y1 - d.y0;
            if (d.depth === 1)
              return (
                <text key={i} x={d.x0 + 6} y={d.y0 + 14} fill={pal.ink} fontSize="12.5" fontWeight="600">
                  {groupLabel[d.data.name] || d.data.name}
                </text>
              );
            if (d.depth === 2)
              return w > 50 ? (
                <text key={i} x={d.x0 + 4} y={d.y0 + 13} fill={pal.ink2} fontSize="11.5">
                  {d.data.name} ({d.children.length})
                </text>
              ) : null;
            if (d.depth !== 3) return null;
            const n = d.data.node;
            return (
              <g key={i} onMouseEnter={(e) => setTip({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY, n })} onMouseLeave={() => setTip(null)} onClick={() => onSelect(n)} style={{ cursor: 'pointer' }}>
                <rect x={d.x0} y={d.y0} width={w} height={h} rx={4} fill={pal[n.group]} />
                {w > 70 && h > 22 && (
                  <text x={d.x0 + 6} y={d.y0 + 15} fill="#ffffff" fontSize="11.5">
                    {n.title.length > w / 7 ? `${n.title.slice(0, Math.floor(w / 7) - 1)}…` : n.title}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {tip && <NodeTip node={tip.n} x={tip.x} y={tip.y} />}
    </div>
  );
}

const COLS = [
  ['title', 'Title'],
  ['type', 'Type'],
  ['group', 'Group'],
  ['space', 'Space'],
  ['updated', 'Updated'],
  ['words', 'Words'],
  ['degree', 'Links'],
];

export function NotesTable({ data, onSelect }) {
  const [sort, setSort] = useState(['updated', -1]);
  const groupLabel = Object.fromEntries(GROUPS.map((g) => [g.id, g.label]));
  const rows = [...data.nodes].sort((a, b) => {
    const [k, dir] = sort;
    const va = a[k] ?? '';
    const vb = b[k] ?? '';
    return (va > vb ? 1 : va < vb ? -1 : 0) * dir;
  });
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'auto', padding: '8px 22px 30px' }}>
      <table className="table">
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
            <tr key={n.id} onClick={() => onSelect(n)}>
              <td>
                <b>{n.title}</b>
                {n.excerpt && <div className="muted small-text">{n.excerpt.slice(0, 120)}</div>}
              </td>
              <td>{n.type}</td>
              <td>{groupLabel[n.group]}</td>
              <td>{n.group === 'plan' ? '' : n.space}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{n.updated ? new Date(n.updated).toLocaleDateString() : ''}</td>
              <td className="num">{n.words}</td>
              <td className="num">{n.degree}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
