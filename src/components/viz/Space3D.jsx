// 3D memory graph: the same nodes and links, explorable in space. Loaded lazily (three.js is large).
import { useEffect, useMemo, useRef } from 'react';
import ForceGraph3D from 'react-force-graph-3d';
import { nodeRadius, usePalette, useSize } from './common.jsx';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export default function Space3D({ data, onSelect }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const fg = useRef(null);
  const graph = useMemo(() => ({ nodes: data.nodes.map((n) => ({ ...n })), links: data.links.map((l) => ({ ...l })) }), [data]);
  useEffect(() => {
    const t = setTimeout(() => fg.current?.zoomToFit(600, 40), 1200);
    return () => clearTimeout(t);
  }, [graph]);
  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }}>
      <ForceGraph3D
        ref={fg}
        width={size.width}
        height={size.height}
        graphData={graph}
        backgroundColor={pal.surface}
        nodeVal={(n) => nodeRadius(n) ** 2 / 6}
        nodeColor={(n) => pal[n.group] || pal.missing}
        nodeOpacity={0.95}
        nodeResolution={16}
        nodeLabel={(n) => `<div class="viz-tip" style="position:static"><b>${esc(n.title)}</b><div class="m">${esc(n.type)}, ${n.degree} links</div></div>`}
        linkColor={() => pal.ink3}
        linkOpacity={0.35}
        linkWidth={0.6}
        linkDirectionalParticles={1}
        linkDirectionalParticleWidth={1.4}
        linkDirectionalParticleColor={() => pal.accent}
        onNodeClick={(n) => {
          onSelect(n);
          const dist = 90;
          const ratio = 1 + dist / Math.hypot(n.x, n.y, n.z || 1);
          fg.current?.cameraPosition({ x: n.x * ratio, y: n.y * ratio, z: n.z * ratio }, n, 900);
        }}
      />
    </div>
  );
}
