// The workbench layout and its built-in commands and keybindings.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { useNativeLibrary } from './nativeLibrary.js';
import { useWB, useCommands } from './wb.jsx';
import { Sash, I } from './parts.jsx';
import TitleBar from './TitleBar.jsx';
import ActivityBar from './ActivityBar.jsx';
import SideBar from './SideBar.jsx';
import EditorArea from './EditorArea.jsx';
import BottomPanel from './BottomPanel.jsx';
import StatusBar from './StatusBar.jsx';
import QuickInput from './QuickInput.jsx';
import ChatPanel, { ChatGrid } from '../chat/ChatPanel.jsx';
import NewProject from '../components/NewProject.jsx';
import { THEMES, applyThemeAttrs, themeById } from '../lib/themes.js';

const isMac = navigator.platform.startsWith('Mac');
export const KEYS = {}; // command id -> display string, filled below

// combo string -> command id
const BINDINGS = {
  'ctrl+shift+p': 'workbench.action.showCommands',
  f1: 'workbench.action.showCommands',
  'ctrl+p': 'workbench.action.quickOpen',
  'ctrl+b': 'workbench.action.toggleSidebarVisibility',
  'ctrl+j': 'workbench.action.togglePanel',
  'ctrl+alt+b': 'workbench.action.toggleAuxiliaryBar',
  'ctrl+`': 'workbench.action.terminal.toggle',
  'ctrl+shift+`': 'workbench.action.terminal.new',
  'ctrl+shift+e': 'workbench.view.explorer',
  'ctrl+shift+f': 'workbench.view.search',
  'ctrl+shift+g': 'workbench.view.scm',
  'ctrl+shift+x': 'workbench.view.extensions',
  'ctrl+shift+m': 'workbench.view.memory',
  'ctrl+shift+y': 'workbench.view.chats',
  'ctrl+w': 'workbench.action.closeActiveEditor',
  'ctrl+s': 'workbench.action.files.save',
  'ctrl+n': 'workbench.action.files.newFile',
  'ctrl+shift+n': window.mbDesktop ? 'window.new' : 'project.new',
  'ctrl+shift+alt+n': 'project.new',
  'ctrl+o': 'project.open',
  'ctrl+alt+n': 'claude.newChat',
  'ctrl+alt+q': 'claude.quickChat',
  'ctrl+alt+i': 'claude.focusChat',
  'ctrl+,': 'workbench.action.openSettings',
  'ctrl+=': 'workbench.action.zoomIn',
  'ctrl+-': 'workbench.action.zoomOut',
  'ctrl+0': 'workbench.action.zoomReset',
  'ctrl+tab': 'workbench.action.nextEditor',
  'ctrl+shift+tab': 'workbench.action.previousEditor',
  'ctrl+k ctrl+t': 'workbench.action.toggleTheme',
};
for (const [k, id] of Object.entries(BINDINGS)) {
  if (!KEYS[id]) KEYS[id] = k.split(' ').map((c) => c.split('+').map((p) => (p === 'ctrl' ? (isMac ? '⌘' : 'Ctrl') : p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join('+')).join(' ');
}
const comboOf = (e) => {
  const k = e.key === ' ' ? 'space' : e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();
  if (['control', 'shift', 'alt', 'meta'].includes(k)) return null;
  return [(e.ctrlKey || e.metaKey) && 'ctrl', e.shiftKey && 'shift', e.altKey && 'alt', k === '+' ? '=' : k].filter(Boolean).join('+');
};

export function applyTheme(theme) {
  applyThemeAttrs(theme);
  const cs = getComputedStyle(document.documentElement);
  window.mbDesktop?.setTitleBar(cs.getPropertyValue('--wb-side').trim(), cs.getPropertyValue('--wb-fg').trim());
}

export default function Workbench() {
  const { state, toast, saveSettings } = useStore();
  const wb = useWB();
  const { layout, setLayout, project, projectId, runCommand } = wb;
  useNativeLibrary(wb, state.loaded, toast);
  const [creating, setCreating] = useState(null); // null | {} | { clone: true } | { dir }

  // "Open with Mindbase" / `mindbase <path>`: open the project that holds the path,
  // or offer to make the folder a project (nothing is written until the user confirms).
  const live = useRef({});
  live.current = { wb, projects: state.projects };
  const pendingFile = useRef(null);
  useEffect(() => {
    if (!state.loaded || !window.mbDesktop) return;
    window.mbDesktop.native({ type: 'tools',
      editors: wb.tabs.map(({ id, title, dirty }) => ({ id, title: (dirty ? '● ' : '') + title })),
      commands: wb.allCommands.map(({ id, title, category }) => ({ id, title, category })),
      views: wb.contrib.activity.map(({ key, title }) => ({ key, title })),
      panels: wb.contrib.panels.map(({ key, title }) => ({ key, title })) });
  }, [state.loaded, wb.allCommands, wb.contrib, wb.tabs]);
  useEffect(() => {
    if (!state.loaded || !window.mbDesktop) return;
    const id = projectId || 'quick';
    const chats = pid => (state.sessions[pid] || []).map(s => ({
      key: s.key, title: s.title, status: s.status, parent: s.parent, lane: s.lane,
      active: wb.chatScope === (pid === 'quick' ? 'quick' : 'project') && wb.chatKey === s.key,
      turns: s.usage?.turns
    }));
    window.mbDesktop.native({ type: 'sidebar', id,
      projects: state.projects.map(({ id, name }) => ({ id, name })),
      sessions: chats(id), quick: projectId ? chats('quick') : [] });
  }, [state.loaded, state.projects, state.sessions, projectId, wb.chatScope, wb.chatKey]);
  useEffect(() => {
    if (!state.loaded || !window.mbDesktop) return;
    const actions = { chat: 'claude.focusChat', research: 'claude.research', loop: 'claude.loop',
      multi: 'claude.multi', memory: 'memory.open', plan: 'project.openPlan',
      automations: 'automations.open', catalog: 'extensions.catalog', projects: 'project.open' };
    const handle = e => {
      if (e.source !== parent) return;
      const action = e.data?.mindbaseAction;
      const w = live.current.wb;
      if (action === 'editor' && w.tabs.some(t => t.id === e.data.id)) w.setActive(e.data.id);
      else if (action === 'command' && w.allCommands.some(c => c.id === e.data.id)) w.runCommand(e.data.id);
      else if (action === 'view' && w.contrib.activity.some(v => v.key === e.data.id)) w.revealView(e.data.id);
      else if (action === 'panel' && w.contrib.panels.some(p => p.key === e.data.id)) w.setLayout({ panel: true, panelTab: e.data.id });
      else if (action === 'switchProject') w.openProject(e.data.id);
      else if (action === 'switchChat') w.openChat(e.data.id, e.data.key);
      else if (action === 'chatGrid') w.setChatGrid(true);
      else if (action === 'newProjectChat') {
        w.openChat(w.projectId || 'quick', null);
        w.focusChat();
      }
      else if (action === 'chatEditor') w.openEditor('chat', { key: e.data.key, title: e.data.title, quick: e.data.id === 'quick' });
      else if (action === 'renameChat' || action === 'stopChat') {
        const { id, key, title } = e.data;
        if (id !== 'quick' && id !== w.projectId) return;
        const url = '/api/projects/' + encodeURIComponent(id) + '/sessions/' + encodeURIComponent(key);
        (action === 'renameChat' ? api.put(url, { title }) : api.post(url + '/close')).catch(error => toast(error.message, 'error'));
      }
      else if (action === 'selection' && w.projectId) {
        const { path, text, from, to, intent } = e.data.editor;
        w.setChatScope('project');
        const context = text ? { selection: { path, from, to, text } } : { attach: path };
        if (intent === 'ask') w.focusChat({ mode: 'chat', ...context });
        else {
          const prompt = intent === 'explain' ? 'Explain this code' : 'Find bugs and improve this code. Edit the file directly';
          w.sendToChat(prompt + (text ? ' in ' + path + ' lines ' + from + '-' + to + ':\n' + text : ' in @' + path))
            .catch(error => toast(error.message, 'error'));
        }
      } else if (action === 'designer') {
        if (w.contrib.activity.some(v => v.key === 'ext:designer:library')) w.revealView('ext:designer:library');
        else w.revealView('extensions');
      }
      else if (action === 'settings') w.openEditor('settings');
      else if (action === 'aiSettings') w.openEditor('settings', { section: 'ai' });
      else if (['skills', 'sources', 'catalog'].includes(action)) w.openEditor('catalog', { section: action === 'catalog' ? 'plugins' : action, request: Date.now() });
      else if (action === 'addon') {
        const ext = w.extensions.find(x => x.id === e.data.id);
        if (ext) w.openEditor('extension', { id: ext.id, name: ext.name });
      }
      else if (Object.hasOwn(actions, action)) w.runCommand(actions[action]);
    };
    window.addEventListener('message', handle);
    window.mbDesktop.native({ type: 'ready' });
    return () => window.removeEventListener('message', handle);
  }, [state.loaded]);
  useEffect(() => {
    const desk = window.mbDesktop;
    if (!state.loaded || !desk?.takeOpenRequest) return;
    const norm = (s) => s.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
    const handle = (req) => {
      const { wb: w, projects: list } = live.current;
      // from a desktop notification: open the project and the chat the automation ran in
      if (req?.projectId) {
        if (req.projectId !== 'quick' && req.projectId !== w.projectId) w.openProject(req.projectId);
        if (req.sessionKey) w.openChat?.(req.projectId, req.sessionKey);
        return;
      }
      if (!req?.path) return;
      const target = norm(req.path);
      const owner = list
        .filter((p) => p.dir && (target === norm(p.dir) || target.startsWith(norm(p.dir) + '\\')))
        .sort((a, b) => b.dir.length - a.dir.length)[0];
      if (owner) {
        const rel = req.isDir ? null : req.path.slice(owner.dir.replace(/[\\/]+$/, '').length + 1).replace(/\\/g, '/');
        if (owner.id === w.projectId) {
          if (rel) w.openFile(rel);
        } else {
          pendingFile.current = rel ? { projectId: owner.id, rel } : null;
          w.openProject(owner.id);
        }
        return;
      }
      setCreating({ dir: req.isDir ? req.path : req.path.replace(/[\\/][^\\/]*$/, '') });
    };
    desk.takeOpenRequest().then(handle, () => {});
    return desk.onOpenRequest(handle);
  }, [state.loaded]);
  useEffect(() => {
    const f = pendingFile.current;
    if (f && project?.id === f.projectId) {
      pendingFile.current = null;
      setTimeout(() => live.current.wb.openFile(f.rel), 0);
    }
  }, [project]);

  useEffect(() => applyTheme(state.settings.theme), [state.settings.theme]);
  useEffect(() => {
    document.title = project ? `${project.name} - Mindbase` : 'Mindbase';
  }, [project]);
  useEffect(() => {
    document.documentElement.style.setProperty('--titlebar-controls', '0px');
  }, []);

  // keybindings, including two-step chords such as Ctrl+K Ctrl+T
  useEffect(() => {
    let chord = null;
    let chordTimer = null;
    const onKey = (e) => {
      const c = comboOf(e);
      if (!c) return;
      const full = chord ? `${chord} ${c}` : c;
      if (chord) {
        clearTimeout(chordTimer);
        chord = null;
      }
      const id = BINDINGS[full];
      if (id) {
        e.preventDefault();
        e.stopPropagation();
        runCommand(id);
        return;
      }
      if (Object.keys(BINDINGS).some((b) => b.startsWith(`${full} `))) {
        e.preventDefault();
        chord = full;
        chordTimer = setTimeout(() => (chord = null), 1500);
      }
    };
    window.addEventListener('keydown', onKey, true);
    const fromWebview = (e) => {
      const m = e.data;
      if (m?.mb === 1 && m.type === 'key') onKey({ key: m.key, ctrlKey: m.ctrl, shiftKey: m.shift, altKey: m.alt, metaKey: false, preventDefault() {}, stopPropagation() {} });
    };
    window.addEventListener('message', fromWebview);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('message', fromWebview);
    };
  }, [runCommand]);

  const needProject = () => {
    if (!projectId) throw new Error('Open or create a project first');
  };
  const activeApi = () => wb.editorApis.current.get(wb.active);

  useCommands(
    [
      { id: 'workbench.action.showCommands', title: 'Show All Commands', category: 'View', run: () => wb.setQuick({ mode: 'commands' }) },
      { id: 'workbench.action.quickOpen', title: 'Go to File...', category: 'Go', run: () => (needProject(), wb.setQuick({ mode: 'files' })) },
      { id: 'workbench.action.toggleSidebarVisibility', title: 'Toggle Primary Side Bar Visibility', category: 'View', run: () => setLayout((l) => ({ sidebar: !l.sidebar })) },
      { id: 'workbench.action.togglePanel', title: 'Toggle Panel Visibility', category: 'View', run: () => wb.togglePanel() },
      { id: 'workbench.action.toggleAuxiliaryBar', title: 'Toggle AI Chat (Secondary Side Bar)', category: 'View', run: () => setLayout((l) => ({ aux: !l.aux })) },
      { id: 'workbench.action.terminal.toggle', title: 'Toggle Terminal', category: 'Terminal', run: () => wb.togglePanel('terminal') },
      { id: 'workbench.action.terminal.new', title: 'Create New Terminal', category: 'Terminal', run: () => (setLayout({ panel: true, panelTab: 'terminal' }), window.dispatchEvent(new CustomEvent('mb:new-terminal'))) },
      { id: 'workbench.view.explorer', title: 'Show Explorer', category: 'View', run: () => wb.revealView('explorer') },
      { id: 'workbench.view.search', title: 'Show Search', category: 'View', run: () => wb.revealView('search') },
      { id: 'workbench.view.scm', title: 'Show Source Control', category: 'View', run: () => wb.revealView('scm') },
      { id: 'workbench.view.extensions', title: 'Show Extensions', category: 'View', run: () => wb.revealView('extensions') },
      { id: 'workbench.view.memory', title: 'Show Memory', category: 'View', run: () => wb.revealView('memory') },
      { id: 'workbench.view.chats', title: 'Show AI Chats', category: 'View', run: () => wb.revealView('chats') },
      { id: 'workbench.view.projects', title: 'Show Projects', category: 'View', run: () => wb.revealView('projects') },
      { id: 'workbench.action.closeActiveEditor', title: 'Close Editor', category: 'View', run: () => wb.active && wb.closeEditor(wb.active) },
      { id: 'workbench.action.closeAllEditors', title: 'Close All Editors', category: 'View', run: () => wb.closeAll() },
      {
        id: 'workbench.action.nextEditor',
        title: 'Open Next Editor',
        category: 'View',
        run: () => {
          const i = wb.tabs.findIndex((t) => t.id === wb.active);
          if (wb.tabs.length) wb.setActive(wb.tabs[(i + 1) % wb.tabs.length].id);
        },
      },
      {
        id: 'workbench.action.previousEditor',
        title: 'Open Previous Editor',
        category: 'View',
        run: () => {
          const i = wb.tabs.findIndex((t) => t.id === wb.active);
          if (wb.tabs.length) wb.setActive(wb.tabs[(i - 1 + wb.tabs.length) % wb.tabs.length].id);
        },
      },
      { id: 'workbench.action.files.save', title: 'Save', category: 'File', run: () => activeApi()?.save?.() },
      {
        id: 'workbench.action.files.saveAll',
        title: 'Save All',
        category: 'File',
        run: async () => {
          for (const t of wb.tabs) if (t.dirty) await wb.editorApis.current.get(t.id)?.save?.();
        },
      },
      {
        id: 'workbench.action.files.newFile',
        title: 'New File...',
        category: 'File',
        run: async () => {
          needProject();
          const name = await wb.prompt({ prompt: 'Name of the new file (a path inside the project, e.g. src/app.js)', placeholder: 'notes.md' });
          if (!name) return;
          await api.post(`/api/projects/${projectId}/fs`, { op: 'touch', path: name });
          wb.openFile(name.replace(/\\/g, '/'));
        },
      },
      ...(window.mbDesktop ? [{ id: 'window.new', title: 'New Window', category: 'File', run: () => window.mbDesktop.newWindow() }] : []),
      { id: 'project.new', title: 'New Project...', category: 'Project', run: () => setCreating({}) },
      { id: 'project.clone', title: 'Clone Git Repository...', category: 'Project', run: () => setCreating({ clone: true }) },
      {
        id: 'project.open',
        title: 'Open Project...',
        category: 'Project',
        run: async () => {
          if (!state.projects.length) return setCreating({});
          const p = await wb.pick(
            state.projects.map((x) => ({ id: x.id, label: x.name, description: x.dir, icon: 'folder' })),
            { placeholder: 'Select a project to open' },
          );
          if (p) wb.openProject(p.id);
        },
      },
      { id: 'project.close', title: 'Close Project', category: 'Project', run: () => wb.openProject(null) },
      { id: 'project.openPlan', title: 'Open Plan (PROJECT.md)', category: 'Project', run: () => (needProject(), wb.openEditor('plan')) },
      { id: 'project.settings', title: 'Project Settings', category: 'Project', run: () => (needProject(), wb.openEditor('settings', { section: 'project' })) },
      { id: 'project.plugins', title: 'Choose Plugins and Skills for This Project', category: 'Project', run: () => (needProject(), wb.openEditor('projectExtensions')) },
      { id: 'project.revealInExplorer', title: 'Reveal Project Folder in File Explorer', category: 'Project', run: () => (needProject(), api.post('/api/open', { app: 'explorer', path: project.dir })) },
      { id: 'claude.newChat', title: 'New Chat', category: 'AI', run: () => (wb.setChatKey(null), wb.focusChat()) },
      { id: 'ai.usage', title: 'Token Usage and Limits', category: 'AI', run: () => wb.openEditor('settings', { section: 'usage' }) },
      { id: 'workbench.view.automations', title: 'Show Automations', category: 'View', run: () => wb.revealView('automations') },
      {
        id: 'claude.quickChat',
        title: 'New Quick Chat (No Project)',
        category: 'AI',
        run: () => (wb.newQuickChat(), wb.focusChat()),
      },
      { id: 'claude.focusChat', title: 'Focus Chat Input', category: 'AI', run: () => wb.focusChat() },
      { id: 'claude.plan', title: 'Plan a Task...', category: 'AI', run: () => wb.focusChat({ mode: 'plan' }) },
      { id: 'claude.loop', title: 'Start a Loop Toward a Goal...', category: 'AI', run: () => (needProject(), wb.focusChat({ mode: 'loop' })) },
      { id: 'claude.research', title: 'Deep Research...', category: 'AI', run: () => wb.focusChat({ mode: 'research' }) },
      { id: 'claude.multi', title: 'Multi: Lead Agent with Sub-agents...', category: 'AI', run: () => (needProject(), wb.focusChat({ mode: 'chat', route: 'multi' })) },
      { id: 'claude.openChatInEditor', title: 'Open Current Chat in Editor', category: 'AI', run: () => wb.chatKey && wb.openEditor('chat', { key: wb.chatKey, quick: wb.chatScope === 'quick' || undefined }) },
      { id: 'claude.models', title: 'AI Accounts, Models and Providers', category: 'AI', run: () => wb.openEditor('settings', { section: 'models' }) },
      { id: 'claude.aiPlugins', title: 'AI Plugins and Skills (All Settings)', category: 'Preferences', run: () => wb.openEditor('settings', { section: 'ai' }) },
      { id: 'vscodium.open', title: 'Open Project in Mindbase Code (VS Code Extensions)', category: 'Editor', run: () => (needProject(), wb.openEditor('vscodium')) },
      { id: 'automations.open', title: 'Automations: Schedules, Heartbeat and Phone Gateway', category: 'Automations', run: () => wb.openEditor('automations') },
      { id: 'memory.open', title: 'Open Memory Mind Map', category: 'Memory', run: () => (needProject(), wb.openEditor('memory', { view: 'mindmap' })) },
      { id: 'memory.graph', title: 'Open Memory Graph', category: 'Memory', run: () => (needProject(), wb.openEditor('memory', { view: 'graph' })) },
      { id: 'memory.search', title: 'Search Memory', category: 'Memory', run: () => (needProject(), wb.openEditor('memory', { view: 'search' })) },
      { id: 'memory.schema', title: 'Edit Memory Schema', category: 'Memory', run: () => (needProject(), wb.openEditor('memory', { view: 'schema' })) },
      { id: 'workbench.action.openSettings', title: 'Open Settings', category: 'Preferences', run: () => wb.openEditor('settings', { section: 'general' }) },
      { id: 'workbench.action.toggleTheme', title: 'Toggle Light/Dark Theme', category: 'Preferences', run: () => saveSettings({ theme: themeById(state.settings.theme).scheme === 'light' ? 'dark' : 'light' }) },
      {
        id: 'workbench.action.selectTheme',
        title: 'Color Theme',
        category: 'Preferences',
        run: async () => {
          const cur = themeById(state.settings.theme).id;
          const t = await wb.pick(
            THEMES.map((x) => ({ id: x.id, label: x.label, description: `${x.id === cur ? 'current · ' : ''}${x.desc}`, icon: x.scheme === 'light' ? 'lightbulb' : 'color-mode' })),
            { placeholder: 'Select Color Theme' },
          );
          if (t && t.id !== cur) saveSettings({ theme: t.id });
        },
      },
      { id: 'workbench.action.zoomIn', title: 'Zoom In', category: 'View', run: () => window.mbDesktop?.zoom(0.5) },
      { id: 'workbench.action.zoomOut', title: 'Zoom Out', category: 'View', run: () => window.mbDesktop?.zoom(-0.5) },
      { id: 'workbench.action.zoomReset', title: 'Reset Zoom', category: 'View', run: () => window.mbDesktop?.zoom(0) },
      { id: 'workbench.action.reloadWindow', title: 'Reload Window', category: 'Developer', run: () => (window.mbDesktop ? window.mbDesktop.reload() : location.reload()) },
      { id: 'workbench.action.toggleDevTools', title: 'Toggle Developer Tools', category: 'Developer', run: () => window.mbDesktop?.devtools() },
      { id: 'workbench.action.quit', title: 'Exit', category: 'File', run: () => (window.mbDesktop ? window.mbDesktop.quit() : window.close()) },
      { id: 'extensions.catalog', title: 'Browse Plugin Catalog', category: 'Extensions', run: () => wb.openEditor('catalog') },
      {
        id: 'extensions.create',
        title: 'Create New Mindbase Extension...',
        category: 'Extensions',
        run: async () => {
          const name = await wb.prompt({ prompt: 'Extension name', placeholder: 'Designer' });
          if (!name) return;
          const x = await api.post('/api/extensions', { name });
          toast(`Created ${x.name} in ${x.dir}. It adds an activity bar view, an editor, a command, a chat mode and a skill.`, 'good');
          wb.openEditor('extension', { id: x.id, name: x.name });
        },
      },
      { id: 'extensions.openFolder', title: 'Open Extensions Folder', category: 'Extensions', run: () => api.get('/api/extensions').then((r) => api.post('/api/open', { app: 'explorer', path: r.dir })) },
      { id: 'git.sync', title: 'Sync with GitHub', category: 'Git', run: () => (needProject(), api.post(`/api/projects/${projectId}/git/sync`, {}).then(() => toast('Synced.', 'good'))) },
      { id: 'help.welcome', title: 'Welcome', category: 'Help', run: () => wb.openEditor('welcome') },
      { id: 'help.readme', title: 'Documentation', category: 'Help', run: () => wb.openEditor('doc', { name: 'README' }) },
      { id: 'help.extensionsGuide', title: 'How to Write Extensions', category: 'Help', run: () => wb.openEditor('doc', { name: 'EXTENSIONS' }) },
      { id: 'help.memoryGuide', title: 'How the Memory Works', category: 'Help', run: () => wb.openEditor('doc', { name: 'MEMORY' }) },
    ],
    [wb.active, wb.tabs, wb.chatKey, projectId, project, state.projects, state.settings.theme],
  );

  const embedded = !!window.mbDesktop?.native;
  return (
    <div className={embedded ? 'wb embedded' : 'wb'}>
      {!embedded && <TitleBar />}
      <div className="wb-main">
        {!embedded && <ActivityBar />}
        {layout.sidebar && (
          <>
            <aside className="sidebar" style={{ width: layout.sideWidth }}>
              {embedded && <button className="embedded-close" aria-label="Close side bar" onClick={() => setLayout({ sidebar: false })}><I name="close" /></button>}
              <SideBar onNewProject={(o) => setCreating(o || {})} />
            </aside>
            <Sash onDrag={(d) => setLayout((l) => ({ sideWidth: Math.max(170, Math.min(700, l.sideWidth + d)) }))} />
          </>
        )}
        {wb.chatGrid && <ChatGrid />}
        <div className="center" style={wb.chatGrid ? { display: 'none' } : undefined}>
          <EditorArea onNewProject={(o) => setCreating(o || {})} />
          {layout.panel && (
            <>
              <Sash dir="y" onDrag={(d) => setLayout((l) => ({ panelHeight: Math.max(90, Math.min(window.innerHeight - 200, l.panelHeight - d)) }))} />
              <section className="bpanel" style={{ height: layout.panelHeight }}>
                <BottomPanel />
              </section>
            </>
          )}
        </div>
        {!wb.chatGrid && layout.aux && (!embedded || wb.chatProject) && (
          <>
            <Sash onDrag={(d) => setLayout((l) => ({ auxWidth: Math.max(300, Math.min(900, l.auxWidth - d)) }))} />
            <aside className="auxbar" style={{ width: layout.auxWidth }}>
              {wb.chatProject ? (
                <ChatPanel key={wb.chatProject.id} project={wb.chatProject} where="aux" />
              ) : (
                <div className="view-empty" style={{ paddingTop: 40 }}>
                  <div className="row" style={{ color: 'var(--wb-fg-strong)', fontSize: 14 }}>
                    <I name="sparkle" className="spark" /> AI
                  </div>
                  <span>Starting the AI chat…</span>
                </div>
              )}
            </aside>
          </>
        )}
      </div>
      {!embedded && <StatusBar />}
      <QuickInput />
      {creating && (
        <NewProject
          key={creating.dir || (creating.clone ? 'clone' : 'new')}
          clone={!!creating.clone}
          initialDir={creating.dir}
          onClose={() => setCreating(null)}
          onCreated={(p) => {
            setCreating(null);
            wb.openProject(p.id);
          }}
        />
      )}
      <Toasts />
    </div>
  );
}

function Toasts() {
  const { state, dispatch } = useStore();
  const icon = { error: 'error', good: 'pass', info: 'info', warn: 'warning' };
  return (
    <div className="toasts" aria-live="polite">
      {state.toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
          <I name={icon[t.tone] || 'info'} />
          <span className="grow">{t.text}</span>
          {t.actions?.map((a) => (
            <button key={a.label} className="btn small" onClick={() => (a.run(), dispatch({ type: 'untoast', id: t.id }))}>
              {a.label}
            </button>
          ))}
          <button className="icon-btn" aria-label="Dismiss" onClick={() => dispatch({ type: 'untoast', id: t.id })}>
            <I name="close" />
          </button>
        </div>
      ))}
    </div>
  );
}
