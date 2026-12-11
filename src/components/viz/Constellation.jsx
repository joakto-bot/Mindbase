// 2D force-directed memory graph. Colour = memory space (same slot as in every other layout), shape = note type,
// size = number of links. Hover lights up a note's neighbourhood.
import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { forceCollide, forceX, forceY } from 'd3';
import { alpha, drawShape, nodeRadius, shapeOf, usePalette, useSize } from './common.jsx';
import { ago } from './model.js';

export default function Constellation({ data, onSelect, selectedId, colorOf, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const fg = useRef(null);
  const [hover, setHover] = useState(null);
  const [tip, setTip] = useState(null);

  const graph = useMemo(() => ({ nodes: data.nodes.map((n) => ({ ...n })), links: data.links.map((l) => ({ ...l })) }), [data]);
  const neighbours = useMemo(() => {
    const m = new Map();
    for (const l of data.links) {
      const s = l.source.id || l.source;
      const t = l.target.id || l.target;
      if (!m.has(s)) m.set(s, new Set());
      if (!m.has(t)) m.set(t, new Set());
      m.get(s).add(t);
      m.get(t).add(s);
    }
    return m;
  }, [data]);

  // Spread nodes enough for labels to breathe; fit the view once the layout settles.
  useEffect(() => {
    const f = fg.current;
    if (!f) return;
    f.d3Force('charge')?.strength(-220).distanceMax(320);
    f.d3Force('link')?.distance((l) => (l.rel === 'part_of' ? 46 : l.rel === 'mentions' ? 80 : 64));
    // a pull to the middle, stronger for notes without links so they stay next to the rest instead of being
    // pushed to the edge, and a collision radius that leaves room for the labels under the marks
    const pull = (n) => (n.degree ? 0.045 : 0.22);
    f.d3Force('x', forceX(0).strength(pull));
    f.d3Force('y', forceY(0).strength(pull));
    f.d3Force('collide', forceCollide((n) => nodeRadius(n) + 14));
    f.d3ReheatSimulation();
  }, [graph]);
  const fit = () => {
    const f = fg.current;
    if (!f) return;
    f.zoomToFit(400, 90);
    // With only a few notes zoomToFit magnifies too much; cap it so marks stay mark-sized.
    setTimeout(() => f.zoom() > 2.2 && f.zoom(2.2, 300), 450);
  };

  const focus = hover || selectedId;
  const isNear = (id) => !focus || id === focus || neighbours.get(focus)?.has(id);
  const touches = (l) => focus && ((l.source.id || l.source) === focus || (l.target.id || l.target) === focus);
  const fill = (n) => (colorOf ? colorOf(n) : pal[n.group] || pal.missing);

  return (
    <div
      ref={wrap}
      style={{ position: 'absolute', inset: 0 }}
      onMouseMove={(e) => {
        if (!hover) return;
        const r = wrap.current.getBoundingClientRect();
        setTip({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height });
      }}
    >
      <ForceGraph2D
        ref={fg}
        width={size.width}
        height={size.height}
        graphData={graph}
        backgroundColor="rgba(0,0,0,0)"
        nodeRelSize={4}
        cooldownTicks={160}
        onEngineStop={fit}
        linkLineDash={(l) => (l.rel === 'supersedes' ? [4, 3] : l.rel === 'mentions' ? [1.5, 2.5] : null)}
        linkColor={(l) => (touches(l) ? alpha(pal.ink2, 0.9) : alpha(pal.ink3, focus ? 0.12 : 0.35))}
        linkWidth={(l) => (touches(l) ? 1.4 : 0.7)}
        linkCurvature={0.08}
        linkDirectionalParticles={(l) => (touches(l) ? 2 : 0)}
        linkDirectionalParticleWidth={1.8}
        linkDirectionalParticleColor={(l) => fill(l.source)}
        nodeCanvasObject={(n, ctx, scale) => {
          const r = nodeRadius(n);
          const c = fill(n);
          ctx.globalAlpha = isNear(n.id) ? 1 : 0.16;
          // a soft halo in the space colour, then the mark
          ctx.beginPath();
          ctx.arc(n.x, n.y, r + 3.5, 0, Math.PI * 2);
          ctx.fillStyle = alpha(c, 0.16);
          ctx.fill();
          drawShape(ctx, shapeOf(n.type), n.x, n.y, r, c, pal.surface, scale);
          if (n.id === selectedId) {
            ctx.beginPath();
            ctx.arc(n.x, n.y, r + 7, 0, Math.PI * 2);
            ctx.strokeStyle = pal.strong;
            ctx.lineWidth = 1.5 / scale;
            ctx.stroke();
          }
          // Selective direct labels: project, goals, hubs, well-connected nodes, the focused neighbourhood, or zoomed in.
          const show = n.type === 'project' || n.type === 'hub' || n.degree >= 6 || scale > 1.8 || (focus && isNear(n.id));
          if (show) {
            const fs = Math.max(11 / scale, 2.5);
            ctx.font = `${n.type === 'project' || n.type === 'hub' ? 600 : 400} ${fs}px "Segoe UI Variable Text", "Segoe UI", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const label = n.title.length > 28 ? `${n.title.slice(0, 27)}…` : n.title;
            ctx.lineWidth = 3 / scale;
            ctx.strokeStyle = pal.surface;
            ctx.strokeText(label, n.x, n.y + r + 3);
            ctx.fillStyle = isNear(n.id) ? pal.ink : pal.ink3;
            ctx.fillText(label, n.x, n.y + r + 3);
          }
          ctx.globalAlpha = 1;
        }}
        nodePointerAreaPaint={(n, color, ctx) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(n.x, n.y, nodeRadius(n) + 6, 0, Math.PI * 2);
          ctx.fill();
        }}
        onNodeHover={(n) => {
          setHover(n?.id || null);
          if (!n) setTip(null);
        }}
        onNodeClick={(n) => {
          onSelect(n);
          fg.current?.centerAt(n.x, n.y, 500);
        }}
        onBackgroundClick={() => onSelect(null)}
      />
      {hover && tip && <NodeTip node={data.nodes.find((n) => n.id === hover)} x={tip.x} y={tip.y} w={tip.w} h={tip.h} color={fill(data.nodes.find((n) => n.id === hover) || {})} branch={branchOf?.(data.nodes.find((n) => n.id === hover) || {})?.title} />}
    </div>
  );
}

// The hover card used by every 2D layout.
export function NodeTip({ node, x, y, w, h, color, branch }) {
  if (!node) return null;
  const W = 320;
  const left = Math.max(6, Math.min(x + 14, (w || window.innerWidth) - W - 8));
  const below = y + 16 + 120 < (h || window.innerHeight);
  return (
    <div className="viz-tip" style={{ left, top: below ? y + 16 : undefined, bottom: below ? undefined : (h || window.innerHeight) - y + 12 }}>
      <b>
        {color && <span className="tip-dot" style={{ background: color }} aria-hidden="true" />}
        {node.title}
      </b>
      <div className="m">
        {[node.type, branch || (node.space && node.group !== 'plan' ? node.space : null), node.updated ? `updated ${ago(node.updated)}` : null, node.degree != null ? `${node.degree} link${node.degree === 1 ? '' : 's'}` : null].filter(Boolean).join(', ')}
      </div>
      {node.excerpt && <div className="x">{node.excerpt}</div>}
    </div>
  );
}
