// All Mindbase projects with progress, running AI chats and quick actions.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, useContextMenu } from '../workbench/parts.jsx';

export default function ProjectsView({ onNewProject }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const [openMenu, menuEl] = useContextMenu();
  const [filter, setFilter] = useState('');
  const list = state.projects.filter((p) => !filter || p.name.toLowerCase().includes(filter.toLowerCase()));
  const running = (pid) => (state.sessions[pid] || []).some((s) => s.status === 'running' || s.status === 'permission');

  const forget = async (p) => {
    if (!window.confirm(`Remove "${p.name}" from Mindbase?\n\nThe folder and its files stay on disk; you can add it again later.`)) return;
    if (p.id === wb.projectId) wb.openProject(null);
    await api.del(`/api/projects/${p.id}`).catch((e) => toast(e.message, 'error'));
  };
  return (
    <>
      <div className="pane-title">
        Projects
        <span className="actions">
          <IconBtn icon="add" title="New Project (Ctrl+Shift+Alt+N)" onClick={() => onNewProject()} />
          <IconBtn icon="repo-clone" title="Clone Git Repository" onClick={() => onNewProject({ clone: true })} />
        </span>
      </div>
      {state.projects.length > 4 && (
        <div className="side-filter">
          <input className="input" placeholder="Filter projects" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
      )}
      <div className="pane-body">
        {list.map((p) => {
          const pct = p.progress.total ? Math.round((p.progress.done / p.progress.total) * 100) : 0;
          return (
            <div
              key={p.id}
              className="list-row"
              aria-selected={p.id === wb.projectId}
              onClick={(e) => e.ctrlKey && window.mbDesktop ? window.mbDesktop.newWindow(p.id) : wb.openProject(p.id)}
              onContextMenu={(e) =>
                openMenu(e, [
                  { label: 'Open', run: () => wb.openProject(p.id) },
                  ...(window.mbDesktop ? [{ label: 'Open in New Window', run: () => window.mbDesktop.newWindow(p.id) }] : []),
                  { label: 'Reveal in File Explorer', run: () => api.post('/api/open', { app: 'explorer', path: p.dir }) },
                  { label: 'Open in VS Code', run: () => api.post('/api/open', { app: 'code', path: p.dir }) },
                  '-',
                  { label: 'Remove from Mindbase...', run: () => forget(p) },
                ])
              }
              title={p.dir}
            >
              <span className="t">
                <I name={p.id === wb.projectId ? 'folder-opened' : 'folder'} className="fi folder" />
                <span style={{ fontWeight: p.id === wb.projectId ? 600 : 400 }}>{p.name}</span>
                {running(p.id) && <span className="dot running" title="AI is working" />}
              </span>
              {p.mainGoal && <span className="s">{p.mainGoal}</span>}
              <span className="s row" style={{ gap: 6 }}>
                <span style={{ flex: 'none', width: 60, height: 3, background: 'var(--wb-input)', borderRadius: 2, overflow: 'hidden' }} title={`${p.progress.done} of ${p.progress.total} tasks done`}>
                  <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: 'var(--s-good)' }} />
                </span>
                {p.progress.done}/{p.progress.total} tasks
              </span>
            </div>
          );
        })}
        {state.projects.length === 0 && (
          <div className="view-empty">
            <span>No projects yet. A project is a folder with a goal and a plan; the AI works inside it with its own memory.</span>
            <button className="btn primary" onClick={() => onNewProject()}>
              New Project
            </button>
          </div>
        )}
      </div>
      {menuEl}
    </>
  );
}
