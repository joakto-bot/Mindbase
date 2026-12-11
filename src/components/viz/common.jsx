// Shared viz helpers: read theme colours from CSS so canvas/SVG follow light and dark mode.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { I } from '../../workbench/parts.jsx';

// #rrggbb -> rgba() with the given alpha (canvas and WebGL cannot use color-mix).
export function alpha(color, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(color || '').trim());
  if (!m) return color;
  const v = parseInt(m[1], 16);
  return `rgba(${v >> 16}, ${(v >> 8) & 255}, ${v & 255}, ${a})`;
}

// Pan and zoom an SVG layer with the wheel and drag. Writes the transform straight to the <g>, so zooming does not
// re-render React. Returns { reset(), to(x, y, k), fit() }: (x, y) is the point to centre, in layer coordinates;
// fit() scales the whole drawing into view (never above maxK), so long labels at the edges are not cut off.
export function useZoom(svgRef, gRef, { min = 0.3, max = 6, deps = [] } = {}) {
  const zoom = useRef(null);
  useEffect(() => {
    const svg = svgRef.current;
    const g = gRef.current;
    if (!svg || !g) return undefined;
    const z = d3
      .zoom()
      .scaleExtent([min, max])
      .filter((e) => (e.type === 'wheel' || !e.button) && !e.target.closest?.('[data-nozoom]'))
      .on('zoom', (e) => g.setAttribute('transform', e.transform.toString()));
    zoom.current = z;
    const sel = d3.select(svg).call(z).on('dblclick.zoom', null);
    return () => sel.on('.zoom', null);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  const reset = useCallback(() => {
    if (svgRef.current && zoom.current) d3.select(svgRef.current).transition().duration(450).call(zoom.current.transform, d3.zoomIdentity);
  }, [svgRef]);
  const to = useCallback(
    (x, y, k) => {
      const el = svgRef.current;
      if (!el || !zoom.current) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      d3.select(el).transition().duration(650).call(zoom.current.transform, d3.zoomIdentity.translate(w / 2 - x * k, h / 2 - y * k).scale(k));
    },
    [svgRef],
  );
  const fit = useCallback(
    ({ pad = 24, maxK = 1, animate = true } = {}) => {
      const el = svgRef.current;
      const g = gRef.current;
      if (!el || !g || !zoom.current) return;
      const b = g.getBBox();
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!b.width || !b.height || !w || !h) return;
      const [lo, hi] = zoom.current.scaleExtent();
      const k = Math.max(lo, Math.min(maxK, hi, (w - 2 * pad) / b.width, (h - 2 * pad) / b.height));
      const t = d3.zoomIdentity.translate(w / 2 - k * (b.x + b.width / 2), h / 2 - k * (b.y + b.height / 2)).scale(k);
      const sel = d3.select(el);
      (animate ? sel.transition().duration(450) : sel).call(zoom.current.transform, t);
    },
    [svgRef, gRef],
  );
  return useMemo(() => ({ reset, to, fit }), [reset, to, fit]);
}

// Fit the drawing into view whenever its layout or the canvas size changes (deps), without animation.
export function useFit(zoom, deps) {
  useEffect(() => {
    zoom.fit({ animate: false });
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

// The corner button that brings the whole drawing back into view.
export function ZoomTools({ onReset }) {
  return (
    <div className="viz-tools" role="toolbar" aria-label="Zoom" data-nozoom>
      <button onClick={onReset} title="Fit the drawing to the view">
        <I name="screen-full" />
      </button>
    </div>
  );
}

// Rough rendered width of a label, for layout before the text exists (UI font, average glyph width).
export const textWidth = (s, px = 11.5, bold = false) => String(s || '').length * px * (bold ? 0.6 : 0.55);

// Radial tree with one band per level of labels: first-level labels radiate outward from the first ring and the
// second ring starts only after the longest of them, so the two levels of labels never cross. Deeper levels follow
// at a fixed step. Mutates and returns the d3 hierarchy with x = angle and y = radius; rings lists the radii.
export function radialLayout(root, { r1 = 86, band = 110, step = 96, sep = 1.7 } = {}) {
  const r2 = r1 + band + 34;
  const rad = (k) => (k === 0 ? 0 : k === 1 ? r1 : r2 + (k - 2) * step);
  d3
    .tree()
    .size([2 * Math.PI, 1])
    .separation((a, b) => (a.parent === b.parent ? 1 : sep) / Math.max(1, a.depth))(root);
  root.each((d) => {
    d.y = rad(d.depth);
  });
  return { root, rings: d3.range(1, (root.height || 1) + 1).map(rad) };
}

// Label of a radial-tree node: reads outward, flipped on the left half so it is never upside down.
export function RadialLabel({ d, r, children, ...rest }) {
  const flip = d.x >= Math.PI;
  return (
    <text transform={flip ? 'rotate(180)' : undefined} x={flip ? -(r + 6) : r + 6} dy="0.32em" textAnchor={flip ? 'end' : 'start'} {...rest}>
      {children}
    </text>
  );
}

// Hover tip positioned inside a wrapper element.
export function useTip(wrapRef) {
  const [tip, setTip] = useState(null);
  const show = useCallback(
    (e, payload) => {
      const r = wrapRef.current?.getBoundingClientRect();
      if (!r) return;
      setTip({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, ...payload });
    },
    [wrapRef],
  );
  const hide = useCallback(() => setTip(null), []);
  return [tip, show, hide];
}

export const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

// Break a title into at most maxLines lines of about maxChars; the last line ends with … when text is left over.
export function wrapLines(text, maxChars, maxLines = 2) {
  const lines = [''];
  for (const w of String(text || '').trim().split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (!last || `${last} ${w}`.length <= maxChars) lines[lines.length - 1] = last ? `${last} ${w}` : w;
    else lines.push(w);
  }
  const kept = lines.slice(0, maxLines).map((l) => clip(l, maxChars));
  if (lines.length > maxLines) kept[maxLines - 1] = `${clip(kept[maxLines - 1], maxChars - 1).replace(/…$/, '')}…`;
  return kept.filter(Boolean);
}

export const GROUPS = [
  { id: 'plan', label: 'Plan and goals', varName: '--g-plan' },
  { id: 'knowledge', label: 'Project knowledge', varName: '--g-knowledge' },
  { id: 'claude', label: 'Claude memory', varName: '--g-claude' },
  { id: 'missing', label: 'Missing notes', varName: '--g-missing' },
];

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function palette() {
  return {
    plan: cssVar('--g-plan'),
    knowledge: cssVar('--g-knowledge'),
    claude: cssVar('--g-claude'),
    missing: cssVar('--g-missing'),
    ink: cssVar('--ink'),
    ink2: cssVar('--ink-2'),
    ink3: cssVar('--ink-3'),
    surface: cssVar('--surface-chart'),
    line: cssVar('--line-strong'),
    grid: cssVar('--grid'),
    axis: cssVar('--axis'),
    good: cssVar('--s-good'),
    warn: cssVar('--s-warn'),
    bad: cssVar('--s-bad'),
    todo: cssVar('--s-todo'),
    accent: cssVar('--accent'),
    bg: cssVar('--wb-bg'),
    strong: cssVar('--wb-fg-strong'),
    // memory spaces (see viz/model.js): eight slots plus neutrals
    mem: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => cssVar(`--mem-${i}`)),
    memPlan: cssVar('--mem-plan'),
    memResearch: cssVar('--mem-research'),
    memClaude: cssVar('--mem-claude'),
    memOther: cssVar('--mem-other'),
  };
}

// Re-read the palette when the theme attribute changes.
export function usePalette() {
  const [p, setP] = useState(palette);
  useEffect(() => {
    const mo = new MutationObserver(() => setP(palette()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-style'] });
    return () => mo.disconnect();
  }, []);
  return p;
}

export function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.floor(e.contentRect.width), height: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

export const SHAPES = {
  project: 'ring',
  goal: 'diamond',
  decision: 'square',
  research: 'triangle',
  problem: 'triangle-down',
  index: 'square-outline',
  missing: 'dashed',
};
export const shapeOf = (type) => SHAPES[type] || 'circle';

export const SHAPE_LABELS = [
  ['ring', 'project'],
  ['diamond', 'goal'],
  ['square', 'decision'],
  ['triangle', 'research'],
  ['triangle-down', 'problem'],
  ['circle', 'note and others'],
  ['dashed', 'missing'],
];

// Draw a node mark on a 2D canvas context.
export function drawShape(ctx, shape, x, y, r, fill, ring, scale = 1) {
  const px = 1 / scale; // keep strokes a constant screen width at any zoom
  ctx.beginPath();
  switch (shape) {
    case 'diamond':
      ctx.moveTo(x, y - r * 1.25);
      ctx.lineTo(x + r * 1.25, y);
      ctx.lineTo(x, y + r * 1.25);
      ctx.lineTo(x - r * 1.25, y);
      ctx.closePath();
      break;
    case 'square':
    case 'square-outline':
      ctx.rect(x - r, y - r, r * 2, r * 2);
      break;
    case 'triangle':
      ctx.moveTo(x, y - r * 1.3);
      ctx.lineTo(x + r * 1.2, y + r * 0.9);
      ctx.lineTo(x - r * 1.2, y + r * 0.9);
      ctx.closePath();
      break;
    case 'triangle-down':
      ctx.moveTo(x, y + r * 1.3);
      ctx.lineTo(x + r * 1.2, y - r * 0.9);
      ctx.lineTo(x - r * 1.2, y - r * 0.9);
      ctx.closePath();
      break;
    default:
      ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  if (shape === 'dashed' || shape === 'square-outline') {
    ctx.setLineDash(shape === 'dashed' ? [2 * px, 2 * px] : []);
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.5 * px;
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = ring; // 2px surface ring separates overlapping marks
  ctx.lineWidth = 2 * px;
  ctx.stroke();
  if (shape === 'ring') {
    ctx.beginPath();
    ctx.arc(x, y, r + 4, 0, Math.PI * 2);
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.5 * px;
    ctx.stroke();
  }
}

export function ShapeIcon({ shape, color }) {
  const s = 12;
  const c = s / 2;
  const common = { fill: shape === 'dashed' || shape === 'square-outline' ? 'none' : color, stroke: color, strokeWidth: 1.5 };
  let el;
  if (shape === 'diamond') el = <path d={`M${c} 1 L${s - 1} ${c} L${c} ${s - 1} L1 ${c} Z`} {...common} />;
  else if (shape === 'square' || shape === 'square-outline') el = <rect x="2" y="2" width="8" height="8" {...common} />;
  else if (shape === 'triangle') el = <path d={`M${c} 1 L${s - 1} ${s - 2} L1 ${s - 2} Z`} {...common} />;
  else if (shape === 'triangle-down') el = <path d={`M${c} ${s - 1} L${s - 1} 2 L1 2 Z`} {...common} />;
  else if (shape === 'ring') el = (
      <>
        <circle cx={c} cy={c} r="3" fill={color} />
        <circle cx={c} cy={c} r="5" fill="none" stroke={color} strokeWidth="1.2" />
      </>
    );
  else el = <circle cx={c} cy={c} r="4" {...common} strokeDasharray={shape === 'dashed' ? '2 2' : undefined} />;
  return (
    <svg width={s} height={s} aria-hidden="true">
      {el}
    </svg>
  );
}

export function nodeRadius(n) {
  if (n.type === 'project') return 9;
  return 4 + Math.min(Math.sqrt(n.degree || 0) * 1.8, 8);
}
