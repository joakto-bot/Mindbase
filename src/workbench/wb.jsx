// Workbench state: the open project, layout, editor tabs, commands and keybindings, quick input,
// and the UI contributed by extensions. Everything the shell needs goes through useWB().
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { makeGroup, groupsOf, findGroup, groupOfTab, mapGroups, splitAt, setSizes, removeTab, addTab, reconcile, validTree } from './groups.js';

const Ctx = createContext(null);

const DEFAULT_LAYOUT = { sidebar: true, panel: false, aux: true, view: 'explorer', panelTab: 'terminal', sideWidth: 280, auxWidth: 440, panelHeight: 260 };
const loadJSON = (k, fb) => {
  try {
    return { ...fb, ...JSON.parse(localStorage.getItem(k) || '{}') };
  } catch {
    return fb;
  }
};
const loadArr = (k) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

export const baseName = (p) => String(p || '').split(/[\\/]/).pop();
const globToRe = (g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');

// Titles and icons for the built-in editor types.
export const EDITOR_META = {
  welcome: () => ({ title: 'Welcome', icon: 'home' }),
  file: (i) => ({ title: baseName(i.path), icon: 'file' }),
  chat: (i) => ({ title: i.title || 'Chat', icon: 'comment-discussion' }),
  memory: () => ({ title: 'Memory', icon: 'circuit-board' }),
  plan: () => ({ title: 'PROJECT.md: Plan', icon: 'checklist' }),
  settings: () => ({ title: 'Settings', icon: 'settings-gear' }),
  automations: () => ({ title: 'Automations', icon: 'watch' }),
  vscodium: () => ({ title: 'Mindbase Code', icon: 'mindbase' }),
  projectExtensions: () => ({ title: 'Project Plugins & Skills', icon: 'extensions' }),
  catalog: () => ({ title: 'Plugin Catalog', icon: 'library' }),
  extension: (i) => ({ title: `Extension: ${i.name || i.id}`, icon: 'extensions' }),
  webview: (i) => ({ title: i.title || 'View', icon: i.icon || 'window' }),
  search: () => ({ title: 'Search', icon: 'search' }),
  doc: (i) => ({ title: i.name === 'README' ? 'Documentation' : `${String(i.name || '').charAt(0)}${String(i.name || '').slice(1).toLowerCase()}.md`, icon: 'book' }),
};
const keyOf = (type, input = {}) => {
  if (type === 'file') return `file:${input.path}`;
  if (type === 'chat') return `chat:${input.quick ? 'quick:' : ''}${input.key || 'new'}`;
  if (type === 'webview') return `webview:${input.ext}:${input.editor}:${input.input?.path || input.key || ''}`;
  if (type === 'extension') return `extension:${input.id}`;
  if (type === 'doc') return `doc:${input.name}`;
  return type;
};

export function WorkbenchProvider({ children }) {
  const { state, toast, saveSettings, dispatch } = useStore();
  useEffect(() => {
    if (!state.loaded || !window.mbDesktop?.ready) return;
    const frame = requestAnimationFrame(() => window.mbDesktop.ready());
    return () => cancelAnimationFrame(frame);
  }, [state.loaded]);
  const [projectId, setProjectId] = useState(() => (new URLSearchParams(location.hash.slice(1)).get('p') ?? localStorage.getItem('mb-project')) || null);
  useEffect(() => {
    if (window.mbDesktop) history.replaceState(history.state, '', '#p=' + encodeURIComponent(projectId || ''));
  }, [projectId]);
  const [project, setProject] = useState(null);
  useEffect(() => {
    if (state.loaded && (!projectId || project?.id === projectId)) window.mbDesktop?.setProject(projectId);
  }, [state.loaded, projectId, project?.id]);
  const layoutKey = window.mbDesktop?.native ? 'mb-native-layout' : 'mb-layout';
  const [layout, setLayoutState] = useState(() => {
    const saved = loadJSON(layoutKey, DEFAULT_LAYOUT);
    return window.mbDesktop?.native ? { ...saved, sidebar: false, panel: false, aux: true } : saved;
  });
  const [tabs, setTabsState] = useState([]);
  const [grid, setGridState] = useState(() => {
    const g = makeGroup();
    return { tree: g, focused: g.id };
  });
  // Mutations read the latest tabs/grid from refs so several calls in one tick compose correctly.
  const tabsRef = useRef(tabs);
  const gridRef = useRef(grid);
  const setTabs = useCallback((next) => {
    tabsRef.current = typeof next === 'function' ? next(tabsRef.current) : next;
    setTabsState(tabsRef.current);
  }, []);
  const setGrid = useCallback((next) => {
    gridRef.current = typeof next === 'function' ? next(gridRef.current) : next;
    setGridState(gridRef.current);
  }, []);
  const [quick, setQuick] = useState(null); // { mode: 'commands'|'files'|'pick'|'input', ... }
  const [extensions, setExtensions] = useState([]);
  const [chatKeys, setChatKeys] = useState({}); // chat workspace id -> open chat key
  const [chatGrid, setChatGrid] = useState(false);
  const [quickChat, setQuickChat] = useState(null); // the built-in Quick Chat workspace (no project)
  const [chatScopeState, setChatScopeState] = useState(() => localStorage.getItem('mb-chat-scope') || 'project');
  const [composerSeed, setComposerSeed] = useState(null);
  const [cursor, setCursor] = useState(null); // { line, col, language } from the active file editor
  const commandsRef = useRef(new Map());
  const [commandsVersion, setCommandsVersion] = useState(0);
  const editorApis = useRef(new Map()); // tabId -> { save, focus }
  const restored = useRef(false);

  // ---------- project ----------
  const projectRequest = useRef(0);
  const reloadProject = useCallback(async () => {
    const request = ++projectRequest.current;
    if (!projectId) return setProject(null);
    try {
      const p = await api.get(`/api/projects/${projectId}`);
      if (request !== projectRequest.current) return;
      setProject(p);
      const list = await api.get(`/api/projects/${projectId}/sessions`);
      if (request === projectRequest.current) dispatch({ type: 'sessions', projectId, list });
    } catch (e) {
      if (request !== projectRequest.current) return;
      setProject(current => current?.id === projectId ? current : null);
      if (state.loaded) toast(e.message, 'error');
    }
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    reloadProject();
  }, [reloadProject, state.projectVersion[projectId], Math.max(1, state.connectionVersion)]);
  useEffect(() => {
    // the project vanished from the registry (removed elsewhere)
    if (state.loaded && projectId && !state.projects.some((p) => p.id === projectId)) setProjectId(null);
  }, [state.loaded, state.projects, projectId]);

  const openProject = useCallback(
    (id) => {
      if (id === projectId) return;
      localStorage.setItem('mb-project', id || '');
      restored.current = false;
      ++projectRequest.current;
      setProject(null);
      setProjectId(id);
      if (id) {
        const recent = [id, ...(state.settings.recentProjects || []).filter((x) => x !== id)].slice(0, 12);
        saveSettings({ recentProjects: recent }).catch(() => {});
      }
    },
    [projectId, state.settings.recentProjects, saveSettings],
  );

  // ---------- extensions ----------
  useEffect(() => {
    api
      .get('/api/extensions')
      .then((r) => setExtensions(r.list))
      .catch(() => {});
  }, [state.extVersion]);
  const contrib = useMemo(() => {
    const on = extensions.filter((x) => x.enabled && x.problems.length === 0);
    return {
      activity: on.flatMap((x) => x.contributes.activityBar.map((a) => ({ ...a, ext: x.id, key: `ext:${x.id}:${a.id}` }))),
      editors: on.flatMap((x) => x.contributes.editors.map((e) => ({ ...e, ext: x.id, extName: x.name }))),
      panels: on.flatMap((x) => x.contributes.panels.map((pn) => ({ ...pn, ext: x.id, key: `ext:${x.id}:${pn.id}` }))),
      commands: on.flatMap((x) => x.contributes.commands.map((c) => ({ ...c, ext: x.id }))),
    };
  }, [extensions]);

  // ---------- layout ----------
  const setLayout = useCallback((patch) => {
    setLayoutState((l) => {
      const next = { ...l, ...(typeof patch === 'function' ? patch(l) : patch) };
      localStorage.setItem(layoutKey, JSON.stringify(next));
      return next;
    });
  }, [layoutKey]);
  const showView = useCallback(
    (view) =>
      setLayout((l) => {
        if (l.view === view && l.sidebar) return { sidebar: false };
        return { view, sidebar: true };
      }),
    [setLayout],
  );
  const revealView = useCallback((view) => setLayout({ view, sidebar: true }), [setLayout]);
  const togglePanel = useCallback((tab) => setLayout((l) => (tab && l.panelTab !== tab ? { panel: true, panelTab: tab } : { panel: !l.panel, panelTab: tab || l.panelTab })), [setLayout]);

  // ---------- tabs and editor groups ----------
  // `tabs` holds every open tab; `grid.tree` places their ids in editor groups (see groups.js);
  // `grid.focused` is the group that commands and new editors go to. `active` = its active tab.
  const tabsKey = `mb-tabs:${projectId || 'none'}`;
  useEffect(() => {
    // restore the tabs and the group layout of this project
    const saved = loadArr(tabsKey).filter(tab => !window.mbDesktop || tab.type !== 'vscodium');
    const list = saved.length ? saved.map((t) => ({ ...t, dirty: false })) : [{ id: 'welcome', type: 'welcome', input: {}, ...EDITOR_META.welcome() }];
    setTabs(list);
    let g = null;
    try {
      g = JSON.parse(localStorage.getItem(`${tabsKey}:grid`) || 'null');
    } catch {
      g = null;
    }
    const ids = list.map((t) => t.id);
    let tree;
    if (g && validTree(g.tree)) tree = reconcile(g.tree, ids, g.focused);
    else {
      const act = localStorage.getItem(`${tabsKey}:active`);
      tree = makeGroup(ids, ids.includes(act) ? act : ids[0] || null);
    }
    setGrid({ tree, focused: findGroup(tree, g?.focused) ? g.focused : groupsOf(tree)[0].id });
    restored.current = true;
  }, [tabsKey, setTabs, setGrid]);
  useEffect(() => {
    if (!restored.current) return;
    localStorage.setItem(tabsKey, JSON.stringify(tabs.filter((t) => !t.transient).map(({ dirty, ...t }) => t)));
    const keep = new Set(tabs.filter((t) => !t.transient).map((t) => t.id));
    localStorage.setItem(`${tabsKey}:grid`, JSON.stringify({ tree: reconcile(grid.tree, [...keep], grid.focused), focused: grid.focused }));
  }, [tabs, grid, tabsKey]);

  const focusedGroup = findGroup(grid.tree, grid.focused) || groupsOf(grid.tree)[0];
  const active = focusedGroup?.active || null;
  const groups = groupsOf(grid.tree);
  const visibleTabs = useMemo(() => new Set(groups.map((g) => g.active).filter(Boolean)), [grid.tree]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusGroup = useCallback((id) => setGrid((g) => (findGroup(g.tree, id) && g.focused !== id ? { ...g, focused: id } : g)), [setGrid]);
  const setActive = useCallback(
    (id) =>
      setGrid((g) => {
        const grp = groupOfTab(g.tree, id);
        if (!grp) return g;
        return { tree: mapGroups(g.tree, (x) => (x.id === grp.id ? { ...x, active: id } : x)), focused: grp.id };
      }),
    [setGrid],
  );

  // opts: { preview, title, icon, id, group: groupId, side: 'left'|'right'|'up'|'down' (new group next to `group` or the focused one) }
  const openEditor = useCallback(
    (type, input = {}, opts = {}) => {
      if (type === 'vscodium' && window.mbDesktop) return window.mbDesktop.native({ type: 'explorer' });
      const id = opts.id || keyOf(type, input);
      const meta = (EDITOR_META[type] || (() => ({ title: type, icon: 'file' })))(input);
      const list = tabsRef.current;
      const { tree, focused } = gridRef.current;
      const i = list.findIndex((t) => t.id === id);
      const existing = groupOfTab(tree, id);
      let nextTabs = list;
      let t = tree;
      if (i >= 0) {
        nextTabs = list.slice();
        nextTabs[i] = { ...list[i], input: { ...list[i].input, ...input }, preview: opts.preview ? list[i].preview : false };
      }
      // already open and no placement asked: just reveal it where it is
      if (existing && !opts.group && !opts.side) {
        setTabs(nextTabs);
        setGrid({ tree: mapGroups(t, (x) => (x.id === existing.id ? { ...x, active: id } : x)), focused: existing.id });
        return id;
      }
      let target = opts.group && findGroup(t, opts.group) ? opts.group : findGroup(t, focused) ? focused : groupsOf(t)[0].id;
      if (opts.side) {
        const ng = makeGroup();
        t = splitAt(t, target, opts.side, ng);
        target = ng.id;
      }
      if (existing) {
        if (existing.id === target) {
          setTabs(nextTabs);
          setGrid({ tree: mapGroups(t, (x) => (x.id === target ? { ...x, active: id } : x)), focused: target });
          return id;
        }
        t = removeTab(t, id).tree;
      }
      if (i < 0) {
        const tab = { id, type, input, title: opts.title || meta.title, icon: opts.icon || meta.icon, preview: !!opts.preview };
        // a preview tab replaces the previous preview tab of the group, like single-click in VS Code's explorer
        const g = findGroup(t, target);
        const pv = opts.preview ? g.tabs.find((x) => nextTabs.find((y) => y.id === x && y.preview && !y.dirty)) : null;
        if (pv) {
          editorApis.current.delete(pv);
          nextTabs = nextTabs.filter((y) => y.id !== pv);
          const at = g.tabs.indexOf(pv);
          t = mapGroups(t, (x) => (x.id === target ? { ...x, tabs: x.tabs.filter((y) => y !== pv), active: x.active === pv ? null : x.active } : x));
          t = addTab(t, target, id, at);
        } else t = addTab(t, target, id);
        nextTabs = [...nextTabs, tab];
      } else t = addTab(t, target, id);
      setTabs(nextTabs);
      setGrid({ tree: t, focused: target });
      return id;
    },
    [setTabs, setGrid],
  );

  const updateTab = useCallback((id, patch) => setTabs((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t))), [setTabs]);
  const pinTab = useCallback((id) => updateTab(id, { preview: false }), [updateTab]);
  // Drop tab `from` before tab `to`; works across groups.
  const moveTab = useCallback(
    (from, to) => {
      if (from === to) return;
      const { tree } = gridRef.current;
      const dest = groupOfTab(tree, to);
      if (!dest || !groupOfTab(tree, from)) return;
      let t = removeTab(tree, from).tree;
      const d = findGroup(t, dest.id) || groupOfTab(t, to);
      t = addTab(t, d.id, from, d.tabs.indexOf(to));
      setGrid({ tree: t, focused: d.id });
    },
    [setGrid],
  );
  // Move a tab into a group (zone 'center') or into a new group split off on a side of it.
  const dropTab = useCallback(
    (tabId, groupId, zone = 'center') => {
      const { tree } = gridRef.current;
      const src = groupOfTab(tree, tabId);
      if (!src || !findGroup(tree, groupId)) return;
      if (zone === 'center') {
        if (src.id === groupId) return;
        let t = removeTab(tree, tabId).tree;
        t = addTab(t, groupId, tabId);
        return setGrid({ tree: t, focused: groupId });
      }
      if (src.id === groupId && src.tabs.length === 1) return;
      const ng = makeGroup();
      let t = splitAt(tree, groupId, zone, ng);
      t = removeTab(t, tabId).tree;
      t = addTab(t, ng.id, tabId);
      setGrid({ tree: t, focused: ng.id });
    },
    [setGrid],
  );
  // Split the focused (or given) group: its active tab moves to the new group; a lone tab leaves an empty group to fill.
  const splitEditor = useCallback(
    (side = 'right', groupId) => {
      const { tree, focused } = gridRef.current;
      const g = findGroup(tree, groupId || focused) || groupsOf(tree)[0];
      const ng = makeGroup();
      let t = splitAt(tree, g.id, side, ng);
      if (g.active && g.tabs.length > 1) {
        t = removeTab(t, g.active).tree;
        t = addTab(t, ng.id, g.active);
      }
      setGrid({ tree: t, focused: ng.id });
      return ng.id;
    },
    [setGrid],
  );
  const resizeSplit = useCallback((splitId, sizes) => setGrid((g) => ({ ...g, tree: setSizes(g.tree, splitId, sizes) })), [setGrid]);

  const closeTabs = useCallback(
    (ids, { force } = {}) => {
      const list = tabsRef.current;
      const closing = list.filter((t) => ids.includes(t.id));
      if (!closing.length) return false;
      const dirty = closing.filter((t) => t.dirty);
      if (!force && dirty.length) {
        const msg = dirty.length === 1 && closing.length === 1 ? `Do you want to close ${dirty[0].title} without saving?\n\nYour changes will be lost.` : 'Some editors have unsaved changes. Close them anyway?';
        if (!window.confirm(msg)) return false;
      }
      const { tree, focused } = gridRef.current;
      const order = groupsOf(tree).map((g) => g.id);
      let t = tree;
      for (const tab of closing) {
        editorApis.current.delete(tab.id);
        t = removeTab(t, tab.id).tree;
      }
      setTabs(list.filter((t2) => !ids.includes(t2.id)));
      const left = groupsOf(t).map((g) => g.id);
      let f = focused;
      if (!left.includes(f)) f = left[Math.max(0, Math.min(order.indexOf(focused) - 1, left.length - 1))] || left[0];
      setGrid({ tree: t, focused: f });
      return true;
    },
    [setTabs, setGrid],
  );
  const closeEditor = useCallback((id, opts) => closeTabs([id], opts), [closeTabs]);
  const closeAll = useCallback(() => {
    if (!closeTabs(tabsRef.current.map((t) => t.id))) return;
    const g = makeGroup();
    setGrid({ tree: g, focused: g.id });
  }, [closeTabs, setGrid]);
  // Close a whole group with its tabs (the last group only empties).
  const closeGroup = useCallback(
    (groupId) => {
      const { tree } = gridRef.current;
      const g = findGroup(tree, groupId);
      if (!g) return;
      if (g.tabs.length && !closeTabs(g.tabs)) return;
      const cur = gridRef.current;
      if (!findGroup(cur.tree, groupId) || groupsOf(cur.tree).length < 2) return;
      const order = groupsOf(cur.tree).map((x) => x.id);
      const t = mapGroups(cur.tree, (x) => (x.id === groupId ? null : x));
      const left = groupsOf(t).map((x) => x.id);
      setGrid({ tree: t, focused: cur.focused === groupId ? left[Math.max(0, order.indexOf(groupId) - 1)] || left[0] : cur.focused });
    },
    [closeTabs, setGrid],
  );
  // Put every tab back into one group.
  const joinAllGroups = useCallback(() => {
    const { tree } = gridRef.current;
    const all = groupsOf(tree);
    const ids = all.flatMap((g) => g.tabs);
    const g = makeGroup(ids, active || ids[0] || null);
    setGrid({ tree: g, focused: g.id });
  }, [setGrid, active]);
  // focusGroupAt(n): the n-th group (0-based) in reading order; focusGroupBy(+1 / -1): next / previous.
  const focusGroupAt = useCallback(
    (n) => {
      const g = groupsOf(gridRef.current.tree)[n];
      if (g) focusGroup(g.id);
      return !!g;
    },
    [focusGroup],
  );
  const focusGroupBy = useCallback(
    (d) => {
      const all = groupsOf(gridRef.current.tree);
      const i = all.findIndex((x) => x.id === gridRef.current.focused);
      focusGroup(all[(i + d + all.length) % all.length].id);
    },
    [focusGroup],
  );

  const editorForFile = useCallback(
    (path) => contrib.editors.find((e) => e.filePatterns.some((g) => globToRe(g).test(baseName(path)) || globToRe(g).test(path))),
    [contrib.editors],
  );
  const openFile = useCallback(
    (path, opts = {}) => {
      const custom = !opts.asText && editorForFile(path);
      if (custom) return openEditor('webview', { ext: custom.ext, editor: custom.id, url: custom.url, title: baseName(path), icon: custom.icon, input: { path } }, { preview: opts.preview });
      if (window.mbDesktop) return window.mbDesktop.native({ type: 'file', path, line: opts.line, col: opts.col, preview: opts.preview });
      const id = openEditor('file', { path, line: opts.line, col: opts.col }, { preview: opts.preview });
      if (opts.line) setTimeout(() => editorApis.current.get(id)?.reveal?.(opts.line, opts.col), 60);
      return id;
    },
    [openEditor, editorForFile],
  );
  const openExtEditor = useCallback(
    (extId, editorId, input = {}, title) => {
      const ed = contrib.editors.find((e) => e.ext === extId && e.id === editorId);
      if (!ed) return toast(`The editor ${extId}.${editorId} is not available. Is the extension enabled?`, 'error');
      return openEditor('webview', { ext: extId, editor: editorId, url: ed.url, title: title || ed.title, icon: ed.icon, input, key: input.key });
    },
    [contrib.editors, openEditor, toast],
  );

  // ---------- chat ----------
  // The chat side bar shows either the open project's chats or Quick Chat (chats that belong to no project).
  const reloadQuickChat = useCallback(async () => {
    try {
      const p = await api.get('/api/projects/quick');
      setQuickChat(p);
      const list = await api.get('/api/projects/quick/sessions');
      dispatch({ type: 'sessions', projectId: 'quick', list });
    } catch {
      // the server is restarting; the next state event retries
    }
  }, [dispatch]);
  useEffect(() => {
    reloadQuickChat();
  }, [reloadQuickChat, state.projectVersion.quick, Math.max(1, state.connectionVersion)]);
  const chatScope = project ? chatScopeState : 'quick';
  const chatProject = chatScope === 'quick' ? quickChat : project;
  const setChatScope = useCallback((sc) => {
    setChatScopeState(sc);
    localStorage.setItem('mb-chat-scope', sc);
  }, []);
  const keyFor = useCallback((pid) => (pid in chatKeys ? chatKeys[pid] : localStorage.getItem(`mb-chat:${pid}`) || null), [chatKeys]);
  const setKeyFor = useCallback((pid, k) => {
    setChatKeys((m) => ({ ...m, [pid]: k }));
    localStorage.setItem(`mb-chat:${pid}`, k || '');
  }, []);
  const newQuickChat = useCallback(() => {
    setChatGrid(false);
    setKeyFor('quick', null);
    setChatScope('quick');
  }, [setKeyFor, setChatScope]);
  const openChat = useCallback(
    (pid, k) => {
      setChatGrid(false);
      setKeyFor(pid, k);
      setChatScope(pid === 'quick' ? 'quick' : 'project');
      setLayout({ aux: true });
    },
    [setKeyFor, setChatScope, setLayout],
  );
  // the server opened a new chat (the plan of a new project is executed in a fresh one)
  useEffect(() => {
    const on = (e) => e.detail?.projectId && openChat(e.detail.projectId, e.detail.key);
    window.addEventListener('mb-open-chat', on);
    return () => window.removeEventListener('mb-open-chat', on);
  }, [openChat]);
  const chatKey = chatProject ? keyFor(chatProject.id) : null;
  const setChatKey = useCallback((k) => chatProject && setKeyFor(chatProject.id, k), [chatProject, setKeyFor]);
  const focusChat = useCallback(
    (seed) => {
      setLayout({ aux: true });
      if (seed) setComposerSeed({ ...seed, n: Math.random() });
      setTimeout(() => document.querySelector('.auxbar .composer-box textarea')?.focus(), 50);
    },
    [setLayout],
  );
  // Send a message from anywhere (commands, extensions, plan view). Opens the chat side bar.
  const sendToChat = useCallback(
    async (text, { mode = 'chat', modeOptions, newChat = false, options, quick: toQuick = false } = {}) => {
      // project features talk to the project's chat; with no project open (or quick: true) it goes to Quick Chat
      const target = toQuick || !project ? quickChat : project;
      if (!target) throw new Error('Open a project first');
      const m = await api.post(`/api/projects/${target.id}/send`, { key: newChat ? null : keyFor(target.id), text, mode, modeOptions, options });
      setKeyFor(target.id, m.key);
      setChatScope(target.id === 'quick' ? 'quick' : 'project');
      setLayout({ aux: true });
      return m;
    },
    [project, quickChat, keyFor, setKeyFor, setChatScope, setLayout],
  );

  // ---------- commands ----------
  const registerCommand = useCallback((cmd) => {
    commandsRef.current.set(cmd.id, cmd);
    setCommandsVersion((v) => v + 1);
    return () => {
      commandsRef.current.delete(cmd.id);
      setCommandsVersion((v) => v + 1);
    };
  }, []);
  const runCommand = useCallback(
    async (id, ...args) => {
      const c = commandsRef.current.get(id);
      if (!c) {
        // declarative commands contributed by extensions
        const x = contrib.commands.find((cmd) => cmd.id === id);
        if (!x) return toast(`Command not found: ${id}`, 'error');
        if (x.openEditor) return openExtEditor(x.ext, x.openEditor, args[0] || {});
        if (x.openView) return revealView(`ext:${x.ext}:${x.openView}`);
        if (x.prompt) return sendToChat(x.prompt, { mode: x.mode || 'chat' }).catch((e) => toast(e.message, 'error'));
        if (x.command) return runCommand(x.command, ...args);
        return;
      }
      if (c.when && !c.when()) return;
      try {
        return await c.run(...args);
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    [contrib.commands, openExtEditor, revealView, sendToChat, toast],
  );
  const allCommands = useMemo(() => {
    const own = [...commandsRef.current.values()].filter((c) => !c.hidden);
    const ext = contrib.commands.map((c) => ({ id: c.id, title: c.title, category: c.category || 'Extension' }));
    return [...own, ...ext];
  }, [commandsVersion, contrib.commands]); // eslint-disable-line react-hooks/exhaustive-deps

  // a promise-based quick pick, used by extensions (ui.pick) and commands
  const pick = useCallback(
    (items, opts = {}) =>
      new Promise((resolve) => {
        setQuick({ mode: 'pick', items, placeholder: opts.placeholder, resolve });
      }),
    [],
  );
  const prompt = useCallback(
    (opts = {}) =>
      new Promise((resolve) => {
        setQuick({ mode: 'input', placeholder: opts.placeholder, prompt: opts.prompt, value: opts.value || '', resolve });
      }),
    [],
  );

  const value = {
    projectId,
    project,
    reloadProject,
    openProject,
    layout,
    setLayout,
    showView,
    revealView,
    togglePanel,
    tabs,
    active,
    setActive,
    openEditor,
    openFile,
    openExtEditor,
    closeEditor,
    closeAll,
    updateTab,
    pinTab,
    moveTab,
    grid,
    groups,
    focusedGroup,
    visibleTabs,
    focusGroup,
    focusGroupAt,
    focusGroupBy,
    dropTab,
    splitEditor,
    resizeSplit,
    closeTabs,
    closeGroup,
    joinAllGroups,
    editorApis,
    quick,
    setQuick,
    pick,
    prompt,
    extensions,
    contrib,
    registerCommand,
    runCommand,
    allCommands,
    chatKey,
    setChatKey,
    quickChat,
    chatGrid, setChatGrid,
    reloadQuickChat,
    chatScope,
    setChatScope,
    chatProject,
    newQuickChat,
    openChat,
    focusChat,
    sendToChat,
    composerSeed,
    cursor,
    setCursor,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWB() {
  return useContext(Ctx);
}

// Register commands for the lifetime of a component.
export function useCommands(list, deps) {
  const { registerCommand } = useWB();
  useEffect(() => {
    const offs = list.map((c) => registerCommand(c));
    return () => offs.forEach((f) => f());
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
