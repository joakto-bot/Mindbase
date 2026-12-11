// Editor group layout, like VS Code's editor grid: a tree of splits whose leaves are groups of tab ids.
//   split: { type: 'split', id, dir: 'row' | 'col', sizes: [fractions summing to 1], children: [node] }
//   group: { type: 'group', id, tabs: [tabId], active: tabId | null }
// 'row' puts children side by side, 'col' stacks them. All functions are pure and return new trees.

let seq = 0;
const uid = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export const makeGroup = (tabs = [], active = tabs[0] || null) => ({ type: 'group', id: uid('g'), tabs, active });

export function groupsOf(node, out = []) {
  if (!node) return out;
  if (node.type === 'group') out.push(node);
  else node.children.forEach((c) => groupsOf(c, out));
  return out;
}
export const findGroup = (tree, id) => groupsOf(tree).find((g) => g.id === id) || null;
export const groupOfTab = (tree, tabId) => groupsOf(tree).find((g) => g.tabs.includes(tabId)) || null;

// Apply fn to every group (fn returns the new group, or null to remove it), then tidy the tree.
export function mapGroups(tree, fn) {
  const rec = (node) => {
    if (node.type === 'group') return fn(node);
    const kids = [];
    const sizes = [];
    node.children.forEach((c, i) => {
      const k = rec(c);
      if (k) {
        kids.push(k);
        sizes.push(node.sizes[i] ?? 1 / node.children.length);
      }
    });
    if (!kids.length) return null;
    return { ...node, children: kids, sizes };
  };
  return tidy(rec(tree));
}

// Collapse one-child splits, merge a split into a parent of the same direction, normalise sizes.
export function tidy(node) {
  if (!node) return null;
  if (node.type === 'group') return node;
  const kids = [];
  const sizes = [];
  node.children.forEach((c, i) => {
    const k = tidy(c);
    if (!k) return;
    const s = node.sizes[i] ?? 1 / node.children.length;
    if (k.type === 'split' && k.dir === node.dir) {
      k.children.forEach((cc, j) => {
        kids.push(cc);
        sizes.push(s * k.sizes[j]);
      });
    } else {
      kids.push(k);
      sizes.push(s);
    }
  });
  if (!kids.length) return null;
  if (kids.length === 1) return kids[0];
  const sum = sizes.reduce((a, b) => a + b, 0) || 1;
  return { ...node, children: kids, sizes: sizes.map((x) => x / sum) };
}

// Put newGroup next to group `targetId` on `side` ('left' | 'right' | 'up' | 'down').
export function splitAt(tree, targetId, side, newGroup) {
  const dir = side === 'left' || side === 'right' ? 'row' : 'col';
  const before = side === 'left' || side === 'up';
  const rec = (node) => {
    if (node.type === 'group') {
      if (node.id !== targetId) return node;
      return { type: 'split', id: uid('s'), dir, sizes: [0.5, 0.5], children: before ? [newGroup, node] : [node, newGroup] };
    }
    return { ...node, children: node.children.map(rec) };
  };
  return tidy(rec(tree));
}

export function setSizes(tree, splitId, sizes) {
  const rec = (node) => (node.type === 'group' ? node : node.id === splitId ? { ...node, sizes } : { ...node, children: node.children.map(rec) });
  return rec(tree);
}

// Remove a tab from whichever group holds it. A group left empty is removed (unless keepEmpty or it is the last one).
export function removeTab(tree, tabId, { keepEmpty = false } = {}) {
  const total = groupsOf(tree).length;
  let removedGroup = null;
  const next = mapGroups(tree, (g) => {
    const i = g.tabs.indexOf(tabId);
    if (i < 0) return g;
    const tabs = g.tabs.filter((t) => t !== tabId);
    if (!tabs.length && !keepEmpty && total > 1) {
      removedGroup = g.id;
      return null;
    }
    const active = g.active === tabId ? tabs[Math.min(i, tabs.length - 1)] || null : g.active;
    return { ...g, tabs, active };
  });
  return { tree: next || makeGroup(), removedGroup };
}

// Insert a tab into a group (after its active tab, or at index), and make it active.
export function addTab(tree, groupId, tabId, index) {
  return mapGroups(tree, (g) => {
    if (g.id !== groupId) return g;
    if (g.tabs.includes(tabId)) return { ...g, active: tabId };
    const tabs = g.tabs.slice();
    const at = index ?? (g.active ? tabs.indexOf(g.active) + 1 : tabs.length);
    tabs.splice(Math.max(0, Math.min(at, tabs.length)), 0, tabId);
    return { ...g, tabs, active: tabId };
  });
}

// Make the tree agree with the real tab list: drop unknown ids, place orphans in `fallbackGroup`.
export function reconcile(tree, tabIds, fallbackGroup) {
  const known = new Set(tabIds);
  const seen = new Set();
  let t = tree ? mapGroups(tree, (g) => {
    const tabs = g.tabs.filter((id) => known.has(id) && !seen.has(id) && seen.add(id));
    return { ...g, tabs, active: tabs.includes(g.active) ? g.active : tabs[0] || null };
  }) : null;
  if (!t) t = makeGroup();
  const orphans = tabIds.filter((id) => !seen.has(id));
  if (orphans.length) {
    const target = findGroup(t, fallbackGroup) ? fallbackGroup : groupsOf(t)[0].id;
    t = mapGroups(t, (g) => (g.id === target ? { ...g, tabs: [...g.tabs, ...orphans], active: g.active || orphans[0] } : g));
  }
  return t;
}

// Shape check for a tree loaded from localStorage.
export function validTree(x) {
  if (!x || typeof x !== 'object') return false;
  if (x.type === 'group') return typeof x.id === 'string' && Array.isArray(x.tabs);
  return x.type === 'split' && (x.dir === 'row' || x.dir === 'col') && Array.isArray(x.children) && Array.isArray(x.sizes) && x.children.every(validTree);
}
