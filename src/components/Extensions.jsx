// Per-project choice of plugins and skills, with hover explanations and token cost.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Hint, Switch } from './ui.jsx';
import { MindbaseExtensionsSection } from './MindbaseExtensions.jsx';

export const PRESETS = [
  {
    id: 'light',
    name: 'Light',
    text: 'Fewest tokens: code intelligence and context saving.',
    plugins: ['typescript-lsp@claude-plugins-official', 'context-mode@context-mode'],
    skills: [],
  },
  {
    id: 'web',
    name: 'Website',
    text: 'Interface design, a browser for checking the result, up-to-date docs.',
    plugins: ['typescript-lsp@claude-plugins-official', 'context-mode@context-mode', 'frontend-design@claude-plugins-official', 'playwright@claude-plugins-official', 'context7@claude-plugins-official'],
    skills: ['theme-factory', 'webapp-testing'],
    extensions: ['designer', 'ui-quality'],
  },
  {
    id: 'big',
    name: 'Large project',
    text: 'Full discipline: planning, TDD, reviewed subagents, clear project instructions.',
    plugins: [
      'typescript-lsp@claude-plugins-official',
      'context-mode@context-mode',
      'superpowers@claude-plugins-official',
      'frontend-design@claude-plugins-official',
      'playwright@claude-plugins-official',
      'context7@claude-plugins-official',
      'claude-md-management@claude-plugins-official',
    ],
    skills: ['webapp-testing'],
    extensions: ['designer', 'ui-quality'],
  },
];

export function useExtensions() {
  const [plugins, setPlugins] = useState(null);
  const [skills, setSkills] = useState(null);
  const reload = () => {
    api.get('/api/plugins').then((all) => setPlugins(all.filter((p) => p.installed)));
    api.get('/api/skills').then(setSkills);
  };
  useEffect(reload, []);
  return { plugins, skills, reload };
}

function Badges({ d }) {
  if (!d) return null;
  return (
    <>
      {d.skills?.length > 0 && <span className="chip">{d.skills.length} skills</span>}
      {d.agents?.length > 0 && <span className="chip">{d.agents.length} agents</span>}
      {d.commands?.length > 0 && <span className="chip">{d.commands.length} commands</span>}
      {d.hooks?.length > 0 && <span className="chip">hooks</span>}
      {d.mcp?.length > 0 && <span className="chip">MCP</span>}
      {d.lsp?.length > 0 && <span className="chip">LSP</span>}
    </>
  );
}

export function costOf(value, plugins, skills) {
  let tokens = 0;
  for (const p of plugins || []) if (value.plugins[p.id]) tokens += p.details?.tokens || 0;
  for (const s of skills?.library || []) if (value.skills.includes(s.folder)) tokens += s.tokens;
  for (const s of skills?.global || []) tokens += s.tokens;
  return tokens;
}

