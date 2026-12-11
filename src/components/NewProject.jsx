// New project dialog: name, folder (or a GitHub repo to clone), goals, plugin set, chat defaults.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Modal, Switch, EFFORTS, PERMS } from './ui.jsx';
import { ExtensionPicker, PresetPicker, useExtensions, costOf } from './Extensions.jsx';
import ProjectModels, { DEFAULT_PROJECT_MODELS } from './ProjectModels.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I } from '../workbench/parts.jsx';

const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
const repoName = (url) => (/([^/]+?)(\.git)?\/?$/.exec(url.trim()) || [])[1] || '';

export default function NewProject({ onClose, onCreated, clone = false, initialDir = '' }) {
  const { state, refresh, toast } = useStore();
  const { plugins, skills } = useExtensions();
  const wb = useWB();
  const [models, setModels] = useState(() => state.settings['ai.newProjectModels'] || DEFAULT_PROJECT_MODELS);
  const [mbExt, setMbExt] = useState([]);
  const [f, setF] = useState({ name: initialDir ? initialDir.split(/[\\/]/).filter(Boolean).pop() || '' : '', dir: initialDir, cloneUrl: '', mainGoal: '', goals: '', tasks: '', context: '', model: 'opus', provider: 'subscription', effort: 'high', permissionMode: 'acceptEdits', git: true, basicMemory: false, planWithClaude: !clone });
  const [ext, setExt] = useState(() => {
    const { extensions, ...rest } = state.settings['ai.newProjectSet'] || {};
    return { plugins: {}, skills: [], ...rest };
  });
  const [preset, setPreset] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dirTouched, setDirTouched] = useState(!!initialDir);
  const [more, setMore] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const defaultDir = (name) => (name && state.home ? `${state.home}\\Documents\\projects\\${slug(name)}` : '');

  const onName = (e) => {
    const name = e.target.value;
    setF((x) => ({ ...x, name, dir: dirTouched ? x.dir : defaultDir(name) }));
  };
  const onClone = (e) => {
    const cloneUrl = e.target.value;
    setF((x) => {
      const name = x.name || repoName(cloneUrl);
      return { ...x, cloneUrl, name, dir: dirTouched ? x.dir : defaultDir(name) };
    });
  };
  const pick = async () => {
    const { path } = await api.post('/api/pick-folder');
    if (path) {
      setDirTouched(true);
      setF((x) => ({ ...x, dir: path, name: x.name || path.split(/[\\/]/).pop() }));
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const p = await api.post('/api/projects', { ...f, ...ext, extensions: mbExt, models });
      await refresh();
      if (f.planWithClaude) {
        const m = await api.post(`/api/projects/${p.id}/send`, {
          mode: 'plan',
          text: 'Read PROJECT.md. Ask me the most important clarifying questions (if needed), then propose a refined plan: the main goal with a done criterion, 3–7 goals with subtasks, and the order of work. If a brainstorming skill is available (e.g. superpowers:brainstorming), use it. After I approve, save the plan to PROJECT.md in its current format and create the first memory notes.',
          options: { model: f.model, provider: f.provider, effort: f.effort, permissionMode: 'plan' },
          planKickoff: true, // after approval the plan is executed in a fresh chat
        });
        localStorage.setItem(`mb-chat:${p.id}`, m.key);
      }
      toast(`Project “${p.name}” is ready.`, 'good');
      onCreated(p);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={clone ? 'Clone Git Repository' : 'New Project'}
      onClose={onClose}
      width={980}
      footer={
        <>
          <span className="muted small-text grow">Fixed cost of the chosen set: about {costOf(ext, plugins, skills)} tokens per session.</span>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !f.name.trim() || !f.dir.trim() || (clone && !f.cloneUrl.trim())} onClick={create}>
            {busy ? (clone ? 'Cloning…' : 'Creating…') : clone ? 'Clone and Open' : 'Create Project'}
          </button>
        </>
      }
    >
      {clone && (
        <label className="field">
          <span>Repository URL</span>
          <input className="input" value={f.cloneUrl} onChange={onClone} placeholder="https://github.com/user/project.git" autoFocus />
          <small>Mindbase clones the repository into the folder below (it must be empty or new) and keeps pulling changes from it. Turn on pushing in Source Control.</small>
        </label>
      )}
      <div className="grid-2">
        <label className="field">
          <span>Name</span>
          <input className="input" value={f.name} onChange={onName} placeholder="e.g. Ceramics Shop" autoFocus={!clone} />
        </label>
        <label className="field">
          <span>Folder</span>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input
              className="input"
              value={f.dir}
              onChange={(e) => {
                setDirTouched(true);
                set('dir')(e);
              }}
              placeholder="C:\\Users\\…\\projects\\name"
            />
            <button className="btn" type="button" onClick={pick}>
              Browse…
            </button>
          </div>
          <small>It can be an existing folder with code. Mindbase adds PROJECT.md and the memory/ and research/ folders, and deletes nothing.</small>
        </label>
      </div>
      <label className="field">
        <span>Main goal</span>
        <textarea className="textarea" value={f.mainGoal} onChange={set('mainGoal')} placeholder="What should be built, and how will you know it is finished?" />
      </label>
      <div className="grid-2">
        <label className="field">
          <span>Goals (one per line)</span>
          <textarea className="textarea" value={f.goals} onChange={set('goals')} placeholder={'Home page with the catalog\nCart and payments\nAdmin panel'} />
        </label>
        <label className="field">
          <span>First tasks (one per line)</span>
          <textarea className="textarea" value={f.tasks} onChange={set('tasks')} placeholder={'Choose the stack\nPrepare a mockup'} />
        </label>
      </div>
      <label className="field">
        <span>Context</span>
        <textarea className="textarea" value={f.context} onChange={set('context')} placeholder="Who it is for, constraints, technologies, links, examples you like." />
      </label>
      {!clone && (
        <label className="field">
          <span>Also clone a GitHub repository (optional)</span>
          <input className="input" value={f.cloneUrl} onChange={onClone} placeholder="https://github.com/user/project.git (the folder must then be empty)" />
        </label>
      )}

      <div>
        <h3 className="section-title">Plugins and skills for this project</h3>
        <PresetPicker
          plugins={plugins}
          current={preset}
          onPick={(id, { extensions, ...v }) => {
            setPreset(id);
            setExt(v);
            setMbExt(extensions || []);
          }}
        />
      </div>
      {wb.extensions.length > 0 && (
        <div>
          <h3 className="section-title">Mindbase extensions</h3>
          <div className="np-ext">
            {wb.extensions.map((x) => {
              const on = mbExt.includes(x.id);
              const off = x.problems.length > 0 || !x.enabled;
              return (
                <button key={x.id} type="button" className="preset" aria-pressed={on} disabled={off} onClick={() => setMbExt((l) => (on ? l.filter((i) => i !== x.id) : [...l, x.id]))}>
                  <b>
                    <I name={x.icon || 'extensions'} /> {x.name} {on && <I name="check" />}
                  </b>
                  <span>{x.description}</span>
                  {x.modes.length > 0 && <span className="muted small-text">Chat mode: {x.modes.map((m) => m.label).join(', ')}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <button className="btn ghost small" style={{ justifySelf: 'start' }} onClick={() => setMore(!more)}>
        {more ? 'Hide the individual plugins and skills' : 'Choose individual plugins and skills…'}
      </button>
      {more && (
        <ExtensionPicker
          value={ext}
          onChange={(v) => {
            setPreset(null);
            setExt(v);
          }}
          plugins={plugins}
          skills={skills}
        />
      )}

      <div>
        <h3 className="section-title">Models for this project</h3>
        <p className="muted small-text" style={{ marginTop: -4 }}>
          Choose the models this project's chats can switch between; the star marks the default for new chats. Add another API to bring in more models.
        </p>
        <ProjectModels value={models} onChange={setModels} def={{ provider: f.provider, model: f.model }} onDefault={(m) => setF((x) => ({ ...x, provider: m.provider, model: m.model }))} />
      </div>
      <div className="grid-2">
        <label className="field">
          <span>Effort</span>
          <select className="select" value={f.effort} onChange={set('effort')}>
            {EFFORTS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Permissions</span>
          <select className="select" value={f.permissionMode} onChange={set('permissionMode')}>
            {PERMS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid-3">
        <label className="row">
          <Switch checked={f.planWithClaude} onChange={set('planWithClaude')} label="Refine the plan with Claude" />
          <span>Refine the plan with Claude right away (Plan mode)</span>
        </label>
        <label className="row">
          <Switch checked={f.git} onChange={set('git')} label="Git repository" />
          <span>Initialize a git repository</span>
        </label>
        <label className="row">
          <Switch checked={f.basicMemory} onChange={set('basicMemory')} label="Basic Memory" />
          <span>Connect Basic Memory to the memory folder</span>
        </label>
      </div>
    </Modal>
  );
}
