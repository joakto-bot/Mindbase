// Welcome page, in the spirit of VS Code's: start actions, recent projects and walkthroughs.
import { useEffect, useState } from 'react';
import { api, onServerEvent } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, timeAgo } from '../workbench/parts.jsx';

// null while loading, then true when an AI is connected (a signed-in subscription app or a provider with a key).
function useAiConfigured() {
  const [ok, setOk] = useState(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const [accounts, prov] = await Promise.all([api.get('/api/accounts').catch(() => null), api.get('/api/providers').catch(() => null)]);
      if (!alive || (!accounts && !prov)) return;
      setOk(!!(accounts || []).some((a) => a?.signedIn) || !!(prov?.providers || []).some((p) => p.hasKey));
    };
    check();
    const off = onServerEvent((m) => m.t === 'providers' && check());
    return () => {
      alive = false;
      if (typeof off === 'function') off();
    };
  }, []);
  return ok;
}

export default function Welcome({ onNewProject }) {
  const { state } = useStore();
  const wb = useWB();
  const configured = useAiConfigured();
  const byId = new Map(state.projects.map((p) => [p.id, p]));
  const recent = [...(state.settings.recentProjects || []).map((id) => byId.get(id)).filter(Boolean), ...state.projects.filter((p) => !(state.settings.recentProjects || []).includes(p.id))].slice(0, 8);
  const go = (fn) => () => {
    try {
      fn();
    } catch {
      // commands report their own errors
    }
  };
  return (
    <div className="page">
      <div className="row" style={{ gap: 14, marginBottom: 6 }}>
        <img src="/favicon.svg" alt="" width={44} height={44} />
        <div>
          <h1 style={{ margin: 0 }}>Mindbase</h1>
          <div className="muted">AI workbench with projects, plans, memory and extensions{state.version ? ` · v${state.version}` : ''}</div>
        </div>
      </div>
      <div className="welcome-grid" style={{ marginTop: 26 }}>
        <div>
          {configured === false && (
            <>
              <h2>Getting started</h2>
              <div className="link-list">
                <button onClick={() => wb.openEditor('settings', { section: 'models' })}>
                  <I name="account" /> 1. Connect an AI: add a subscription account or an API key…
                </button>
                <button onClick={() => wb.openEditor('settings', { section: 'general' })}>
                  <I name="settings-gear" /> 2. Review Settings
                </button>
                <button onClick={() => wb.openEditor('settings', { section: 'ai' })}>
                  <I name="extensions" /> 3. Choose AI Plugins and Skills
                </button>
                <button onClick={() => onNewProject()}>
                  <I name="new-folder" /> 4. Create something new: New Project…
                </button>
              </div>
            </>
          )}
          <h2>Start</h2>
          <div className="link-list">
            <button onClick={() => wb.runCommand('claude.quickChat')}>
              <I name="comment-discussion" /> Quick Chat (No Project)…
            </button>
            <button onClick={() => onNewProject()}>
              <I name="new-folder" /> New Project…
            </button>
            <button onClick={() => onNewProject({ clone: true })}>
              <I name="repo-clone" /> Clone Git Repository…
            </button>
            <button onClick={() => wb.runCommand('project.open')}>
              <I name="folder-opened" /> Open Project…
            </button>
            <button onClick={go(() => wb.runCommand('extensions.create'))}>
              <I name="extensions" /> Create an Extension…
            </button>
          </div>
          <h2>Recent</h2>
          {recent.length === 0 ? (
            <p className="muted">No projects yet. A project is a folder with a PROJECT.md plan, a memory, and its own set of plugins and skills.</p>
          ) : (
            <div className="link-list">
              {recent.map((p) => (
                <button key={p.id} onClick={() => wb.openProject(p.id)} title={p.dir}>
                  <I name="folder" /> <span style={{ whiteSpace: 'nowrap', flex: 'none' }}>{p.name}</span>
                  <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                    {p.dir}
                    {p.updatedAt ? ` · ${timeAgo(p.updatedAt)}` : ''}
                  </span>
                </button>
              ))}
            </div>
          )}
          <h2>Help</h2>
          <div className="link-list">
            <button onClick={() => wb.openEditor('doc', { name: 'README' })}>
              <I name="book" /> Documentation
            </button>
            <button onClick={() => wb.openEditor('doc', { name: 'EXTENSIONS' })}>
              <I name="extensions" /> How to Write Extensions
            </button>
            <button onClick={() => wb.openEditor('doc', { name: 'MEMORY' })}>
              <I name="circuit-board" /> How the Memory Works
            </button>
            <button onClick={() => wb.openEditor('settings', { section: 'ai' })}>
              <I name="settings-gear" /> AI Plugins and Skills
            </button>
            <button onClick={() => wb.runCommand('workbench.action.showCommands')}>
              <I name="keyboard" /> All Commands (Ctrl+Shift+P)
            </button>
          </div>
        </div>
        <div>
          <h2>Walkthroughs</h2>
          <div className="walk">
            <button className="walk-card" onClick={() => wb.focusChat()}>
              <I name="sparkle" />
              <b>Chat with your AI</b>
              <span>The chat on the right runs the AI you signed in to: Claude, ChatGPT, Gemini, GitHub Copilot, Qwen or an API provider. Plan mode, loops toward a goal and deep research are one click away under the message box. Auto picks the model for each message; Multi splits a task into parallel agents.</span>
            </button>
            <button className="walk-card" onClick={go(() => wb.runCommand('project.openPlan'))}>
              <I name="checklist" />
              <b>Plan with PROJECT.md</b>
              <span>Goals and tasks live in a Markdown file the AI reads and updates. Tick tasks, drag them on the board, or ask the AI to refine the plan.</span>
            </button>
            <button className="walk-card" onClick={go(() => wb.runCommand('memory.open'))}>
              <I name="circuit-board" />
              <b>Persistent memory</b>
              <span>Decisions and findings are saved as linked Markdown notes. See them as a constellation, 3D space, timeline, goal map or mosaic.</span>
            </button>
            <button className="walk-card" onClick={go(() => wb.runCommand('project.plugins'))}>
              <I name="extensions" />
              <b>Plugins and skills per project</b>
              <span>Turn on only what a project needs so sessions stay lean. Hover any plugin to see what it does and what it costs in tokens.</span>
            </button>
            <button className="walk-card" onClick={() => wb.revealView('extensions')}>
              <I name="symbol-misc" />
              <b>Build your own extensions</b>
              <span>Extensions add activity bar views, custom editors (like the bundled Designer), commands, chat modes and skills. They are plain HTML and JavaScript.</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
