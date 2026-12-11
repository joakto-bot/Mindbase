// Status bar: project/remote, git branch and sync, AI activity and limits on the left; cursor,
// language, model and notifications on the right.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from './wb.jsx';
import { I, LANG_LABEL } from './parts.jsx';
import { useProviderName } from '../components/Models.jsx';

export const LIMIT_NAMES ={ five_hour: '5-hour window', seven_day: 'Weekly', seven_day_opus: 'Weekly (Opus)', default: 'Plan' };

export default function StatusBar() {
  const { state } = useStore();
  const wb = useWB();
  const [git, setGit] = useState(null);
  const pid = wb.projectId;
  const providerName = useProviderName();
  // the AI this project's chats start with (falls back to the first connected provider)
  const aiName = providerName(wb.project?.config?.defaults?.provider);
  useEffect(() => {
    if (!pid) return setGit(null);
    api.get(`/api/projects/${pid}/git`).then(setGit).catch(() => setGit(null));
  }, [pid, state.gitVersion[pid]]);

  const sessions = state.sessions[pid] || [];
  const running = sessions.filter((s) => s.status === 'running').length;
  const waiting = sessions.filter((s) => s.status === 'permission').length;
  const limits = Object.entries(state.limits || {}).filter(([k, v]) => k !== 'at' && v);
  const limitBad = limits.find(([, v]) => v.status && v.status !== 'allowed');
  const cur = wb.tabs.find((t) => t.id === wb.active);
  const c = cur?.type === 'file' && wb.cursor?.path === cur.input.path ? wb.cursor : null;

  return (
    <footer className={`statusbar ${!state.connected ? 'offline-bar' : ''}`}>
      <div className="left">
        <button className="sitem remote" title={pid ? `Project folder: ${wb.project?.dir}` : 'Open a project'} onClick={() => wb.runCommand('project.open')}>
          <I name="remote" />
          {wb.project ? wb.project.name : 'Open Project'}
        </button>
        {!state.connected && (
          <span className="sitem offline">
            <I name="debug-disconnect" /> Reconnecting…
          </span>
        )}
        {git?.repo && (
          <button className="sitem" title={git.remote ? `${git.remote}\nClick to sync now` : 'Local repository'} onClick={() => wb.revealView('scm')}>
            <I name="source-control" />
            {git.branch || 'detached'}
            {git.changes > 0 && '*'}
            {(git.ahead > 0 || git.behind > 0) && (
              <span>
                {' '}
                {git.behind}↓ {git.ahead}↑
              </span>
            )}
          </button>
        )}
        {git?.conflict && (
          <button className="sitem warn" onClick={() => wb.revealView('scm')}>
            <I name="warning" /> Merge conflict
          </button>
        )}
        {(running > 0 || waiting > 0) && (
          <button className="sitem claude" onClick={() => wb.revealView('chats')} title="AI chats in this project">
            <I name={waiting ? 'bell-dot' : 'loading'} className={waiting ? '' : 'codicon-modifier-spin'} />
            {waiting ? `${waiting} waiting for you` : `AI working${running > 1 ? ` (${running})` : ''}`}
          </button>
        )}
      </div>
      <div className="right">
        {c && (
          <span className="sitem" title="Go to Line">
            Ln {c.line}, Col {c.col}
          </span>
        )}
        {c && <span className="sitem">{LANG_LABEL[c.language] || c.language}</span>}
        {limits.length > 0 && (
          <button
            className={`sitem ${limitBad ? 'warn' : ''}`}
            onClick={() => wb.openEditor('settings', { section: 'usage' })}
            title={`${limits
              .map(([k, v]) => `${LIMIT_NAMES[k] || k}: ${v.status || 'unknown'}${v.resetsAt ? `, resets at ${new Date(v.resetsAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`)
              .join('\n')}\nClick for token usage statistics`}
          >
            <I name={limitBad ? 'warning' : 'dashboard'} /> {limitBad ? `Limit: ${String(limitBad[1].status).replace(/_/g, ' ')}` : 'Plan OK'}
          </button>
        )}
        <button className="sitem claude" title="AI accounts, models and providers" onClick={() => wb.openEditor('settings', { section: 'models' })}>
          <I name="sparkle" /> {aiName}
        </button>
        <button className="sitem" title="Toggle Light/Dark Theme" onClick={() => wb.runCommand('workbench.action.toggleTheme')}>
          <I name={state.settings.theme === 'light' ? 'color-mode' : 'color-mode'} />
        </button>
        <span className="sitem" title={state.toasts.length ? `${state.toasts.length} notifications` : 'No notifications'}>
          <I name={state.toasts.length ? 'bell-dot' : 'bell'} />
        </span>
      </div>
    </footer>
  );
}
