// 2D force-directed memory graph. Colour = group (3 slots + neutral ghost), shape = note type, size = connections.
import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { drawShape, nodeRadius, shapeOf, usePalette, useSize } from './common.jsx';

export default function Constellation({ data, onSelect, selectedId }) {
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
    f.d3Force('charge')?.strength(-260).distanceMax(420);
    f.d3Force('link')?.distance((l) => (l.rel === 'mentions' ? 70 : 55));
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

  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }} onMouseMove={(e) => hover && setTip({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY })}>
      <ForceGraph2D
        ref={fg}
        width={size.width}
        height={size.height}
        graphData={graph}
        backgroundColor="rgba(0,0,0,0)"
        nodeRelSize={4}
        cooldownTicks={160}
        onEngineStop={fit}
        linkLineDash={(l) => (l.rel === 'supersedes' ? [4, 3] : null)}
        linkColor={(l) => {
          const s = l.source.id || l.source;
          const t = l.target.id || l.target;
          return focus && (s === focus || t === focus) ? pal.ink2 : pal.line;
        }}
        linkWidth={(l) => ((l.source.id || l.source) === focus || (l.target.id || l.target) === focus ? 1.6 : 0.8)}
        linkDirectionalParticles={(l) => ((l.source.id || l.source) === focus || (l.target.id || l.target) === focus ? 2 : 0)}
        linkDirectionalParticleWidth={2}
        linkDirectionalParticleColor={() => pal.accent}
        nodeCanvasObject={(n, ctx, scale) => {
          const r = nodeRadius(n);
          ctx.globalAlpha = isNear(n.id) ? 1 : 0.18;
          drawShape(ctx, shapeOf(n.type), n.x, n.y, r, pal[n.group] || pal.missing, pal.surface, scale);
          if (n.id === selectedId) {
            ctx.beginPath();
            ctx.arc(n.x, n.y, r + 7, 0, Math.PI * 2);
            ctx.strokeStyle = pal.accent;
            ctx.lineWidth = 2 / scale;
            ctx.stroke();
          }
          // Selective direct labels: project, goals, well-connected nodes, focused neighbourhood, or zoomed in.
          const show = n.type === 'project' || n.type === 'goal' || n.degree >= 4 || scale > 2.2 || (focus && isNear(n.id));
          if (show) {
            const fs = Math.max(11 / scale, 2.5);
            ctx.font = `${n.type === 'project' ? 600 : 400} ${fs}px "Segoe UI Variable Text", "Segoe UI", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const label = n.title.length > 34 ? `${n.title.slice(0, 33)}…` : n.title;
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
      {hover && tip && <NodeTip node={data.nodes.find((n) => n.id === hover)} x={tip.x} y={tip.y} />}
    </div>
  );
}

export function NodeTip({ node, x, y }) {
  if (!node) return null;
  return (
    <div className="viz-tip" style={{ left: Math.min(x + 14, window.innerWidth - 360), top: y + 14 }}>
      <b>{node.title}</b>
      <div className="m">
        {node.type}
        {node.space && node.group !== 'plan' ? `, space ${node.space}` : ''}
        {node.updated ? `, updated ${new Date(node.updated).toLocaleDateString()}` : ''}
        {`, ${node.degree} links`}
      </div>
      {node.excerpt && <div style={{ marginTop: 4 }}>{node.excerpt}</div>}
    </div>
  );
}
