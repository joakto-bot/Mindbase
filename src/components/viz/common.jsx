// Shared viz helpers: read theme colours from CSS so canvas/SVG follow light and dark mode.
import { useEffect, useRef, useState } from 'react';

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
