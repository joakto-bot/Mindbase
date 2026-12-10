// Mind map of the project memory, in the style of MindNode: the project in the centre, coloured branches that
// taper from the root, notes as underlined labels. The map IS the memory: every node is a note in memory/ (or a goal
// or task in PROJECT.md), so what you add, rename, move or archive here is what Claude reads through memory_* tools,
// and what Claude writes appears here on the next refresh.
//   Branches: Goals (PROJECT.md), one per memory space (a "hub" note can name it), Research, Claude memory.
//   Nesting: a note with the relation part_of [[Other note]] hangs under that note (or under a goal).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { useStore } from '../../lib/store.jsx';
import { useWB } from '../../workbench/wb.jsx';
import { I, useContextMenu } from '../../workbench/parts.jsx';
import { useSize } from './common.jsx';
import '../../styles/mindmap.css';

const PALETTE = ['#5b8def', '#f2994a', '#3ccf91', '#b57cf6', '#f6c343', '#f25f8c', '#2bc4cf', '#8c9cff', '#e8735a', '#7bc96f'];
const TYPE_ICON = { decision: 'law', knowledge: 'book', problem: 'bug', idea: 'lightbulb', resource: 'link', person: 'person', preference: 'heart', research: 'beaker', session: 'comment-discussion', hub: 'circle-large-outline', note: 'note', goal: 'target', 'claude memory': 'sparkle', feedback: 'feedback', project: 'project', user: 'account', reference: 'link-external' };
const STATUS_ICON = { done: 'pass-filled', doing: 'sync', blocked: 'error', todo: 'circle-large-outline' };
const SPACE_ICON = { general: 'library', product: 'package', tech: 'code', design: 'symbol-color', business: 'briefcase' };
const HELP = 'Tab: add child · Enter: add sibling · F2: rename · Del: archive · Space: fold · drag a note onto another to move it';

const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;
const titleCase = (s) => String(s).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const spaceSlug = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'general';
const stripLinks = (s) => String(s).replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, '$1');
const editableNote = (n) => n?.kind === 'note' && n.mem?.id?.startsWith('knowledge:');

// ---------- tree ----------

function buildTree(data, plan, project) {
  const root = { id: 'root', kind: 'root', title: plan?.title || project.name, sub: stripLinks(plan?.mainGoal || '').split('\n')[0], children: [] };
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const parentOf = new Map();
  for (const l of data.links) {
    if (l.rel !== 'part_of') continue;
    parentOf.set(l.source.id || l.source, l.target.id || l.target);
  }

  // Goals branch from PROJECT.md (always there, so goals can be added from the map)
  const goals = { id: 'b:goals', kind: 'branch', role: 'goals', title: 'Goals', icon: 'target', children: [] };
  const items = new Map();
  for (const g of plan?.goals || []) {
    const it = { id: `goal:${g.line}`, kind: 'goal', title: stripLinks(g.text), status: g.status, line: g.line, mem: byId.get(`goal:${g.line}`), progress: { done: g.tasks.filter((t) => t.status === 'done').length, total: g.tasks.length }, children: [] };
    it.children = g.tasks.map((t) => ({ id: `task:${t.line}`, kind: 'task', title: stripLinks(t.text), status: t.status, line: t.line, children: [] }));
    items.set(it.id, it);
    goals.children.push(it);
  }
  for (const t of plan?.tasks || []) goals.children.push({ id: `task:${t.line}`, kind: 'task', title: stripLinks(t.text), status: t.status, line: t.line, children: [] });

  const spaces = new Map();
  const research = { id: 'b:research', kind: 'branch', role: 'research', title: 'Research', icon: 'beaker', children: [] };
  const claude = { id: 'b:claude', kind: 'branch', role: 'claude', title: 'Claude memory', icon: 'sparkle', children: [] };
  const spaceBranch = (sp) => {
    if (!spaces.has(sp)) spaces.set(sp, { id: `space:${sp}`, kind: 'branch', role: 'space', space: sp, title: titleCase(sp), icon: SPACE_ICON[sp] || 'tag', children: [] });
    return spaces.get(sp);
  };
  const notes = data.nodes.filter((n) => (n.group === 'knowledge' || n.group === 'claude') && !n.generated && n.type !== 'index').sort((a, b) => String(a.created).localeCompare(String(b.created)));
  // a hub note hanging off the project names its space's branch
  for (const n of notes) {
    if (n.group !== 'knowledge' || n.id.startsWith('research:') || n.type !== 'hub') continue;
    const p = parentOf.get(n.id);
    if (p && p !== 'PROJECT') continue;
    const b = spaceBranch(n.space || 'general');
    if (b.hub) continue;
    b.hub = n;
    b.mem = n;
    b.title = n.title;
    items.set(n.id, b);
  }
  for (const n of notes) {
    if (items.has(n.id)) continue;
    items.set(n.id, { id: n.id, kind: 'note', title: n.title, type: n.type, mem: n, children: [] });
  }
  const homeOf = (n) => (n.group === 'claude' ? claude : n.id.startsWith('research:') ? research : spaceBranch(n.space || 'general'));
  const hasCycle = (id) => {
    const seen = new Set([id]);
    let cur = parentOf.get(id);
    for (let i = 0; cur && i < 64; i++) {
      if (seen.has(cur)) return true;
      seen.add(cur);
      cur = parentOf.get(cur);
    }
    return false;
  };
  for (const n of notes) {
    const it = items.get(n.id);
    if (it.kind === 'branch') continue;
    const p = parentOf.get(n.id);
    const parent = p && items.get(p);
    if (parent && parent !== it && !hasCycle(n.id)) parent.children.push(it);
    else homeOf(n).children.push(it);
  }

  const sp = [...spaces.values()].sort((a, b) => (a.space === 'general' ? -1 : b.space === 'general' ? 1 : a.title.localeCompare(b.title)));
  root.children = [goals, ...sp, ...(research.children.length ? [research] : []), ...(claude.children.length ? [claude] : [])];

  // colours: Goals first, every other branch a stable colour from its id
  const used = new Set([0]);
  goals.color = PALETTE[0];
  for (const b of root.children.slice(1)) {
    let i = 1 + (hash(b.id) % (PALETTE.length - 1));
    for (let k = 0; used.has(i) && k < PALETTE.length; k++) i = 1 + (i % (PALETTE.length - 1));
    used.add(i);
    b.color = PALETTE[i];
  }
  const paint = (n, color, parent) => {
    n.color = n.color || color;
    n.parent = parent;
    for (const c of n.children) paint(c, n.color, n);
  };
  for (const b of root.children) paint(b, b.color, root);
  root.parent = null;
  return root;
}

