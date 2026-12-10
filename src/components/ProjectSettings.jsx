// Settings of the open project: folder, chat defaults, memory engine, GitHub, removal from the list.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { Switch, EFFORTS, PERMS } from './ui.jsx';
import { ModelPicker } from './Models.jsx';
import GitPanel from './GitPanel.jsx';
import ProjectModels, { DEFAULT_PROJECT_MODELS } from './ProjectModels.jsx';

export default function ProjectSettings({ project }) {
  const { state, refresh, toast } = useStore();
  const wb = useWB();
  const [d, setD] = useState(project.config.defaults);
  const [bm, setBm] = useState(!!project.config.mcp?.basicMemory);
  const [models, setModels] = useState(() => (project.config.models?.length ? project.config.models : DEFAULT_PROJECT_MODELS));
  const [eng, setEng] = useState((project.config.mcp?.memory ?? project.config.mcp?.pamiec) !== false);

  const save = async (patch) => {
    try {
      await api.put(`/api/projects/${project.id}/config`, patch);
      wb.reloadProject();
      toast('Saved. Changes apply from the next message.', 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const setDefault = (k) => (e) => {
    const next = { ...d, [k]: e.target.value };
    setD(next);
    save({ defaults: next });
  };
  const open = (app, path = project.dir) => api.post('/api/open', { app, path }).catch((e) => toast(e.message, 'error'));
  const forget = async () => {
    if (!window.confirm(`Remove “${project.name}” from Mindbase? The files in its folder stay untouched.`)) return;
    try {
      await api.del(`/api/projects/${project.id}`);
      wb.openProject(null);
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section className="panel pad-panel" style={{ display: 'grid', gap: 10 }}>
        <h3 className="section-title" style={{ margin: 0 }}>
          Folder
        </h3>
        <code style={{ overflowWrap: 'anywhere' }}>{project.dir}</code>
        <div className="row">
          <button className="btn small" onClick={() => open('explorer')}>
            Open in File Explorer
          </button>
          <button className="btn small" onClick={() => open('code')}>
            Open in VS Code
          </button>
          {state.apps.filamental && (
            <button className="btn small" onClick={() => open('filamental', `${project.dir}\\memory`)}>
              Memory in Filamental
            </button>
          )}
          {state.apps.nimbalyst && (
            <button className="btn small" onClick={() => open('nimbalyst', project.dir)}>
              Open in Nimbalyst
            </button>
          )}
        </div>
      </section>
      <section className="panel pad-panel" style={{ display: 'grid', gap: 12 }}>
        <h3 className="section-title" style={{ margin: 0 }}>
          Chat defaults
        </h3>
        <div className="grid-3">
          <label className="field">
            <span>Model</span>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <ModelPicker
                provider={d.provider}
                model={d.model}
                onChange={(v) => {
                  const next = { ...d, ...v };
                  setD(next);
                  save({ defaults: next });
                }}
              />
            </div>
          </label>
          <label className="field">
            <span>Effort</span>
            <select className="select" value={d.effort} onChange={setDefault('effort')}>
              {EFFORTS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Permissions</span>
            <select className="select" value={d.permissionMode} onChange={setDefault('permissionMode')}>
              {PERMS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted small-text" style={{ margin: 0 }}>
          “YOLO” approves every tool call on its own (commands, edits, browser, MCP); only questions Claude asks you still wait for an answer. Use it in projects where nothing important can break.
        </p>
      </section>
      <section className="panel pad-panel" style={{ display: 'grid', gap: 12 }} id="project-models">
        <h3 className="section-title" style={{ margin: 0 }}>
          Models for this project
        </h3>
        <p className="muted small-text" style={{ margin: 0 }}>
          The chat's model button offers these models. The star sets the default for new chats.
        </p>
        <ProjectModels
          value={models}
          onChange={(next) => {
            setModels(next);
            save({ models: next });
          }}
          def={{ provider: d.provider, model: d.model }}
          onDefault={(m) => {
            const next = { ...d, provider: m.provider, model: m.model };
            setD(next);
            save({ defaults: next });
          }}
        />
      </section>
      <section className="panel pad-panel" style={{ display: 'grid', gap: 12 }}>
        <h3 className="section-title" style={{ margin: 0 }}>
          Memory
        </h3>
        <label className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <Switch
            checked={eng}
            onChange={(v) => {
              setEng(v);
              save({ mcp: { ...project.config.mcp, memory: v } });
            }}
            label="Mindbase memory"
          />
          <span>Mindbase memory (recommended): the memory_* tools and a memory brief at the start of every chat. Off: Claude keeps notes in memory/ as plain files.</span>
        </label>
        <label className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <Switch
            checked={bm}
            onChange={(v) => {
              setBm(v);
              save({ mcp: { ...project.config.mcp, basicMemory: v } });
            }}
            label="Basic Memory"
          />
          <span>Basic Memory: semantic search over the memory/ folder through an MCP server</span>
        </label>
      </section>
      <GitPanel project={project} />
      <section className="panel pad-panel" style={{ display: 'grid', gap: 10 }}>
        <h3 className="section-title" style={{ margin: 0 }}>
          Remove from Mindbase
        </h3>
        <p className="muted" style={{ margin: 0 }}>
          The project disappears from the list. The folder, PROJECT.md, memory and chat history stay on disk; add it again by choosing the same folder.
        </p>
        <button className="btn danger" style={{ justifySelf: 'start' }} onClick={forget}>
          Remove from Project List
        </button>
      </section>
    </div>
  );
}