// value: { plugins: {id: bool}, skills: [folder] }
export function ExtensionPicker({ value, onChange, plugins, skills, onMoveSkill }) {
  const setPlugin = (id, on) => onChange({ ...value, plugins: { ...value.plugins, [id]: on } });
  const setSkill = (folder, on) => onChange({ ...value, skills: on ? [...new Set([...value.skills, folder])] : value.skills.filter((s) => s !== folder) });
  if (!plugins || !skills) return <p className="muted">Loading plugins and skills…</p>;
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section>
        <h3 className="section-title">Plugins</h3>
        <div className="panel">
          {plugins.length === 0 && <p className="muted" style={{ padding: 14 }}>No plugins installed. Add some from the catalog.</p>}
          {plugins.map((p) => (
            <Hint key={p.id} item={{ key: p.id, kind: 'plugin', name: p.name, description: p.description, details: p.details }}>
              <div className="ext-row">
                <Switch checked={!!value.plugins[p.id]} onChange={(on) => setPlugin(p.id, on)} label={`Plugin ${p.name}`} />
                <div style={{ minWidth: 0 }}>
                  <div className="nm">
                    {p.name}
                    <Badges d={p.details} />
                  </div>
                  <div className="ds">{p.description}</div>
                </div>
                <span className="muted small-text num" title="Estimated fixed cost per session">
                  ≈{p.details?.tokens ?? 0} tok
                </span>
              </div>
            </Hint>
          ))}
        </div>
      </section>
      <section>
        <h3 className="section-title">Library skills</h3>
        <div className="panel">
          {skills.library.length === 0 && <p className="muted" style={{ padding: 14 }}>The library is empty. Import skills from the catalog.</p>}
          {skills.library.map((s) => (
            <Hint key={s.folder} item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
              <div className="ext-row">
                <Switch checked={value.skills.includes(s.folder)} onChange={(on) => setSkill(s.folder, on)} label={`Skill ${s.name}`} />
                <div style={{ minWidth: 0 }}>
                  <div className="nm">{s.name}</div>
                  <div className="ds">{s.description}</div>
                </div>
                <span className="muted small-text num">≈{s.tokens} tok</span>
              </div>
            </Hint>
          ))}
        </div>
        {skills.global.length > 0 && (
          <>
            <h3 className="section-title" style={{ marginTop: 18 }}>
              Global skills
            </h3>
            <p className="muted small-text" style={{ marginTop: -4 }}>
              They load in every AI session, also outside Mindbase. Move them to the library to turn them on only where they are needed.
            </p>
            <div className="panel">
              {skills.global.map((s) => (
                <Hint key={s.name} item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
                  <div className="ext-row">
                    <span className="chip">always</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="nm">{s.name}</div>
                      <div className="ds">{s.description}</div>
                    </div>
                    {onMoveSkill ? (
                      <button className="btn small" onClick={() => onMoveSkill(s.dir.split(/[\\/]/).pop(), 'library')}>
                        Move to Library
                      </button>
                    ) : (
                      <span className="muted small-text num">≈{s.tokens} tok</span>
                    )}
                  </div>
                </Hint>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export function PresetPicker({ plugins, onPick, current }) {
  const installed = new Set((plugins || []).map((p) => p.id));
  return (
    <div className="grid-3">
      {PRESETS.map((pr) => (
        <button
          key={pr.id}
          type="button"
          className="preset"
          aria-pressed={current === pr.id}
          onClick={() =>
            onPick(pr.id, {
              plugins: Object.fromEntries(pr.plugins.filter((id) => installed.has(id)).map((id) => [id, true])),
              skills: pr.skills,
              extensions: pr.extensions || [],
            })
          }
        >
          <b>{pr.name}</b>
          <span>{pr.text}</span>
        </button>
      ))}
    </div>
  );
}

// The project tab: edit this project's set, see the fixed cost.
export default function ExtensionsTab({ project, onSaved, onCatalog }) {
  const { toast } = useStore();
  const { plugins, skills, reload } = useExtensions();
  const [value, setValue] = useState({ plugins: project.config.plugins || {}, skills: project.config.skills || [] });
  const [saving, setSaving] = useState(false);

  const save = async (next) => {
    setValue(next);
    setSaving(true);
    try {
      await api.put(`/api/projects/${project.id}/config`, next);
      onSaved?.();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };
  const moveSkill = async (folder, to) => {
    try {
      await api.post('/api/skills/move', { folder, to });
      reload();
      toast(`Skill ${folder} is now in the library. Turn it on in the projects that need it.`, 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const tokens = useMemo(() => costOf(value, plugins, skills), [value, plugins, skills]);
  const nPlugins = Object.values(value.plugins).filter(Boolean).length;

  return (
    <div className="pad" style={{ display: 'grid', gap: 20 }}>
      <div className="panel summary-strip">
        <div>
          <div className="big">{nPlugins}</div>
          <div className="lbl">plugins in this project</div>
        </div>
        <div>
          <div className="big">{value.skills.length + (skills?.global.length || 0)}</div>
          <div className="lbl">skills (including global)</div>
        </div>
        <div>
          <div className="big">≈{tokens}</div>
          <div className="lbl">tokens of fixed cost per session</div>
        </div>
        <div className="grow" />
        <div className="row">
          {saving && <span className="muted small-text">Saving…</span>}
          <button className="btn" onClick={onCatalog}>
            Find More in the Catalog
          </button>
        </div>
      </div>
      <div>
        <h3 className="section-title">Presets</h3>
        <PresetPicker
          plugins={plugins}
          onPick={async (_, { extensions, ...v }) => {
            await save(v);
            if (extensions?.length) {
              await api.put(`/api/projects/${project.id}/config`, { extensions: [...new Set([...(project.config.extensions || []), ...extensions])] }).catch(() => {});
              onSaved?.();
            }
          }}
        />
      </div>
      <p className="muted small-text" style={{ margin: 0 }}>
        Changes apply from the next message: Mindbase then restarts AI with the new set and resumes the same chat. Hover a plugin or skill to see what it does.
      </p>
      <ExtensionPicker value={value} onChange={save} plugins={plugins} skills={skills} onMoveSkill={moveSkill} />
      <MindbaseExtensionsSection project={project} onSaved={onSaved} />
    </div>
  );
}
