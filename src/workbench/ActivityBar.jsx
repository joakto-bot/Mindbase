// Activity bar: built-in views plus views contributed by extensions, accounts/settings at the bottom.
import { useStore } from '../lib/store.jsx';
import { useWB } from './wb.jsx';
import { I, useContextMenu } from './parts.jsx';

export const BUILTIN_VIEWS = [
  { id: 'explorer', title: 'Explorer', icon: 'files', kb: 'Ctrl+Shift+E' },
  { id: 'search', title: 'Search', icon: 'search', kb: 'Ctrl+Shift+F' },
  { id: 'scm', title: 'Source Control', icon: 'source-control', kb: 'Ctrl+Shift+G' },
  { id: 'chats', title: 'Claude Chats', icon: 'comment-discussion', kb: 'Ctrl+Shift+Y' },
  { id: 'memory', title: 'Memory', icon: 'circuit-board', kb: 'Ctrl+Shift+M' },
  { id: 'automations', title: 'Automations', icon: 'watch' },
  { id: 'projects', title: 'Projects', icon: 'project' },
  { id: 'extensions', title: 'Extensions', icon: 'extensions', kb: 'Ctrl+Shift+X' },
];

export default function ActivityBar() {
  const { state } = useStore();
  const wb = useWB();
  const [openMenu, menuEl] = useContextMenu();
  const sessions = state.sessions[wb.projectId] || [];
  const waiting = sessions.filter((s) => s.status === 'permission').length;
  const running = sessions.filter((s) => s.status === 'running').length;
  const views = [...BUILTIN_VIEWS, ...wb.contrib.activity.map((a) => ({ id: a.key, title: a.title, icon: a.icon }))];

  return (
    <nav className="activitybar" aria-label="Views">
      <div className="group">
        {views.map((v) => (
          <button key={v.id} className="act" title={v.kb ? `${v.title} (${v.kb})` : v.title} aria-label={v.title} aria-pressed={wb.layout.sidebar && wb.layout.view === v.id} onClick={() => wb.showView(v.id)}>
            <I name={v.icon} />
            {v.id === 'chats' && (waiting > 0 || running > 0) && <span className={`badge ${waiting ? '' : 'claude'}`}>{waiting || running}</span>}
          </button>
        ))}
      </div>
      <div className="spacer" />
      <div className="group">
        <button
          className="act"
          title="Models and providers"
          aria-label="Models and providers"
          onClick={() => wb.openEditor('settings', { section: 'models' })}
        >
          <I name="account" />
        </button>
        <button
          className="act"
          title="Manage"
          aria-label="Manage"
          onClick={(e) =>
            openMenu(e, [
              { label: 'Command Palette...', kb: 'Ctrl+Shift+P', run: () => wb.setQuick({ mode: 'commands' }) },
              '-',
              { label: 'Settings', kb: 'Ctrl+,', run: () => wb.openEditor('settings', { section: 'general' }) },
              { label: 'AI Plugins and Skills', run: () => wb.openEditor('settings', { section: 'ai' }) },
              { label: 'Models and Providers', run: () => wb.openEditor('settings', { section: 'models' }) },
              { label: 'Extensions', kb: 'Ctrl+Shift+X', run: () => wb.revealView('extensions') },
              { label: 'Keyboard Shortcuts', run: () => wb.openEditor('welcome') },
              '-',
              { label: 'Toggle Light/Dark Theme', run: () => wb.runCommand('workbench.action.toggleTheme') },
            ])
          }
        >
          <I name="settings-gear" />
        </button>
      </div>
      {menuEl}
    </nav>
  );
}
