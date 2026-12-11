// 3D memory layouts on react-force-graph-3d (three.js, loaded lazily):
//   space   force-directed: memory links pull related notes together
//   cone    cone tree: the project on top, its branches on a ring below, each branch's notes on a smaller ring under it
//   galaxy  one spiral arm per branch around the project; older notes sit nearer the core
//   globe   each branch a cap on a sphere, the project in the middle, links as chords through the sphere
// Colour = memory space (viz/model.js). Labels are an HTML layer projected from 3D every frame, so this file needs
// no three.js import of its own. Keep the project's `three` at the version 3d-force-graph asks for (>=0.179): with
// two copies installed the renderer gets objects from the other copy and every frame fails (intersectsFrustum).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D from 'react-force-graph-3d';
import { I } from '../../workbench/parts.jsx';
import { alpha, usePalette, useSize } from './common.jsx';
import { NodeTip } from './Constellation.jsx';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;
const rnd = (s, k = 0) => ((hash(`${s}:${k}`) % 10000) / 10000) * 2 - 1; // stable -1..1 per id

// Tree nodes worth drawing (no plan tasks: they are the plan view's job).
function treeItems(tree) {
  const out = [];
  const walk = (n, depth, branch, parent) => {
    if (n.kind === 'task') return;
    const it = { id: n.id, title: n.title, depth, branch, parent, src: n, kids: [] };
    out.push(it);
    if (parent) parent.kids.push(it);
    for (const c of n.children) walk(c, depth + 1, depth === 0 ? null : branch || it, it);
  };
  walk(tree, 0, null, null);
  for (const it of out) if (it.depth === 1) it.branch = it;
  for (const it of out) if (it.depth > 1 && !it.branch) it.branch = it.parent?.branch;
  return out;
}

const leaves = (it) => (it.kids.length ? it.kids.reduce((s, k) => s + leaves(k), 0) : 1);

function placeCone(root) {
  const radius = new Map();
  const ring = (it, depth) => {
    if (!it.kids.length) return radius.set(it, 7) && 7;
    const kidR = it.kids.map((k) => ring(k, depth + 1));
    const circ = kidR.reduce((s, r) => s + 2 * r + 10, 0);
    const r = Math.max(depth === 0 ? 110 : 18, circ / (2 * Math.PI));
    radius.set(it, r);
    return r + Math.max(...kidR) * 0.6;
  };
  ring(root, 0);
  const place = (it, x, y, z, depth) => {
    it.pos = [x, y, z];
    const r = radius.get(it);
    it.kids.forEach((k, i) => {
      const a = (i / it.kids.length) * Math.PI * 2 + depth * 0.7;
      place(k, x + r * Math.cos(a), y - (depth === 0 ? 95 : 62), z + r * Math.sin(a), depth + 1);
    });
  };
  place(root, 0, 90, 0, 0);
}

function placeGalaxy(items) {
  const root = items.find((i) => i.depth === 0);
  root.pos = [0, 0, 0];
  const arms = items.filter((i) => i.depth === 1);
  arms.forEach((b, k) => {
    const theta0 = (k / arms.length) * Math.PI * 2;
    const members = items.filter((i) => i.depth > 1 && i.branch === b).sort((x, y) => String(x.src.mem?.created || '').localeCompare(String(y.src.mem?.created || '')) || x.depth - y.depth);
    const r0 = 46;
    b.pos = [r0 * Math.cos(theta0), 0, r0 * Math.sin(theta0)];
    members.forEach((m, i) => {
      const t = i + 1;
      const r = r0 + 19 * t ** 0.88;
      const th = theta0 + 1.15 * Math.log(r / r0) + rnd(m.id, 1) * 0.07;
      const spread = 5 + r * 0.05;
      m.pos = [r * Math.cos(th) + rnd(m.id, 2) * spread, rnd(m.id, 3) * (9 + 14 * Math.exp(-r / 160)), r * Math.sin(th) + rnd(m.id, 4) * spread];
    });
  });
}