// ---------- measuring and layout ----------

const FONT = () => getComputedStyle(document.body).fontFamily || 'Segoe UI, sans-serif';
let ctx = null;
const widthCache = new Map();
function textWidth(text, font) {
  const k = `${font}|${text}`;
  if (widthCache.has(k)) return widthCache.get(k);
  ctx = ctx || document.createElement('canvas').getContext('2d');
  ctx.font = font;
  const w = ctx.measureText(text).width;
  if (widthCache.size > 5000) widthCache.clear();
  widthCache.set(k, w);
  return w;
}
function fit(text, font, max) {
  if (textWidth(text, font) <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(`${text.slice(0, mid)}…`, font) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}…`;
}

const fontFor = (n, fam) => (n.kind === 'root' ? `650 19px ${fam}` : n.depth === 1 ? `600 14.5px ${fam}` : n.depth === 2 ? `500 13.5px ${fam}` : `400 13px ${fam}`);
const HG = (depth) => (depth === 0 ? 70 : depth === 1 ? 46 : 34);
const VG = (depth) => (depth === 1 ? 26 : depth === 2 ? 10 : 6);
// stroke width at the start and end of the connector into a node of this depth
const STROKE = (depth) => (depth === 1 ? [11, 6] : depth === 2 ? [3.6, 2.6] : depth === 3 ? [2.6, 2] : [2, 1.6]);

function measure(n, fam) {
  const font = fontFor(n, fam);
  n.font = font;
  if (n.kind === 'root') {
    n.label = fit(n.title, font, 320);
    const subFont = `400 12.5px ${fam}`;
    n.subLabel = n.sub ? fit(n.sub, subFont, 320) : '';
    n.w = Math.max(170, Math.max(textWidth(n.label, font), n.subLabel ? textWidth(n.subLabel, subFont) : 0) + 44);
    n.h = n.subLabel ? 68 : 50;
    return;
  }
  const max = n.depth === 1 ? 220 : 250;
  n.label = fit(n.title || ' ', font, max);
  const tw = textWidth(n.label, font);
  if (n.depth === 1) {
    // border 2+2, padding 14+14, icon 16, gap 8, text, gap 8 + badge (padding 7+7)
    const badge = n.children.length ? 8 + 14 + textWidth(String(n.children.length), `600 11px ${fam}`) : 0;
    n.w = Math.ceil(4 + 28 + 16 + 8 + tw + badge + 4);
    n.h = 38;
  } else {
    const extra = (n.mem?.pinned ? 19 : 0) + (n.kind === 'goal' && n.progress?.total ? 6 + 12 + textWidth(`${n.progress.done}/${n.progress.total}`, `600 11px ${fam}`) : 0);
    // padding 2+5, icon 16, gap 6, text, extras
    n.w = Math.ceil(7 + 16 + 6 + tw + extra + 4);
    n.h = n.depth === 2 ? 30 : 27;
  }
}

function layout(root, isFolded, editingId, draft, fam) {
  const all = [];
  const prep = (n, depth, side) => {
    n.depth = depth;
    n.side = side;
    const kids = [...n.children];
    if (draft && draft.parentId === n.id) kids.push({ id: '__draft', kind: 'draft', title: draft.title || ' ', color: n.color, children: [], parent: n });
    n.vis = isFolded(n) && !(draft && draft.parentId === n.id) ? [] : kids;
    measure(n, fam);
    if (n.id === editingId || n.kind === 'draft') n.w = Math.max(n.w, 200);
    all.push(n);
    n.weight = 1;
    for (const c of n.vis) {
      prep(c, depth + 1, side);
      n.weight += c.weight;
    }
  };
  root.depth = 0;
  root.side = 0;
  measure(root, fam);
  all.push(root);
  const l1 = [...root.children];
  if (draft && draft.parentId === 'root') l1.push({ id: '__draft', kind: 'draft', title: draft.title || ' ', color: PALETTE[(l1.length + 3) % PALETTE.length], children: [], parent: root });
  root.vis = l1;
  // balance the two sides by size, keeping the order (first half right, MindNode-style)
  for (const b of l1) prep(b, 1, 1);
  const total = l1.reduce((s, b) => s + b.weight, 0);
  let acc = 0;
  const right = [];
  const left = [];
  for (const b of l1) {
    if (acc < total / 2 || right.length === 0) {
      right.push(b);
      acc += b.weight;
    } else left.push(b);
  }
  const setSide = (n, s) => {
    n.side = s;
    for (const c of n.vis) setSide(c, s);
  };
  for (const b of left) setSide(b, -1);
  left.reverse(); // read top-down on both sides when going clockwise

  const shift = (n, dy) => {
    n.y += dy;
    for (const c of n.vis) shift(c, dy);
  };
  const place = (n, x, top) => {
    n.x = x;
    const kids = n.vis;
    if (!kids.length) {
      n.y = top + n.h / 2;
      return n.h;
    }
    const cx = x + n.side * (n.w + HG(n.depth));
    let y = top;
    kids.forEach((c, i) => {
      y += place(c, cx, y) + (i < kids.length - 1 ? VG(c.depth) : 0);
    });
    let block = y - top;
    if (block < n.h) {
      for (const c of kids) shift(c, (n.h - block) / 2);
      block = n.h;
    }
    n.y = (kids[0].y + kids[kids.length - 1].y) / 2;
    return block;
  };
  for (const [list, s] of [
    [right, 1],
    [left, -1],
  ]) {
    const heights = [];
    let tot = 0;
    // measure first by placing at 0, then centre around the root
    list.forEach((b, i) => {
      const h = place(b, s * (root.w / 2 + HG(0)), tot);
      heights.push(h);
      tot += h + (i < list.length - 1 ? VG(1) : 0);
    });
    for (const b of list) shift(b, -tot / 2);
  }
  root.x = 0;
  root.y = 0;
  for (const n of all) {
    n.left = n.kind === 'root' ? -n.w / 2 : n.side > 0 ? n.x : n.x - n.w;
    n.top = n.y - n.h / 2;
  }
  return all;
}

const outAnchor = (n) => (n.kind === 'root' ? [0, 0] : n.depth === 1 ? [n.x + n.side * (n.w - 6), n.y] : [n.x + n.side * n.w, n.y + n.h / 2 - 2]);
const inAnchor = (n) => (n.depth === 1 ? [n.x + n.side * 6, n.y] : [n.x, n.y + n.h / 2 - 2]);

// A filled ribbon along a cubic Bézier whose width goes from w0 to w1: the tapered MindNode branch.
const STEPS = 22;
function ribbon([x0, y0], [x1, y1], w0, w1) {
  const dx = (x1 - x0) * 0.58;
  const c1 = [x0 + dx, y0];
  const c2 = [x1 - dx, y1];
  const up = [];
  const lo = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const u = 1 - t;
    const px = u * u * u * x0 + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * x1;
    const py = u * u * u * y0 + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * y1;
    const tx = 3 * u * u * (c1[0] - x0) + 6 * u * t * (c2[0] - c1[0]) + 3 * t * t * (x1 - c2[0]);
    const ty = 3 * u * u * (c1[1] - y0) + 6 * u * t * (c2[1] - c1[1]) + 3 * t * t * (y1 - c2[1]);
    const len = Math.hypot(tx, ty) || 1;
    const hw = (w0 + (w1 - w0) * t * t * (3 - 2 * t)) / 2;
    up.push([px - (ty / len) * hw, py + (tx / len) * hw]);
    lo.push([px + (ty / len) * hw, py - (tx / len) * hw]);
  }
  const f = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  return `M ${up.map(f).join(' L ')} L ${lo.reverse().map(f).join(' L ')} Z`;
}

// ---------- component ----------

export default function MindMap({ data, plan, project, onSelect, selectedId, onChanged }) {
  const { toast } = useStore();
  const wb = useWB();
  const [wrap, size] = useSize();
  const [openMenu, menuEl] = useContextMenu();
  const store = `mm:${project.id}`;
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(store) || '{}');
    } catch {
      return {};
    }
  }, [store]);
  const [folds, setFolds] = useState(() => saved.folds || {});
  const [view, setView] = useState(() => saved.view || null);
  const [sel, setSel] = useState(null);
  const [editing, setEditing] = useState(null); // node id being renamed
  const [draft, setDraft] = useState(null); // { parentId, title }
  const [hover, setHover] = useState(null);
  const [drag, setDrag] = useState(null); // { id, x, y, target }
  const [showLinks, setShowLinks] = useState(() => !!saved.links);
  const [focus, setFocus] = useState(() => !!saved.focus);
  const [pending, setPending] = useState(null); // id to select once it appears after a write
  const box = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const fam = useMemo(FONT, []);

  useEffect(() => {
    localStorage.setItem(store, JSON.stringify({ folds, view, links: showLinks, focus }));
  }, [store, folds, view, showLinks, focus]);

  const tree = useMemo(() => buildTree(data, plan, project), [data, plan, project]);
  const isFolded = useCallback((n) => (folds[n.id] !== undefined ? folds[n.id] : n.depth >= 2 && n.children.length > 0 && n.kind !== 'goal'), [folds]);
  const nodes = useMemo(() => layout(tree, isFolded, editing, draft, fam), [tree, isFolded, editing, draft, fam]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  // keep the selection in step with the reader and with notes that appear after a write
  useEffect(() => {
    if (selectedId && byId.has(selectedId)) setSel(selectedId);
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pending && byId.has(pending)) {
      setSel(pending);
      setPending(null);
    }
  }, [pending, byId]);

  // ---------- view: pan, zoom, fit ----------
  const bounds = useMemo(() => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const n of nodes) {
      x0 = Math.min(x0, n.left);
      y0 = Math.min(y0, n.top);
      x1 = Math.max(x1, n.left + n.w);
      y1 = Math.max(y1, n.top + n.h);
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  }, [nodes]);
  const fitView = useCallback(() => {
    const W = box.current?.clientWidth || size.width;
    const H = box.current?.clientHeight || size.height;
    // never shrink below readable text: a big map is panned (or seen whole in the minimap) instead
    const k = Math.min(1.1, Math.max(0.7, Math.min((W - 80) / (bounds.w + 40), (H - 80) / (bounds.h + 40))));
    const small = bounds.w * k <= W - 40;
    setView({ k, x: W / 2 - (small ? bounds.x0 + bounds.w / 2 : 0) * k, y: H / 2 - (bounds.y0 + bounds.h / 2) * k });
  }, [bounds, size]);
  const fitted = useRef(!!saved.view);
  useLayoutEffect(() => {
    if (!fitted.current && (box.current?.clientWidth || 0) > 100 && nodes.length) {
      fitted.current = true;
      fitView();
    }
  }, [size, nodes.length, fitView]);
  const v = view || { k: 1, x: size.width / 2, y: size.height / 2 };

  const zoomAt = useCallback((factor, cx, cy) => {
    setView((cur) => {
      const c = cur || viewRef.current || { k: 1, x: 0, y: 0 };
      const k = Math.min(2.5, Math.max(0.15, c.k * factor));
      const f = k / c.k;
      return { k, x: cx - (cx - c.x) * f, y: cy - (cy - c.y) * f };
    });
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
      else setView((c) => ({ ...(c || viewRef.current), x: (c || viewRef.current).x - e.deltaX }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);
  const reveal = useCallback(
    (n) => {
      if (!n) return;
      const c = viewRef.current || v;
      const sx = n.left * c.k + c.x;
      const sy = n.top * c.k + c.y;
      const pad = 60;
      let dx = 0;
      let dy = 0;
      if (sx < pad) dx = pad - sx;
      else if (sx + n.w * c.k > size.width - pad) dx = size.width - pad - (sx + n.w * c.k);
      if (sy < pad) dy = pad - sy;
      else if (sy + n.h * c.k > size.height - pad) dy = size.height - pad - (sy + n.h * c.k);
      if (dx || dy) setView({ ...c, x: c.x + dx, y: c.y + dy });
    },
    [size, v],
  );

  // ---------- writes: everything goes to memory/ or PROJECT.md ----------
  const base = `/api/projects/${project.id}`;
  const done = (msg) => {
    if (msg) toast(msg, 'good');
    onChanged?.();
  };
  const fail = (e) => toast(e.message, 'error');
  const noteRef = (n) => n.mem?.title || n.title;

  const create = async (parent, title) => {
    title = title.trim();
    if (!title) return;
    try {
      if (parent.kind === 'root') {
        const space = spaceSlug(title);
        const r = await api.post(`${base}/memory/note`, { title, type: 'hub', space, body: `Overview of ${title}. Detailed notes hang under it with part_of.`, relations: [{ type: 'part_of', target: 'PROJECT' }] });
        if (r.created === false) return toast(r.reason, 'error');
        setPending(`space:${r.note?.space || space}`);
      } else if (parent.role === 'goals') {
        await api.post(`${base}/plan/item`, { kind: 'goal', text: title });
      } else if (parent.kind === 'goal') {
        await api.post(`${base}/plan/item`, { kind: 'subtask', text: title, goalLine: parent.line });
      } else if (parent.role === 'research' || parent.role === 'claude' || parent.kind === 'task' || (parent.kind === 'note' && !editableNote(parent))) {
        return toast('This branch is written by Claude. Add notes to a space branch, a goal or one of your notes.', 'error');
      } else {
        const space = parent.kind === 'branch' ? parent.space : parent.mem?.space || 'general';
        const target = parent.kind === 'branch' ? parent.hub?.title || 'PROJECT' : noteRef(parent);
        const r = await api.post(`${base}/memory/note`, { title, type: 'knowledge', space, body: '', relations: [{ type: 'part_of', target }] });
        if (r.created === false) return toast(r.reason, 'error');
        if (r.note?.path) setPending(`knowledge:${String(r.note.path).replace(/\\/g, '/')}`);
      }
      setFolds((f) => ({ ...f, [parent.id]: false }));
      done();
    } catch (e) {
      fail(e);
    }
  };
  const rename = async (n, title) => {
    title = title.trim();
    if (!title || title === n.title) return;
    try {
      if (editableNote(n) || (n.kind === 'branch' && n.hub)) {
        await api.post(`${base}/memory/note`, { ref: noteRef(n), patch: { title } });
      } else if (n.kind === 'branch' && n.role === 'space') {
        // a plain space branch gets a hub note carrying its new name
        const r = await api.post(`${base}/memory/note`, { title, type: 'hub', space: n.space, body: `Overview of ${title}.`, relations: [{ type: 'part_of', target: 'PROJECT' }] });
        if (r.created === false) return toast(r.reason, 'error');
      } else if (n.kind === 'root') {
        return toast('Rename the project in PROJECT.md (its first heading).', 'error');
      } else return toast(n.kind === 'goal' || n.kind === 'task' ? 'Rename goals and tasks in the Plan.' : 'This node cannot be renamed here.', 'error');
      done();
    } catch (e) {
      fail(e);
    }
  };
  const archive = async (n) => {
    if (!editableNote(n) && !(n.kind === 'branch' && n.hub)) return toast('Only your memory notes can be archived from the map.', 'error');
    try {
      await api.post(`${base}/memory/note`, { ref: noteRef(n), patch: { status: 'archived' } });
      setSel(n.parent?.id || null);
      done(`Archived “${n.title}”. Show it again with the “outdated” filter.`);
    } catch (e) {
      fail(e);
    }
  };
  const togglePin = async (n) => {
    try {
      await api.post(`${base}/memory/note`, { ref: noteRef(n), patch: { pinned: !n.mem?.pinned } });
      done(n.mem?.pinned ? 'Unpinned.' : 'Pinned: Claude gets this note in every brief.');
    } catch (e) {
      fail(e);
    }
  };
  const isInside = (n, maybeParent) => {
    for (let c = n; c; c = c.parent) if (c === maybeParent) return true;
    return false;
  };
  const canDrop = (src, dst) => !!(src && dst && src !== dst && editableNote(src) && !isInside(dst, src) && (dst.kind === 'root' || dst.kind === 'goal' || (dst.kind === 'branch' && dst.role === 'space') || editableNote(dst)) && src.parent !== dst);
  const move = async (src, dst) => {
    if (!canDrop(src, dst)) return;
    let patch;
    if (dst.kind === 'root') patch = { space: 'general', relations: [{ type: 'part_of', target: 'PROJECT' }] };
    else if (dst.kind === 'branch') patch = { space: dst.space, relations: [{ type: 'part_of', target: dst.hub?.title || 'PROJECT' }] };
    else if (dst.kind === 'goal') patch = { relations: [{ type: 'part_of', target: dst.title }] };
    else patch = { space: dst.mem?.space || 'general', relations: [{ type: 'part_of', target: noteRef(dst) }] };
    try {
      await api.post(`${base}/memory/note`, { ref: noteRef(src), patch: { ...patch, unlink: [{ type: 'part_of', target: '*' }] } });
      setFolds((f) => ({ ...f, [dst.id]: false }));
      setPending(src.id);
      done(`Moved “${src.title}” under “${dst.title}”.`);
    } catch (e) {
      fail(e);
    }
  };
  const askClaude = (n, how) => {
    const where = n.kind === 'root' ? 'the whole project memory' : `the mind map branch “${n.title}”`;
    const space = n.kind === 'branch' ? n.space : n.mem?.space;
    const prompt =
      how === 'expand'
        ? `Expand ${where} in the project memory. First read what is there (memory_search, memory_read). Then add 3–6 new memory notes with concrete, useful knowledge, ideas, decisions or open problems${n.kind === 'root' ? ', grouped into sensible spaces' : ''}. ${n.kind === 'root' ? 'Link every new note to [[PROJECT]] or to a hub note with part_of.' : `Give every new note the relation part_of [[${n.kind === 'branch' ? n.hub?.title || 'PROJECT' : noteRef(n)}]]${space ? ` and space "${space}"` : ''}.`} Do not duplicate existing notes. Reply with a short list of what you added.`
        : `Summarise ${where}: what we know, what was decided, what is still open. Use the memory tools (memory_search, memory_read) and point out contradictions or outdated notes.`;
    wb.sendToChat(prompt).catch(fail);
  };
  const openNoteFile = (n) => n.mem?.path && wb.openFile(n.mem.path);

  // ---------- interaction ----------
  const startAdd = (parent) => {
    if (!parent) return;
    setFolds((f) => ({ ...f, [parent.id]: false }));
    setDraft({ parentId: parent.id, title: '' });
    setEditing(null);
  };
  const addSibling = (n) => (n.kind === 'root' ? startAdd(n) : startAdd(n.parent));
  const toggleFold = (n) => n.children.length && setFolds((f) => ({ ...f, [n.id]: !isFolded(n) }));
  const select = (n) => {
    setSel(n.id);
    const mem = n.kind === 'branch' ? n.hub : n.mem;
    if (mem) onSelect?.(mem);
  };

  const nav = (n, key) => {
    if (!n) return byId.get('root');
    const side = n.side || 1;
    if ((key === 'ArrowRight' && side > 0) || (key === 'ArrowLeft' && side < 0)) return n.vis?.[Math.floor((n.vis.length - 1) / 2)] || n;
    if ((key === 'ArrowLeft' && side > 0) || (key === 'ArrowRight' && side < 0)) {
      if (n.kind === 'root') return root_side(nodes, key);
      return n.parent || n;
    }
    const sibs = n.parent ? n.parent.vis.filter((x) => x.side === n.side) : [n];
    const i = sibs.indexOf(n);
    return sibs[i + (key === 'ArrowDown' ? 1 : -1)] || n;
  };
  const onKey = (e) => {
    if (editing || draft || e.target.tagName === 'INPUT') return;
    const n = byId.get(sel);
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const next = nav(n, e.key);
      if (next) {
        setSel(next.id);
        reveal(next);
      }
    } else if (e.key === 'Tab' && n) {
      e.preventDefault();
      startAdd(n);
    } else if (e.key === 'Enter' && n) {
      e.preventDefault();
      addSibling(n);
    } else if (e.key === 'F2' && n) {
      e.preventDefault();
      setEditing(n.id);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && n) {
      e.preventDefault();
      archive(n);
    } else if (e.key === ' ' && n) {
      e.preventDefault();
      toggleFold(n);
    } else if (e.key === 'Escape') setSel(null);
    else if (e.key === '0' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      fitView();
    }
  };

  // pan on the background, drag notes onto other nodes
  const gesture = useRef(null);
  const toWorld = (cx, cy) => {
    const r = box.current.getBoundingClientRect();
    const c = viewRef.current || v;
    return [(cx - r.left - c.x) / c.k, (cy - r.top - c.y) / c.k];
  };
  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest('.mm-tools, .mm-mini, input, .mm-fold, .mm-add')) return;
    const nodeEl = e.target.closest('[data-mm]');
    box.current.focus({ preventScroll: true });
    gesture.current = { id: nodeEl?.dataset.mm || null, sx: e.clientX, sy: e.clientY, view: viewRef.current || v, moved: false };
  };
  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    if (!g.moved) e.currentTarget.setPointerCapture(e.pointerId); // only once it is a drag, so clicks keep their target
    g.moved = true;
    if (!g.id) {
      setView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy });
      return;
    }
    const src = byId.get(g.id);
    if (!editableNote(src)) return;
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    const hit = nodes.find((n) => n.id !== src.id && wx >= n.left - 6 && wx <= n.left + n.w + 6 && wy >= n.top - 4 && wy <= n.top + n.h + 4);
    setDrag({ id: src.id, x: wx, y: wy, target: hit && canDrop(src, hit) ? hit.id : null });
  };
  const onPointerUp = (e) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (drag) {
      const src = byId.get(drag.id);
      const dst = byId.get(drag.target);
      setDrag(null);
      if (src && dst) move(src, dst);
      return;
    }
    if (!g.moved) {
      if (g.id) {
        const n = byId.get(g.id);
        if (n && n.kind !== 'draft') select(n);
      } else setSel(null);
    }
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };
  const menuFor = (e, n) => {
    setSel(n.id);
    const note = editableNote(n) || (n.kind === 'branch' && n.hub);
    openMenu(e, [
      { label: n.kind === 'root' ? 'Add Branch' : n.role === 'goals' ? 'Add Goal' : n.kind === 'goal' ? 'Add Task' : 'Add Child Note', kb: 'Tab', run: () => startAdd(n) },
      ...(n.kind !== 'root' ? [{ label: 'Add Sibling', kb: 'Enter', run: () => addSibling(n) }] : []),
      { label: 'Rename', kb: 'F2', disabled: !(note || n.role === 'space'), run: () => setEditing(n.id) },
      '-',
      { label: 'Expand with Claude', run: () => askClaude(n, 'expand') },
      { label: 'Summarise with Claude', run: () => askClaude(n, 'summary') },
      '-',
      ...(note ? [{ label: n.mem?.pinned ? 'Unpin' : 'Pin (always in the brief)', run: () => togglePin(n) }] : []),
      ...(n.mem?.path ? [{ label: 'Open Note File', run: () => openNoteFile(n) }] : []),
      ...(n.children.length ? [{ label: isFolded(n) ? 'Expand' : 'Collapse', kb: 'Space', run: () => toggleFold(n) }] : []),
      ...(note ? ['-', { label: 'Archive', kb: 'Del', run: () => archive(n) }] : []),
    ]);
  };
  const foldAll = (folded) => {
    const next = {};
    for (const n of nodesAll(tree)) if (n.children.length && n.kind !== 'root') next[n.id] = folded && n.depth >= 1;
    setFolds(next);
  };

  // ---------- render ----------
  const selNode = byId.get(sel);
  const focusBranch = focus && selNode && selNode.kind !== 'root' ? l1Of(selNode) : null;
  const dim = (n) => focusBranch && n.kind !== 'root' && l1Of(n) !== focusBranch;
  const links = [];
  const unders = [];
  for (const n of nodes) {
    if (n.kind === 'root') continue;
    const p = n.parent;
    const [w0, w1] = STROKE(n.depth);
    links.push({ id: n.id, d: ribbon(p.kind === 'root' ? [n.side * (p.w / 2 - 24), 0] : outAnchor(p), inAnchor(n), w0, w1), color: n.color, dim: dim(n), draft: n.kind === 'draft' });
    if (n.depth >= 2) {
      const [ax, ay] = inAnchor(n);
      const [bx] = outAnchor(n);
      unders.push({ id: n.id, d: `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${bx.toFixed(1)} ${ay.toFixed(1)}`, w: w1, color: n.color, dim: dim(n), draft: n.kind === 'draft' });
    }
  }
  const memToNode = new Map();
  for (const n of nodes) {
    if (n.mem) memToNode.set(n.mem.id, n);
    if (n.hub) memToNode.set(n.hub.id, n);
  }
  const cross = showLinks
    ? data.links
        .filter((l) => l.rel !== 'part_of')
        .map((l) => [memToNode.get(l.source.id || l.source), memToNode.get(l.target.id || l.target), l.rel])
        .filter(([a, b]) => a && b && a !== b && a.parent !== b && b.parent !== a)
        .slice(0, 300)
    : [];

  const empty = tree.children.length === 1 && !tree.children[0].children.length;
  const tipNode = hover && !drag && byId.get(hover);

  return (
    <div
      ref={(el) => {
        box.current = el;
        wrap.current = el;
      }}
      className={`mm ${drag ? 'dragging' : ''}`}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={(e) => {
        const el = e.target.closest('[data-mm]');
        if (!el) return fitView();
        const n = byId.get(el.dataset.mm);
        if (n && n.kind !== 'draft') setEditing(n.id);
      }}
      onContextMenu={(e) => {
        const el = e.target.closest('[data-mm]');
        const n = el ? byId.get(el.dataset.mm) : byId.get('root');
        if (n && n.kind !== 'draft') menuFor(e, n);
      }}
      aria-label="Mind map of the project memory"
      style={{ backgroundPosition: `${v.x}px ${v.y}px`, backgroundSize: `${24 * v.k}px ${24 * v.k}px` }}
    >
      <div className="mm-world" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})` }}>
        <svg className="mm-svg" width="1" height="1" aria-hidden="true">
          <defs>
            <marker id="mm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 9 5 L 0 9 z" fill="var(--wb-muted)" />
            </marker>
          </defs>
          {links.map((l) => (
            <path key={`l${l.id}`} className={`mm-link ${l.dim ? 'dim' : ''} ${l.draft ? 'draft' : ''}`} style={{ d: `path("${l.d}")` }} fill={l.color} />
          ))}
          {unders.map((u) => (
            <path key={`u${u.id}`} className={`mm-under ${u.dim ? 'dim' : ''} ${u.draft ? 'draft' : ''}`} style={{ d: `path("${u.d}")` }} stroke={u.color} strokeWidth={u.w} strokeLinecap="round" fill="none" />
          ))}
          {cross.map(([a, b, rel], i) => {
            const [ax, ay] = [a.left + a.w / 2, a.top + a.h / 2];
            const [bx, by] = [b.left + b.w / 2, b.top + b.h / 2];
            const mx = (ax + bx) / 2 - (by - ay) * 0.25;
            const my = (ay + by) / 2 + (bx - ax) * 0.25;
            return (
              <path key={`x${i}`} className={`mm-cross rel-${rel}`} d={`M ${ax} ${ay} Q ${mx} ${my} ${bx} ${by}`} fill="none" markerEnd="url(#mm-arrow)">
                <title>{`${a.title} ${rel.replace(/_/g, ' ')} ${b.title}`}</title>
              </path>
            );
          })}
        </svg>
        {nodes.map((n) => (
          <MapNode
            key={n.id}
            n={n}
            selected={sel === n.id}
            dim={dim(n)}
            dropTarget={drag?.target === n.id}
            dragged={drag?.id === n.id}
            folded={isFolded(n)}
            editing={editing === n.id}
            draft={n.kind === 'draft' ? draft : null}
            onHover={setHover}
            onFold={() => toggleFold(n)}
            onAdd={() => startAdd(n)}
            onDraft={(t) => setDraft((d) => ({ ...d, title: t }))}
            onCommit={(t) => {
              if (n.kind === 'draft') {
                const parent = byId.get(draft.parentId);
                setDraft(null);
                if (parent) create(parent, t);
              } else {
                setEditing(null);
                rename(n, t);
              }
              setTimeout(() => box.current?.focus({ preventScroll: true }), 0);
            }}
            onCancel={() => {
              setDraft(null);
              setEditing(null);
              setTimeout(() => box.current?.focus({ preventScroll: true }), 0);
            }}
          />
        ))}
        {drag && (
          <div className="mm-ghost" style={{ transform: `translate(${drag.x + 12}px, ${drag.y + 8}px)` }}>
            <I name="move" /> {byId.get(drag.id)?.title}
          </div>
        )}
      </div>

      <div className="mm-tools" role="toolbar" aria-label="Mind map">
        <button onClick={() => startAdd(selNode && selNode.kind !== 'draft' ? selNode : byId.get('root'))} title="Add a node under the selection (Tab)">
          <I name="add" />
        </button>
        <span className="sep" />
        <button onClick={() => zoomAt(1 / 1.25, size.width / 2, size.height / 2)} title="Zoom out">
          <I name="zoom-out" />
        </button>
        <span className="zoom">{Math.round(v.k * 100)}%</span>
        <button onClick={() => zoomAt(1.25, size.width / 2, size.height / 2)} title="Zoom in">
          <I name="zoom-in" />
        </button>
        <button onClick={fitView} title="Fit to screen (Ctrl+0, or double-click the background)">
          <I name="screen-full" />
        </button>
        <span className="sep" />
        <button onClick={() => foldAll(false)} title="Expand all">
          <I name="expand-all" />
        </button>
        <button onClick={() => foldAll(true)} title="Collapse to the main branches">
          <I name="collapse-all" />
        </button>
        <span className="sep" />
        <button aria-pressed={showLinks} onClick={() => setShowLinks(!showLinks)} title="Show links between notes ([[links]] and relations)">
          <I name="references" />
        </button>
        <button aria-pressed={focus} onClick={() => setFocus(!focus)} title="Focus: dim everything outside the selected branch">
          <I name="eye" />
        </button>
      </div>

      {empty && !draft && (
        <div className="mm-hint">
          <b>Start your memory map</b>
          <span>Select the project in the middle and press Tab to add a branch, or let Claude fill it in.</span>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn small primary" onClick={() => startAdd(byId.get('root'))}>
              <I name="add" /> Add a branch
            </button>
            <button className="btn small" onClick={() => askClaude(byId.get('root'), 'expand')}>
              <I name="sparkle" /> Build it with Claude
            </button>
          </div>
        </div>
      )}

      <MiniMap nodes={nodes} bounds={bounds} view={v} size={size} onJump={(x, y) => setView({ ...v, x: size.width / 2 - x * v.k, y: size.height / 2 - y * v.k })} />
      <div className="mm-help">{HELP}</div>

      {tipNode && (tipNode.mem?.excerpt || tipNode.kind === 'branch' || tipNode.kind === 'goal') && (
        <div className="mm-tip" style={{ left: Math.min(size.width - 300, Math.max(8, (tipNode.left + tipNode.w / 2) * v.k + v.x - 140)), top: (tipNode.top + tipNode.h) * v.k + v.y + 10 }}>
          <b>{tipNode.title}</b>
          <div className="m">
            {tipNode.kind === 'branch' ? `${tipNode.children.length} items` : tipNode.kind === 'goal' ? `goal · ${tipNode.progress.done}/${tipNode.progress.total} tasks done` : [tipNode.mem?.type, tipNode.mem?.space, tipNode.mem?.status !== 'active' ? tipNode.mem?.status : null].filter(Boolean).join(' · ')}
          </div>
          {tipNode.mem?.excerpt && <p>{tipNode.mem.excerpt}</p>}
        </div>
      )}
      {menuEl}
    </div>
  );
}

