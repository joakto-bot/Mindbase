// Threads: an arc diagram. Notes sit on one line, grouped by branch (in mind-map order) and by age inside a branch;
// every link between two notes is an arc above the line. Hover a note to follow its threads.
import { useMemo, useRef, useState } from 'react';
import { alpha, clip, usePalette, useSize, useTip, useZoom, ZoomTools } from './common.jsx';
import { NodeTip } from './Constellation.jsx';

const REL_COLOR = { contradicts: 'bad', depends_on: 'warn' };

export default function Threads({ data, branches, onSelect, selectedId, colorOf, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const svg = useRef(null);
  const g = useRef(null);
  const zoom = useZoom(svg, g, { min: 0.4, max: 8 });
  const [tip, show, hide] = useTip(wrap);
  const [hover, setHover] = useState(null);

  const layout = useMemo(() => {
    const rank = new Map((branches || []).map((b, i) => [b.id, i]));
    const keyOf = (n) => {
      const b = branchOf(n);
      if (!b) return n.group === 'missing' ? 'missing' : n.group;
      return b.id || 'root';
    };
    const rankOf = (k) => (k === 'root' ? -1 : rank.has(k) ? rank.get(k) : k === 'missing' ? 999 : 500);
    const nodes = [...data.nodes].sort((a, b) => rankOf(keyOf(a)) - rankOf(keyOf(b)) || String(a.created || '').localeCompare(String(b.created || '')) || a.title.localeCompare(b.title));
    const groups = [];
    for (const n of nodes) {
      const k = keyOf(n);
      if (!groups.length || groups[groups.length - 1].key !== k) groups.push({ key: k, title: k === 'missing' ? 'Missing notes' : k === 'root' ? 'Project' : branchOf(n)?.title || k, nodes: [] });
      groups[groups.length - 1].nodes.push(n);
    }
    return { nodes, groups };
  }, [data, branches, branchOf]);

  const N = layout.nodes.length;
  const gap = 22;
  const left = 36;
  const right = 130; // room for the slanted labels of the last notes
  const step = Math.max(13, Math.min(30, (size.width - left - right - gap * (layout.groups.length - 1)) / Math.max(1, N - 1)));
  const y0 = Math.max(220, size.height - 190);
  const pos = new Map();
  let x = left;
  layout.groups.forEach((gr, gi) => {
    if (gi) x += gap;
    gr.x0 = x;
    gr.nodes.forEach((n, i) => {
      if (i) x += step;
      pos.set(n.id, x);
    });
    gr.x1 = x;
    x += step;
  });
  const maxH = y0 - 36;
  const links = data.links.filter((l) => pos.has(l.source.id || l.source) && pos.has(l.target.id || l.target));
  const touches = (l) => hover && ((l.source.id || l.source) === hover || (l.target.id || l.target) === hover);
  const near = useMemo(() => {
    if (!hover) return null;
    const s = new Set([hover]);
    for (const l of data.links) {
      const a = l.source.id || l.source;
      const b = l.target.id || l.target;
      if (a === hover) s.add(b);
      if (b === hover) s.add(a);
    }
    return s;
  }, [hover, data]);
  const byId = new Map(data.nodes.map((n) => [n.id, n]));

  return (
    <div ref={wrap} className="viz-wrap">
      <svg ref={svg} width={size.width} height={size.height} role="img" aria-label="Links between notes as arcs">
        <g ref={g}>
          {links.map((l, i) => {
            const a = pos.get(l.source.id || l.source);
            const b = pos.get(l.target.id || l.target);
            const [x1, x2] = a < b ? [a, b] : [b, a];
            const rx = (x2 - x1) / 2;
            const ry = Math.min(rx, maxH);
            const src = byId.get(l.source.id || l.source);
            const on = touches(l);
            const base = REL_COLOR[l.rel] ? pal[REL_COLOR[l.rel]] : l.rel === 'part_of' ? pal.ink3 : colorOf(src || {});
            return (
              <path
                key={i}
                d={`M ${x1} ${y0} A ${rx} ${ry} 0 0 1 ${x2} ${y0}`}
                fill="none"
                stroke={alpha(base, on ? 0.95 : hover ? 0.07 : l.rel === 'part_of' ? 0.3 : 0.5)}
                strokeWidth={on ? 1.8 : 1}
                strokeDasharray={l.rel === 'supersedes' ? '4 3' : l.rel === 'mentions' ? '1.5 3' : undefined}
              >
                <title>{`${src?.title || ''} ${String(l.rel).replace(/_/g, ' ')} ${byId.get(l.target.id || l.target)?.title || ''}`}</title>
              </path>
            );
          })}
          <line x1={left - 10} x2={x - step + 10} y1={y0} y2={y0} stroke={pal.axis} strokeWidth="1" />
          {layout.groups.map((gr) => {
            const c = gr.key === 'missing' ? pal.missing : colorOf(gr.nodes[0]);
            return (
              <g key={gr.key}>
                <line x1={gr.x0 - 4} x2={gr.x1 + 4} y1={y0 + 7} y2={y0 + 7} stroke={c} strokeWidth="3" strokeLinecap="round" opacity="0.8" />
                {gr.x1 - gr.x0 > 40 || layout.groups.length < 9 ? (
                  <text x={(gr.x0 + gr.x1) / 2} y={y0 - 12} textAnchor="middle" fill={pal.ink2} fontSize="11.5" fontWeight="600" className="halo">
                    {clip(gr.title, Math.max(6, Math.floor((gr.x1 - gr.x0 + 30) / 6.5)))}
                  </text>
                ) : null}
              </g>
            );
          })}
          {layout.nodes.map((n) => {
            const cx = pos.get(n.id);
            const c = colorOf(n);
            const dim = near && !near.has(n.id);
            const r = n.type === 'project' ? 6 : 3 + Math.min(Math.sqrt(n.degree || 0), 3.2);
            return (
              <g
                key={n.id}
                opacity={dim ? 0.25 : 1}
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => {
                  setHover(n.id);
                  show(e, { node: n, color: c });
                }}
                onMouseMove={(e) => show(e, { node: n, color: c })}
                onMouseLeave={() => {
                  setHover(null);
                  hide();
                }}
                onClick={() => onSelect(n)}
              >
                <rect x={cx - step / 2} y={y0 - 14} width={step} height={170} fill="transparent" />
                <circle cx={cx} cy={y0} r={r} fill={n.group === 'missing' ? pal.surface : c} stroke={n.group === 'missing' ? pal.missing : pal.surface} strokeWidth="1.5" strokeDasharray={n.group === 'missing' ? '2 2' : undefined} />
                {n.id === selectedId && <circle cx={cx} cy={y0} r={r + 4} fill="none" stroke={pal.strong} strokeWidth="1.5" />}
                <text transform={`translate(${cx + 3},${y0 + 18}) rotate(50)`} fill={n.id === hover ? pal.strong : pal.ink2} fontSize="11" fontWeight={n.type === 'hub' || n.type === 'project' ? 600 : 400}>
                  {clip(n.title, 30)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <ZoomTools onReset={zoom.reset} />
      <div className="viz-caption">Arcs: links between notes, coloured by the note they start from. Grey: part of. Dashed: supersedes or mentions.</div>
      {tip && <NodeTip node={tip.node} x={tip.x} y={tip.y} w={tip.w} h={tip.h} color={tip.color} branch={branchOf?.(tip.node)?.title} />}
    </div>
  );
}
