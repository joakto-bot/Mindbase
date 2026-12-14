// Custom title bar: app menus, the command center and layout toggles. The window controls are drawn by the OS.
import { useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { useWB } from './wb.jsx';
import { I, Menu } from './parts.jsx';
import { KEYS } from './Workbench.jsx';

const exec = (cmd) => () => document.execCommand(cmd);

export default function TitleBar() {
  const { state } = useStore();
  const wb = useWB();
  const [open, setOpen] = useState(null); // { name, x, y }
  const run = (id) => () => wb.runCommand(id);
  const item = (label, id, extra = {}) => ({ label, kb: KEYS[id], run: run(id), ...extra });
  const noProject = !wb.projectId;

  const MENUS = {
    File: [
      item('New File...', 'workbench.action.files.newFile', { disabled: noProject }),
      ...(window.mbDesktop ? [item('New Window', 'window.new')] : []),
      item('New Project...', 'project.new'),
      item('Open Project...', 'project.open'),
      item('Clone Git Repository...', 'project.clone'),
      '-',
      item('Save', 'workbench.action.files.save'),
      item('Save All', 'workbench.action.files.saveAll'),
      '-',
      item('Preferences: Settings', 'workbench.action.openSettings'),
      item('AI Accounts and Models', 'claude.models'),
      item('AI Plugins and Skills', 'claude.aiPlugins'),
      '-',
      item('Close Editor', 'workbench.action.closeActiveEditor'),
      item('Close Project', 'project.close', { disabled: noProject }),
      '-',
      item('Exit Mindbase', 'workbench.action.quit'),
    ],
    Edit: [
      { label: 'Undo', kb: 'Ctrl+Z', run: exec('undo') },
      { label: 'Redo', kb: 'Ctrl+Y', run: exec('redo') },
      '-',
      { label: 'Cut', kb: 'Ctrl+X', run: exec('cut') },
      { label: 'Copy', kb: 'Ctrl+C', run: exec('copy') },
      { label: 'Paste', kb: 'Ctrl+V', run: () => navigator.clipboard.readText().then((t) => document.execCommand('insertText', false, t)).catch(() => {}) },
      '-',
      item('Find in Files', 'workbench.view.search', { disabled: noProject }),
    ],
    View: [
      item('Command Palette...', 'workbench.action.showCommands'),
      '-',
      item('Explorer', 'workbench.view.explorer'),
      item('Search', 'workbench.view.search'),
      item('Source Control', 'workbench.view.scm'),
      item('Memory', 'workbench.view.memory'),
      item('AI Chats', 'workbench.view.chats'),
      item('Extensions', 'workbench.view.extensions'),
      '-',
      item('Primary Side Bar', 'workbench.action.toggleSidebarVisibility'),
      item('AI Chat Side Bar', 'workbench.action.toggleAuxiliaryBar'),
      item('Panel', 'workbench.action.togglePanel'),
      '-',
      item('Toggle Light/Dark Theme', 'workbench.action.toggleTheme'),
      item('Zoom In', 'workbench.action.zoomIn'),
      item('Zoom Out', 'workbench.action.zoomOut'),
      item('Reset Zoom', 'workbench.action.zoomReset'),
    ],
    Go: [item('Go to File...', 'workbench.action.quickOpen', { disabled: noProject }), item('Next Editor', 'workbench.action.nextEditor'), item('Previous Editor', 'workbench.action.previousEditor')],
    Project: [
      item('Open Plan (PROJECT.md)', 'project.openPlan', { disabled: noProject }),
      item('Memory Graph', 'memory.open', { disabled: noProject }),
      item('Plugins and Skills for This Project', 'project.plugins', { disabled: noProject }),
      item('Project Settings', 'project.settings', { disabled: noProject }),
      '-',
      item('Sync with GitHub', 'git.sync', { disabled: noProject }),
      item('Reveal Project Folder in File Explorer', 'project.revealInExplorer', { disabled: noProject }),
    ],
    AI: [
      item('New Chat', 'claude.newChat'),
      item('New Quick Chat (No Project)', 'claude.quickChat'),
      item('Focus Chat Input', 'claude.focusChat'),
      item('Open Current Chat in Editor', 'claude.openChatInEditor'),
      '-',
      item('Plan a Task...', 'claude.plan'),
      item('Start a Loop Toward a Goal...', 'claude.loop', { disabled: noProject }),
      item('Deep Research...', 'claude.research'),
      item('Multi: Lead Agent with Sub-agents...', 'claude.multi', { disabled: noProject }),
      '-',
      item('AI Accounts and Models', 'claude.models'),
      item('AI Plugins and Skills', 'claude.aiPlugins'),
      item('Browse Plugin Catalog', 'extensions.catalog'),
    ],
    Terminal: [item('New Terminal', 'workbench.action.terminal.new'), item('Toggle Terminal', 'workbench.action.terminal.toggle')],
    Help: [
      item('Welcome', 'help.welcome'),
      item('Documentation', 'help.readme'),
      item('How to Write Extensions', 'help.extensionsGuide'),
      item('How the Memory Works', 'help.memoryGuide'),
      '-',
      item('Toggle Developer Tools', 'workbench.action.toggleDevTools'),
      item('Reload Window', 'workbench.action.reloadWindow'),
      '-',
      { label: `Mindbase ${state.version || ''}`, disabled: true },
    ],
  };

  const show = (name) => (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setOpen(open?.name === name ? null : { name, x: r.left, y: r.bottom + 2 });
  };
  const project = wb.project;
  const running = (state.sessions[wb.projectId] || []).filter((s) => s.status === 'running' || s.status === 'permission').length;

  return (
    <header className="titlebar">
      <div className="logo">
        <img src="/favicon.svg" alt="Mindbase" />
      </div>
      <nav className="menubar" aria-label="Menu">
        {Object.keys(MENUS).map((name) => (
          <button key={name} aria-expanded={open?.name === name} onClick={show(name)} onMouseEnter={(e) => open && open.name !== name && show(name)(e)}>
            {name}
          </button>
        ))}
      </nav>
      <button className="command-center" onClick={() => wb.setQuick({ mode: wb.projectId ? 'files' : 'commands' })} title="Search files by name (Ctrl+P), or type > for commands">
        <I name="search" style={{ fontSize: 14 }} />
        <span>{project ? project.name : 'Mindbase'}</span>
        {running > 0 && (
          <span className="row" style={{ gap: 4, color: 'var(--claude)' }}>
            <span className="dot running" /> AI working
          </span>
        )}
      </button>
      <div className="layout-controls">
        <button className="icon-btn" title="Toggle Primary Side Bar (Ctrl+B)" aria-pressed={wb.layout.sidebar} onClick={run('workbench.action.toggleSidebarVisibility')}>
          <I name={wb.layout.sidebar ? 'layout-sidebar-left' : 'layout-sidebar-left-off'} />
        </button>
        <button className="icon-btn" title="Toggle Panel (Ctrl+J)" aria-pressed={wb.layout.panel} onClick={run('workbench.action.togglePanel')}>
          <I name={wb.layout.panel ? 'layout-panel' : 'layout-panel-off'} />
        </button>
        <button className="icon-btn" title="Toggle AI Chat (Ctrl+Alt+B)" aria-pressed={wb.layout.aux} onClick={run('workbench.action.toggleAuxiliaryBar')}>
          <I name={wb.layout.aux ? 'layout-sidebar-right' : 'layout-sidebar-right-off'} />
        </button>
      </div>
      {open && <Menu x={open.x} y={open.y} items={MENUS[open.name]} onClose={() => setOpen(null)} minWidth={260} />}
    </header>
  );
}
