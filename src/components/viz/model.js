// Shared model for every memory layout. One memory space = one colour slot in every view, so a note keeps its colour
// whether it is drawn as a mind-map branch, a graph node, a timeline lane, a bubble or a card.
//   spaceSlots(nodes)  slot per space by age (the oldest space gets slot 1); the ninth space and later fold to "other"
//   buildTree(...)     the branch tree: Goals (PROJECT.md), one branch per space, research reports, Claude memory
//   branchIndex(tree)  memory node id -> its main branch, so flat views colour exactly like the map
//   toneOf / colorOf   the colour of any memory node
// Colours are CSS variables (--mem-1 … --mem-8 and neutrals in tokens.css), read through usePalette().

export const TYPE_ICON = { decision: 'law', knowledge: 'book', problem: 'bug', idea: 'lightbulb', resource: 'link', person: 'person', preference: 'heart', research: 'beaker', session: 'comment-discussion', hub: 'circle-large-outline', note: 'note', goal: 'target', 'claude memory': 'sparkle', feedback: 'feedback', project: 'project', user: 'account', reference: 'link-external', index: 'list-tree', missing: 'question' };
export const STATUS_ICON = { done: 'pass-filled', doing: 'sync', blocked: 'error', todo: 'circle-large-outline' };
export const STATUS_LABEL = { todo: 'To do', doing: 'In progress', done: 'Done', blocked: 'Blocked' };
export const SPACE_ICON = { general: 'library', product: 'package', tech: 'code', design: 'symbol-color', business: 'briefcase' };

export const titleCase = (s) => String(s).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const stripLinks = (s) => String(s).replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, '$1');
export const spaceSlug = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'general';

const SLOTS = 8;
const isSpaceNote = (n) => n.group === 'knowledge' && !n.generated && !n.id.startsWith('research:');

// A space keeps its slot for life: slots go by the creation time of the space's oldest note, not by size or name,
// so a filter or a new space never repaints the others.
export function spaceSlots(nodes) {
  const first = new Map();
  for (const n of nodes || []) {
    if (!isSpaceNote(n)) continue;
    const sp = n.space || 'general';
    const t = String(n.created || '');
    if (!first.has(sp) || t < first.get(sp)) first.set(sp, t);
  }
  const order = [...first.entries()].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([s]) => s);
  return new Map(order.map((s, i) => [s, i < SLOTS ? String(i + 1) : 'other']));
}

export function toneColor(pal, tone) {
  if (tone === 'plan') return pal.memPlan;
  if (tone === 'research') return pal.memResearch;
  if (tone === 'claude') return pal.memClaude;
  if (tone === 'missing') return pal.missing;
  const i = Number(tone);
  return (i >= 1 && i <= SLOTS && pal.mem[i - 1]) || pal.memOther;
}

// The next slot no space uses yet (for a branch being typed in the mind map).
export function freeTone(slots) {
  const used = new Set(slots.values());
  for (let i = 1; i <= SLOTS; i++) if (!used.has(String(i))) return String(i);
  return 'other';
}

export function buildTree(data, plan, project, slots, pal) {
  const root = { id: 'root', kind: 'root', title: plan?.title || project.name, sub: stripLinks(plan?.mainGoal || '').split('\n')[0], tone: 'plan', children: [] };
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const parentOf = new Map();
  for (const l of data.links) {
    if (l.rel !== 'part_of') continue;
    parentOf.set(l.source.id || l.source, l.target.id || l.target);
  }

  // Goals branch from PROJECT.md (always there, so goals can be added from the map)
  const goals = { id: 'b:goals', kind: 'branch', role: 'goals', title: 'Goals', icon: 'target', tone: 'plan', children: [] };
  const items = new Map();
  for (const g of plan?.goals || []) {
    const it = { id: `goal:${g.line}`, kind: 'goal', title: stripLinks(g.text), status: g.status, line: g.line, mem: byId.get(`goal:${g.line}`), progress: { done: g.tasks.filter((t) => t.status === 'done').length, total: g.tasks.length }, children: [] };
    it.children = g.tasks.map((t) => ({ id: `task:${t.line}`, kind: 'task', title: stripLinks(t.text), status: t.status, line: t.line, children: [] }));
    items.set(it.id, it);
    goals.children.push(it);
  }
  for (const t of plan?.tasks || []) goals.children.push({ id: `task:${t.line}`, kind: 'task', title: stripLinks(t.text), status: t.status, line: t.line, children: [] });

  const spaces = new Map();
  const research = { id: 'b:research', kind: 'branch', role: 'research', title: 'Research reports', icon: 'beaker', tone: 'research', children: [] };
  const claude = { id: 'b:claude', kind: 'branch', role: 'claude', title: 'Claude memory', icon: 'sparkle', tone: 'claude', children: [] };
  const spaceBranch = (sp) => {
    if (!spaces.has(sp)) spaces.set(sp, { id: `space:${sp}`, kind: 'branch', role: 'space', space: sp, title: titleCase(sp), icon: SPACE_ICON[sp] || 'tag', tone: slots?.get(sp) || 'other', children: [] });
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

  const paint = (n, tone, parent) => {
    n.tone = n.tone && n.kind === 'branch' ? n.tone : tone;
    n.color = pal ? toneColor(pal, n.tone) : undefined;
    n.parent = parent;
    for (const c of n.children) paint(c, n.tone, n);
  };
  root.color = pal ? toneColor(pal, 'plan') : undefined;
  for (const b of root.children) paint(b, b.tone, root);
  root.parent = null;
  return root;
}

// memory node id -> main (level 1) branch of the tree
export function branchIndex(tree) {
  const m = new Map();
  for (const b of tree.children) {
    const walk = (n) => {
      if (n.mem) m.set(n.mem.id, b);
      if (n.hub) m.set(n.hub.id, b);
      if (n.kind === 'goal') m.set(n.id, b);
      n.children.forEach(walk);
    };
    walk(b);
  }
  m.set('PROJECT', tree);
  return m;
}

export function toneOf(n, index, slots) {
  const b = index?.get(n.id);
  if (b) return b.tone;
  if (n.group === 'missing') return 'missing';
  if (n.group === 'plan') return 'plan';
  if (n.group === 'claude') return 'claude';
  if (n.id.startsWith('research:')) return 'research';
  return slots?.get(n.space || 'general') || 'other';
}

// Everything a layout needs to colour and group notes, built once from the unfiltered memory.
export function memoryModel(data, project, pal) {
  const slots = spaceSlots(data.nodes);
  const tree = buildTree(data, data.plan, project, slots, pal);
  const index = branchIndex(tree);
  const branches = tree.children.map((b) => ({ id: b.id, title: b.title, tone: b.tone, color: b.color, icon: b.icon, role: b.role, space: b.space }));
  const branchOf = (n) => index.get(n.id) || null;
  const colorOf = (n) => toneColor(pal, toneOf(n, index, slots));
  return { slots, tree, index, branches, branchOf, colorOf };
}

export const ago = (iso) => {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 864e5;
  if (d < 1) return 'today';
  if (d < 2) return 'yesterday';
  if (d < 30) return `${Math.floor(d)} days ago`;
  if (d < 365) return `${Math.floor(d / 30)} months ago`;
  return `${Math.floor(d / 365)} years ago`;
};
