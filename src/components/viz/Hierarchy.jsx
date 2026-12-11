// Hierarchical 2D layouts of the branch tree (viz/model.js), the same branches as the mind map:
//   Orbits   a radial tree: the project in the centre, branches on the first ring, their notes on the outer rings
//   Bubbles  circle packing: every branch a bubble holding its notes; a note's size is how much is written in it
import { useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { alpha, clip, RadialLabel, radialLayout, textWidth, usePalette, useFit, useSize, useTip, useZoom, wrapLines, ZoomTools } from './common.jsx';
import { NodeTip } from './Constellation.jsx';

const memOf = (n) => n.mem || n.hub || null;

function toD3(tree) {
  const conv = (n) => ({ n, children: n.children.filter((c) => c.kind !== 'task').map(conv) });
  return d3.hierarchy(conv(tree));
}

const BRANCH_CHARS = 18;

export function Orbits({ tree, project, onSelect, selectedId, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const svg = useRef(null);
  const g = useRef(null);
  const zoom = useZoom(svg, g, { min: 0.2 });
  const [tip, show, hide] = useTip(wrap);
  const [hover, setHover] = useState(null);

  const laid = useMemo(() => {
    const root = toD3(tree);
    const band = Math.max(60, d3.max(root.children || [], (c) => textWidth(clip(c.data.n.title || '', BRANCH_CHARS), 12.5, true)) || 0);
    return radialLayout(root, { band });
  }, [tree]);
  const nodes = laid.root.descendants();
  const leafChars = laid.root.leaves().length > 30 ? 22 : 28;
  useFit(zoom, [laid, size.width, size.height]);

  // hovering a node lights its path to the centre and everything under it
  const lit = useMemo(() => {
    if (!hover) return null;
    const h = nodes.find((d) => d.data.n.id === hover);
    if (!h) return null;
    return new Set([...h.ancestors(), ...h.descendants()].map((d) => d.data.n.id));
  }, [hover, nodes]);
  const on = (d) => !lit || lit.has(d.data.n.id);
  const link = d3.linkRadial().angle((d) => d.x).radius((d) => d.y);
  const sel = (d) => memOf(d.data.n)?.id === selectedId;

  return (
    <div ref={wrap} className="viz-wrap">
      <svg ref={svg} width={size.width} height={size.height} role="img" aria-label="Memory as a radial tree">
        <g ref={g}>
          {laid.rings.map((r) => (
            <circle key={r} r={r} fill="none" stroke={pal.grid} strokeWidth="1" />
          ))}
          {laid.root.links().map((l) => {
            const c = l.target.data.n.color || pal.memOther;
            return <path key={l.target.data.n.id} d={link(l)} fill="none" stroke={alpha(c, on(l.target) ? (l.target.depth === 1 ? 0.7 : 0.45) : 0.1)} strokeWidth={l.target.depth === 1 ? 2.4 : l.target.depth === 2 ? 1.4 : 1} />;
          })}
          {nodes.map((d) => {
            const n = d.data.n;
            if (d.depth === 0) return null;
            const c = n.color || pal.memOther;
            const mem = memOf(n);
            const branch = d.depth === 1;
            const r = branch ? 6.5 : 3 + Math.min(Math.sqrt(mem?.degree || 0) * 0.9, 4);
            // labels sit in their own band: branches between the rings, notes outside the outer ring;
            // inner notes of deeper trees only on hover, their children's labels would cross them
            const label = branch || !d.children || n.id === hover;
            return (
              <g
                key={n.id}
                transform={`rotate(${(d.x * 180) / Math.PI - 90}) translate(${d.y},0)`}
                opacity={on(d) ? 1 : 0.2}
                style={{ cursor: mem ? 'pointer' : 'default' }}
                onMouseEnter={(e) => {
                  setHover(n.id);
                  if (mem) show(e, { node: mem, color: c });
                }}
                onMouseMove={(e) => mem && show(e, { node: mem, color: c })}
                onMouseLeave={() => {
                  setHover(null);
                  hide();
                }}
                onClick={() => mem && onSelect(mem)}
              >
                <circle r={r + 6} fill="transparent" />
                <circle r={r} fill={branch ? pal.bg : c} stroke={branch ? c : pal.surface} strokeWidth="1.5" />
                {branch && <circle r={r - 2.5} fill={alpha(c, 0.5)} />}
                {sel(d) && <circle r={r + 4.5} fill="none" stroke={pal.strong} strokeWidth="1.5" />}
                {label && (
                  <RadialLabel d={d} r={r} className={branch ? 'halo' : undefined} fill={branch ? pal.strong : pal.ink} fontSize={branch ? 12.5 : 11.5} fontWeight={branch ? 600 : 400}>
                    {clip(n.title, branch ? BRANCH_CHARS : leafChars)}
                  </RadialLabel>
                )}
              </g>
            );
          })}
          <circle r="30" fill={pal.bg} stroke={alpha(pal.memPlan, 0.7)} strokeWidth="1.2" />
          <text textAnchor="middle" dy="0.35em" fill={pal.strong} fontSize="12.5" fontWeight="600">
            {clip(tree.title || project?.name || 'Project', 12)}
          </text>
        </g>
      </svg>
      <ZoomTools onReset={() => zoom.fit()} />
      {tip && <NodeTip node={tip.node} x={tip.x} y={tip.y} w={tip.w} h={tip.h} color={tip.color} branch={branchOf?.(tip.node)?.title} />}
    </div>
  );
}

export function Bubbles({ tree, onSelect, selectedId, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const svg = useRef(null);
  const g = useRef(null);
  const zoom = useZoom(svg, g, { max: 12 });
  const [tip, show, hide] = useTip(wrap);

  const packed = useMemo(() => {
    const h = toD3(tree)
      .sum((d) => (d.children.length ? 0 : Math.max(20, memOf(d.n)?.words || 20)))
      .sort((a, b) => b.value - a.value);
    const side = Math.max(200, Math.min(size.width, size.height) - 24);
    return d3.pack().size([side, side]).padding((d) => (d.depth === 0 ? 16 : d.depth === 1 ? 7 : 3))(h);
  }, [tree, size.width, size.height]);
  const side = packed.r * 2;
  const ox = (size.width - side) / 2;
  const oy = (size.height - side) / 2;
  const nodes = packed.descendants().filter((d) => d.depth > 0);
  // a note is a filled bubble; a branch, also an empty one (a hub with no notes yet), is a tinted ring
  const isNote = (d) => !d.children && d.depth > 1;
  // goals carry their roadmap number, so small goal bubbles still say which goal they are
  const goalNo = useMemo(() => {
    const m = new Map();
    tree.children.find((b) => b.role === 'goals')?.children.filter((c) => c.kind === 'goal').forEach((c, i) => m.set(c.id, i + 1));
    return m;
  }, [tree]);

  return (
    <div ref={wrap} className="viz-wrap">
      <svg ref={svg} width={size.width} height={size.height} role="img" aria-label="Memory as nested bubbles">
        <g ref={g}>
          <g transform={`translate(${ox},${oy})`}>
            {nodes.map((d) => {
              const n = d.data.n;
              const c = n.color || pal.memOther;
              const mem = memOf(n);
              const note = isNote(d);
              const fill = d.depth === 1 ? alpha(c, 0.08) : note ? alpha(c, 0.62) : alpha(c, 0.13);
              const stroke = d.depth === 1 ? alpha(c, 0.55) : note ? pal.surface : alpha(c, 0.45);
              const tipOf = (e) => (mem ? show(e, { node: mem, color: c }) : show(e, { node: { id: n.id, title: n.title, type: 'branch', excerpt: `${d.leaves().filter(isNote).length} notes` }, color: c }));
              return (
                <g
                  key={n.id}
                  style={{ cursor: mem || d.depth === 1 ? 'pointer' : 'default' }}
                  onMouseEnter={tipOf}
                  onMouseMove={tipOf}
                  onMouseLeave={hide}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (note || !d.children) mem && onSelect(mem);
                    else {
                      zoom.to(d.x + ox, d.y + oy, Math.min(8, (Math.min(size.width, size.height) / (d.r * 2)) * 0.9));
                      if (mem) onSelect(mem);
                    }
                  }}
                >
                  <circle cx={d.x} cy={d.y} r={d.r} fill={fill} stroke={stroke} strokeWidth={note ? 1.5 : 1} />
                  {mem && mem.id === selectedId && <circle cx={d.x} cy={d.y} r={d.r + 3} fill="none" stroke={pal.strong} strokeWidth="1.5" />}
                </g>
              );
            })}
            {/* labels on top: branch names at the top of their bubble (centred when it is empty), note titles
                inside bubbles big enough, on up to three lines */}
            {nodes.map((d) => {
              const n = d.data.n;
              if (d.depth === 1) {
                const empty = !d.children;
                return (
                  <text key={`t${n.id}`} x={d.x} y={empty ? d.y : d.y - d.r + 17} dy={empty ? '0.35em' : undefined} textAnchor="middle" fill={pal.strong} fontSize="12.5" fontWeight="600" pointerEvents="none" className="halo">
                    {clip(n.title, Math.max(5, Math.floor((d.r * (empty ? 1.9 : 1.6)) / 7.2)))}
                  </text>
                );
              }
              if (d.children) return null;
              if (d.r < 18) {
                if (!goalNo.has(n.id) || d.r < 8) return null;
                return (
                  <text key={`t${n.id}`} x={d.x} y={d.y} dy="0.35em" textAnchor="middle" fill={pal.strong} fontSize="11" fontWeight="600" pointerEvents="none">
                    {goalNo.get(n.id)}
                  </text>
                );
              }
              const fs = d.r > 44 ? 12 : 11;
              const lines = wrapLines(n.title, Math.max(4, Math.floor((d.r * 1.6) / (fs * 0.56))), d.r > 56 ? 3 : d.r > 30 ? 2 : 1);
              const lh = fs * 1.2;
              return (
                <text key={`t${n.id}`} x={d.x} y={d.y - ((lines.length - 1) * lh) / 2} textAnchor="middle" fill={pal.strong} fontSize={fs} pointerEvents="none">
                  {lines.map((l, i) => (
                    <tspan key={i} x={d.x} dy={i ? lh : '0.35em'}>
                      {l}
                    </tspan>
                  ))}
                </text>
              );
            })}
          </g>
        </g>
      </svg>
      <ZoomTools onReset={zoom.reset} />
      <div className="viz-caption">Bubble size: how much is written in the note. Click a branch to zoom in.</div>
      {tip && <NodeTip node={tip.node} x={tip.x} y={tip.y} w={tip.w} h={tip.h} color={tip.color} branch={branchOf?.(tip.node)?.title} />}
    </div>
  );
}