function root_side(nodes, key) {
  const want = key === 'ArrowRight' ? 1 : -1;
  return nodes.find((n) => n.depth === 1 && n.side === want) || null;
}
function l1Of(n) {
  let c = n;
  while (c.parent && c.parent.kind !== 'root') c = c.parent;
  return c;
}
function nodesAll(root) {
  const out = [];
  const walk = (n) => {
    out.push(n);
    n.children.forEach(walk);
  };
  walk(root);
  return out;
}

function MapNode({ n, selected, dim, dropTarget, dragged, folded, editing, draft, onHover, onFold, onAdd, onDraft, onCommit, onCancel }) {
  const cls = ['mm-node', n.children.length > 0 && 'kids', `k-${n.kind}`, `d-${Math.min(n.depth, 3)}`, n.side < 0 ? 'left' : 'right', selected && 'sel', dim && 'dim', dropTarget && 'drop', dragged && 'dragged', n.mem?.status && n.mem.status !== 'active' && `st-${n.mem.status}`, n.status && `ts-${n.status}`].filter(Boolean).join(' ');
  const style = { transform: `translate(${n.left}px, ${n.top}px)`, width: n.w, height: n.h, '--c': n.color || 'var(--claude)', font: n.font };
  const input = (editing || draft) && (
    <input
      className="mm-input"
      autoFocus
      defaultValue={draft ? '' : n.title}
      placeholder={draft ? 'Name…' : ''}
      style={{ font: n.kind === 'draft' ? undefined : n.font }}
      onChange={(e) => draft && onDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') onCommit(e.target.value);
        else if (e.key === 'Escape') onCancel();
      }}
      onBlur={(e) => (e.target.value.trim() ? onCommit(e.target.value) : onCancel())}
      onPointerDown={(e) => e.stopPropagation()}
    />
  );
  const icon = n.kind === 'task' || n.kind === 'goal' ? STATUS_ICON[n.status] || 'circle-large-outline' : n.kind === 'branch' ? n.icon : TYPE_ICON[n.type] || 'note';
  return (
    <div className={cls} style={style} data-mm={n.id} onPointerEnter={() => onHover(n.id)} onPointerLeave={() => onHover(null)}>
      {n.kind === 'root' ? (
        <div className="mm-root-card">
          {input || <div className="t">{n.label}</div>}
          {n.subLabel && <div className="s">{n.subLabel}</div>}
        </div>
      ) : n.kind === 'draft' ? (
        <div className="mm-label">{input}</div>
      ) : (
        <div className="mm-label">
          <I name={icon} className="mm-ic" />
          {input || <span className="mm-t">{n.label}</span>}
          {n.mem?.pinned && <I name="pinned" className="mm-pin" />}
          {n.kind === 'goal' && n.progress?.total > 0 && (
            <span className="mm-prog">
              {n.progress.done}/{n.progress.total}
            </span>
          )}
          {n.depth === 1 && n.children.length > 0 && <span className="mm-count">{n.children.length}</span>}
        </div>
      )}
      {n.kind !== 'draft' && n.kind !== 'root' && n.children.length > 0 && (
        <button className={`mm-fold ${folded ? 'folded' : ''}`} onClick={onFold} title={folded ? `Show ${n.children.length} items` : 'Collapse'} aria-label={folded ? 'Expand' : 'Collapse'}>
          {folded ? n.children.length : <I name="remove" />}
        </button>
      )}
      {n.kind !== 'draft' && (
        <button className="mm-add" onClick={onAdd} title="Add child (Tab)" aria-label="Add child">
          <I name="add" />
        </button>
      )}
    </div>
  );
}

