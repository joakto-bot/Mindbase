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
  const [projectId, setProjectId] = useState(() => new URLSearchParams(location.hash.slice(1)).get('p') || localStorage.getItem('mb-project') || null);
  const [project, setProject] = useState(null);
  const [layout, setLayoutState] = useState(() => loadJSON('mb-layout', DEFAULT_LAYOUT));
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
  const [quickChat, setQuickChat] = useState(null); // the built-in Quick Chat workspace (no project)
  const [chatScopeState, setChatScopeState] = useState(() => localStorage.getItem('mb-chat-scope') || 'project');
  const [composerSeed, setComposerSeed] = useState(null);
  const [cursor, setCursor] = useState(null); // { line, col, language } from the active file editor
  const commandsRef = useRef(new Map());
  const [commandsVersion, setCommandsVersion] = useState(0);
  const editorApis = useRef(new Map()); // tabId -> { save, focus }
  const restored = useRef(false);

  // ---------- project ----------
  const reloadProject = useCallback(async () => {
    if (!projectId) return setProject(null);
    try {
      const p = await api.get(`/api/projects/${projectId}`);
      setProject(p);
      api.get(`/api/projects/${projectId}/sessions`).then((list) => dispatch({ type: 'sessions', projectId, list }));
    } catch (e) {
      setProject(null);
      if (state.loaded) toast(e.message, 'error');
    }
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    reloadProject();
  }, [reloadProject, state.projectVersion[projectId]]);
  useEffect(() => {
    // the project vanished from the registry (removed elsewhere)
    if (state.loaded && projectId && !state.projects.some((p) => p.id === projectId)) setProjectId(null);
  }, [state.loaded, state.projects, projectId]);

  const openProject = useCallback(
    (id) => {
      if (id === projectId) return;
      localStorage.setItem('mb-project', id || '');
      restored.current = false;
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
      localStorage.setItem('mb-layout', JSON.stringify(next));
      return next;
    });
  }, []);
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

  // ---------- tabs ----------
  const tabsKey = `mb-tabs:${projectId || 'none'}`;
  useEffect(() => {
    // restore the tabs of this project
    const saved = loadArr(tabsKey);
    setTabs(saved.length ? saved.map((t) => ({ ...t, dirty: false })) : [{ id: 'welcome', type: 'welcome', input: {}, ...EDITOR_META.welcome() }]);
    setActive(localStorage.getItem(`${tabsKey}:active`) || saved[0]?.id || 'welcome');
    restored.current = true;
  }, [tabsKey]);
  useEffect(() => {
    if (!restored.current) return;
    localStorage.setItem(tabsKey, JSON.stringify(tabs.filter((t) => !t.transient).map(({ dirty, ...t }) => t)));
    if (active) localStorage.setItem(`${tabsKey}:active`, active);
  }, [tabs, active, tabsKey]);

  const openEditor = useCallback((type, input = {}, opts = {}) => {
    const id = opts.id || keyOf(type, input);
    const meta = (EDITOR_META[type] || (() => ({ title: type, icon: 'file' })))(input);
    setTabs((list) => {
      const i = list.findIndex((t) => t.id === id);
      if (i >= 0) {
        const next = list.slice();
        next[i] = { ...next[i], input: { ...next[i].input, ...input }, preview: opts.preview ? next[i].preview : false };
        return next;
      }
      const tab = { id, type, input, title: opts.title || meta.title, icon: opts.icon || meta.icon, preview: !!opts.preview };
      // a preview tab replaces the previous preview tab, like single-click in VS Code's explorer
      const pv = opts.preview ? list.findIndex((t) => t.preview && !t.dirty) : -1;
      if (pv >= 0) {
        const next = list.slice();
        next[pv] = tab;
        return next;
      }
      const at = list.findIndex((t) => t.id === active);
      const next = list.slice();
      next.splice(at >= 0 ? at + 1 : next.length, 0, tab);
      return next;
    });
    setActive(id);
    return id;
  }, [active]);

  const updateTab = useCallback((id, patch) => setTabs((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t))), []);
  const pinTab = useCallback((id) => updateTab(id, { preview: false }), [updateTab]);
  const moveTab = useCallback((from, to) => {
    setTabs((list) => {
      const i = list.findIndex((t) => t.id === from);
      const j = list.findIndex((t) => t.id === to);
      if (i < 0 || j < 0 || i === j) return list;
      const next = list.slice();
      const [x] = next.splice(i, 1);
      next.splice(j, 0, x);
      return next;
    });
  }, []);

  const closeEditor = useCallback(
    (id, { force } = {}) => {
      const tab = tabs.find((t) => t.id === id);
      if (!tab) return;
      if (tab.dirty && !force && !window.confirm(`Do you want to close ${tab.title} without saving?\n\nYour changes will be lost.`)) return;
      editorApis.current.delete(id);
      setTabs((list) => {
        const i = list.findIndex((t) => t.id === id);
        const next = list.filter((t) => t.id !== id);
        if (active === id) setActive(next[Math.min(i, next.length - 1)]?.id || null);
        return next;
      });
    },
    [tabs, active],
  );
  const closeAll = useCallback(() => {
    if (tabs.some((t) => t.dirty) && !window.confirm('Some editors have unsaved changes. Close them anyway?')) return;
    editorApis.current.clear();
    setTabs([]);
    setActive(null);
  }, [tabs]);

  const editorForFile = useCallback(
    (path) => contrib.editors.find((e) => e.filePatterns.some((g) => globToRe(g).test(baseName(path)) || globToRe(g).test(path))),
    [contrib.editors],
  );
  const openFile = useCallback(
    (path, opts = {}) => {
      const custom = !opts.asText && editorForFile(path);
      if (custom) return openEditor('webview', { ext: custom.ext, editor: custom.id, url: custom.url, title: baseName(path), icon: custom.icon, input: { path } }, { preview: opts.preview });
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
      api.get('/api/projects/quick/sessions').then((list) => dispatch({ type: 'sessions', projectId: 'quick', list }));
    } catch {
      // the server is restarting; the next state event retries
    }
  }, [dispatch]);
  useEffect(() => {
    reloadQuickChat();
  }, [reloadQuickChat, state.projectVersion.quick]);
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
    setKeyFor('quick', null);
    setChatScope('quick');
  }, [setKeyFor, setChatScope]);
  const openChat = useCallback(
    (pid, k) => {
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