function placeGlobe(items) {
  const root = items.find((i) => i.depth === 0);
  root.pos = [0, 0, 0];
  const caps = items.filter((i) => i.depth === 1);
  const n = items.length;
  const R = 120 + 7 * Math.sqrt(n);
  const B = Math.max(1, caps.length);
  const capR = Math.acos(Math.max(-1, 1 - 2 / B)) * 0.92;
  caps.forEach((b, k) => {
    // Fibonacci sphere for the cap centres
    const y = B === 1 ? 1 : 1 - (2 * (k + 0.5)) / B;
    const rr = Math.sqrt(1 - y * y);
    const phi = k * GOLDEN;
    const c = [Math.cos(phi) * rr, y, Math.sin(phi) * rr];
    // tangent basis at c
    const ref = Math.abs(c[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(ref, c));
    const v = cross(c, u);
    b.pos = c.map((x) => x * R);
    const members = items.filter((i) => i.depth > 1 && i.branch === b);
    const step = Math.min(0.17, capR / Math.sqrt(members.length + 1));
    members.forEach((m, j) => {
      const rho = step * Math.sqrt(j + 1);
      const ang = (j + 1) * GOLDEN;
      const dir = [0, 1, 2].map((d) => Math.cos(rho) * c[d] + Math.sin(rho) * (Math.cos(ang) * u[d] + Math.sin(ang) * v[d]));
      m.pos = dir.map((x) => x * R);
    });
  });
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};

export default function Space3D({ data, tree, mode = 'space', onSelect, selectedId, colorOf, branchOf }) {
  const [wrap, size] = useSize();
  const pal = usePalette();
  const fg = useRef(null);
  const [hover, setHover] = useState(null);
  const [rotate, setRotate] = useState(false);
  const fitted = useRef(false);
  const byId = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data]);

  const graph = useMemo(() => {
    fitted.current = false;
    if (mode === 'space' || !tree) {
      const nodes = data.nodes.map((n) => ({ id: n.id, title: n.title, mem: n, color: colorOf(n), val: n.type === 'project' ? 9 : 1 + Math.sqrt(n.degree || 0) * 1.3, depth: n.type === 'project' ? 0 : n.type === 'hub' || n.type === 'goal' ? 1 : 2 }));
      const links = data.links.map((l) => ({ source: l.source.id || l.source, target: l.target.id || l.target, rel: l.rel }));
      return { nodes, links };
    }
    const items = treeItems(tree);
    if (mode === 'cone') placeCone(items[0]);
    else if (mode === 'galaxy') placeGalaxy(items);
    else placeGlobe(items);
    const memOf = (it) => (it.depth === 0 ? byId.get('PROJECT') : it.src.mem || it.src.hub || null);
    const nodes = items.map((it) => {
      const [x, y, z] = it.pos || [0, 0, 0];
      const mem = memOf(it);
      const star = mode === 'galaxy' && it.depth > 1; // galaxy notes are small stars along the arms
      return { id: it.id, title: it.title, mem, color: it.depth === 0 ? pal.memPlan : it.src.color || pal.memOther, val: it.depth === 0 ? 10 : it.depth === 1 ? 4.5 : star ? 0.5 + Math.sqrt(mem?.degree || 0) * 0.5 : 1 + Math.sqrt(mem?.degree || 0) * 1.1, depth: it.depth, x, y, z, fx: x, fy: y, fz: z };
    });
    const ids = new Set(nodes.map((n) => n.id));
    const memToItem = new Map(nodes.filter((n) => n.mem).map((n) => [n.mem.id, n.id]));
    let links;
    if (mode === 'cone') {
      links = items.filter((it) => it.parent).map((it) => ({ source: it.parent.id, target: it.id, rel: 'tree' }));
    } else {
      const spokes = items.filter((it) => it.depth === 1).map((it) => ({ source: items[0].id, target: it.id, rel: 'tree' }));
      const cross = data.links
        .filter((l) => l.rel !== 'part_of')
        .map((l) => ({ source: memToItem.get(l.source.id || l.source), target: memToItem.get(l.target.id || l.target), rel: l.rel }))
        .filter((l) => l.source && l.target && l.source !== l.target && ids.has(l.source) && ids.has(l.target));
      const parts = mode === 'galaxy' ? items.filter((it) => it.parent && it.depth > 1).map((it) => ({ source: it.parent.id, target: it.id, rel: 'tree' })) : [];
      links = [...spokes, ...parts, ...cross];
    }
    return { nodes, links };
  }, [data, tree, mode, colorOf, pal, byId]);

  const neighbours = useMemo(() => {
    const m = new Map();
    for (const l of graph.links) {
      const s = l.source.id || l.source;
      const t = l.target.id || l.target;
      if (!m.has(s)) m.set(s, new Set());
      if (!m.has(t)) m.set(t, new Set());
      m.get(s).add(t);
      m.get(t).add(s);
    }
    return m;
  }, [graph]);
  const selItem = graph.nodes.find((n) => n.mem && n.mem.id === selectedId)?.id;
  const focus = hover || selItem;
  const near = (id) => !focus || id === focus || neighbours.get(focus)?.has(id);

  // Frame the drawing once its layout is done: when the simulation settles, or shortly after mount for the fixed
  // layouts (their engine stops before the first positions are applied, so the box would be empty then).
  // The galaxy is a flat disc, so it is seen from above at an angle; the others from the front.
  const fit = useCallback(() => {
    const f = fg.current;
    if (!f || fitted.current) return;
    fitted.current = true;
    if (mode === 'galaxy') {
      f.cameraPosition({ x: 0, y: 620, z: 420 }, { x: 0, y: 0, z: 0 }, 0);
      f.camera().lookAt(0, 0, 0); // zoomToFit keeps the camera's facing, which the controls would only update next frame
    }
    f.zoomToFit(mode === 'space' ? 700 : 0, 40);
  }, [mode]);
  useEffect(() => {
    const f = fg.current;
    if (!f) return undefined;
    if (mode === 'space') {
      f.d3Force('charge')?.strength(-90).distanceMax(240);
      f.d3Force('link')?.distance((l) => (l.rel === 'part_of' ? 26 : 44));
      f.d3Force('pull', pullToCentre(0.03));
    }
    const t = setTimeout(fit, mode === 'space' ? 6000 : 300);
    return () => clearTimeout(t);
  }, [graph, mode, fit]);

  useEffect(() => {
    const c = fg.current?.controls?.();
    if (!c) return;
    c.autoRotate = rotate;
    c.autoRotateSpeed = 0.55;
  }, [rotate, graph]);

  const hoverNode = hover && graph.nodes.find((n) => n.id === hover);
  const [tipPos, setTipPos] = useState(null);

  return (
    <div
      ref={wrap}
      className="s3"
      onMouseMove={(e) => {
        if (!hover) return;
        const r = wrap.current.getBoundingClientRect();
        setTipPos({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height });
      }}
    >
      <ForceGraph3D
        key={mode}
        ref={fg}
        width={size.width}
        height={size.height}
        graphData={graph}
        backgroundColor={pal.bg}
        showNavInfo={false}
        controlType="orbit"
        enableNodeDrag={mode === 'space'}
        cooldownTicks={mode === 'space' ? 140 : 0}
        onEngineStop={mode === 'space' ? fit : undefined} // fixed layouts stop before their positions are applied
        warmupTicks={mode === 'space' ? 20 : 0}
        nodeRelSize={3.4}
        nodeVal={(n) => n.val}
        nodeResolution={18}
        nodeOpacity={0.94}
        nodeColor={(n) => (near(n.id) ? n.color : alpha(n.color, 0.18))}
        nodeLabel={() => ''}
        linkColor={(l) => {
          const s = l.source.id || l.source;
          const t = l.target.id || l.target;
          const on = focus && (s === focus || t === focus);
          if (on) return alpha(pal.strong, 0.85);
          if (l.rel === 'tree') return alpha(pal.ink3, focus ? 0.1 : 0.42);
          return alpha(pal.ink2, focus ? 0.06 : 0.22);
        }}
        linkOpacity={1}
        linkWidth={0}
        linkDirectionalParticles={(l) => (focus && ((l.source.id || l.source) === focus || (l.target.id || l.target) === focus) ? 2 : 0)}
        linkDirectionalParticleWidth={1.6}
        linkDirectionalParticleColor={() => pal.strong}
        onNodeHover={(n) => {
          setHover(n?.id || null);
          if (wrap.current) wrap.current.style.cursor = n ? 'pointer' : '';
        }}
        onNodeClick={(n) => {
          if (n.mem) onSelect(n.mem);
          const dist = 110;
          const ratio = 1 + dist / Math.max(1, Math.hypot(n.x, n.y, n.z));
          fg.current?.cameraPosition({ x: n.x * ratio, y: n.y * ratio + 10, z: n.z * ratio }, n, 900);
        }}
        onBackgroundClick={() => onSelect(null)}
      />
      <Labels fg={fg} nodes={graph.nodes} focus={focus} near={near} />
      <div className="s3-tools" role="toolbar" aria-label="3D view">
        <button onClick={() => fg.current?.zoomToFit(600, 40)} title="Fit to screen">
          <I name="screen-full" />
        </button>
        <button aria-pressed={rotate} onClick={() => setRotate((r) => !r)} title="Rotate slowly">
          <I name="sync" />
        </button>
      </div>
      <div className="s3-hint">Drag to orbit, scroll to zoom, right-drag to pan. Click a note to open it.</div>
      {hoverNode && tipPos && hoverNode.mem && <NodeTip node={hoverNode.mem} x={tipPos.x} y={tipPos.y} w={tipPos.w} h={tipPos.h} color={hoverNode.color} branch={branchOf?.(hoverNode.mem)?.title} />}
    </div>
  );
}