function MiniMap({ nodes, bounds, view, size, onJump }) {
  const W = 168;
  const H = 108;
  if (!nodes.length || bounds.w < 10) return null;
  const s = Math.min((W - 12) / bounds.w, (H - 12) / bounds.h);
  const ox = (W - bounds.w * s) / 2 - bounds.x0 * s;
  const oy = (H - bounds.h * s) / 2 - bounds.y0 * s;
  const vx = (-view.x / view.k) * s + ox;
  const vy = (-view.y / view.k) * s + oy;
  const vw = (size.width / view.k) * s;
  const vh = (size.height / view.k) * s;
  const jump = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    onJump((e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s);
  };
  return (
    <svg
      className="mm-mini"
      width={W}
      height={H}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        jump(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && jump(e)}
      aria-label="Overview"
    >
      {nodes.map((n) => (
        <rect key={n.id} x={n.left * s + ox} y={n.top * s + oy} width={Math.max(2, n.w * s)} height={Math.max(1.5, n.h * s * (n.depth > 1 ? 0.35 : 1))} rx={n.depth > 1 ? 0.5 : 2} fill={n.kind === 'root' ? 'var(--claude)' : n.color} opacity={n.depth > 1 ? 0.75 : 1} />
      ))}
      <rect className="vp" x={vx} y={vy} width={vw} height={vh} rx="3" />
    </svg>
  );
}