// Text labels, re-projected every frame and faded with depth. Labels are placed in order of importance (the focused
// note, the project, branches, then the best-connected notes) and one that would overlap a label already placed is
// hidden, so zooming in reveals more names instead of piling them up.
function Labels({ fg, nodes, focus, near }) {
  const ref = useRef(null);
  const shown = useMemo(() => [...nodes].sort((a, b) => (a.id === focus ? -1 : b.id === focus ? 1 : 0) || a.depth - b.depth || b.val - a.val), [nodes, focus]);
  const map = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  useEffect(() => {
    let raf = 0;
    const sizes = new WeakMap();
    const loop = () => {
      const g = fg.current;
      const box = ref.current;
      if (g && box && typeof g.graph2ScreenCoords === 'function') {
        const cam = g.camera?.();
        const tgt = g.controls?.()?.target || { x: 0, y: 0, z: 0 };
        if (cam) {
          const dx = tgt.x - cam.position.x;
          const dy = tgt.y - cam.position.y;
          const dz = tgt.z - cam.position.z;
          const dl = Math.hypot(dx, dy, dz) || 1;
          const placed = [];
          for (const el of box.children) {
            const n = map.get(el.dataset.id);
            if (!n || n.x === undefined) continue;
            const depth = ((n.x - cam.position.x) * dx + (n.y - cam.position.y) * dy + (n.z - cam.position.z) * dz) / dl;
            if (depth <= 1) {
              el.style.opacity = '0';
              continue;
            }
            const p = g.graph2ScreenCoords(n.x, n.y, n.z);
            let sz = sizes.get(el);
            if (!sz) {
              const t = el.firstChild;
              sz = [t.offsetWidth, t.offsetHeight, t.offsetTop];
              sizes.set(el, sz);
            }
            const r = [p.x - sz[0] / 2, p.y + sz[2], sz[0], sz[1]];
            const hit = el.dataset.on !== '1' && placed.some((q) => r[0] < q[0] + q[2] + 6 && r[0] + r[2] + 6 > q[0] && r[1] < q[1] + q[3] + 2 && r[1] + r[3] + 2 > q[1]);
            el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
            if (hit) {
              el.style.opacity = '0';
              continue;
            }
            placed.push(r);
            const fade = Math.min(1, Math.max(0, (depth - dl * 0.55) / (dl * 1.1)));
            el.style.opacity = String((1 - fade * 0.75) * (el.dataset.dim === '1' ? 0.3 : 1));
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [fg, map]);
  return (
    <div className="s3-labels" ref={ref} aria-hidden="true">
      {shown.map((n) => (
        <div key={n.id} data-id={n.id} data-on={n.id === focus ? '1' : '0'} data-dim={near(n.id) ? '0' : '1'} className={`s3-label d${Math.min(n.depth, 2)} ${n.id === focus ? 'on' : ''}`}>
          <span>{n.title.length > 38 ? `${n.title.slice(0, 37)}…` : n.title}</span>
        </div>
      ))}
    </div>
  );
}

// Pulls every node gently towards the middle; notes without links five times as hard, so they stay near the rest
// instead of being pushed out to the edge of the scene by the others' repulsion.
function pullToCentre(strength) {
  let nodes = [];
  const force = (alpha) => {
    for (const n of nodes) {
      const k = (n.mem?.degree ? strength : strength * 5) * alpha;
      n.vx -= n.x * k;
      n.vy -= n.y * k;
      if (n.z !== undefined) n.vz -= n.z * k;
    }
  };
  force.initialize = (ns) => {
    nodes = ns;
  };
  return force;
}
