// Extensions side view: Mindbase extensions (UI and chat modes) and, for the open project, which Claude Code
// plugins and skills load into its sessions. Hover any item for a plain-language explanation and its token cost.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, Section, useContextMenu } from '../workbench/parts.jsx';
import { Hint, Switch } from '../components/ui.jsx';

export default function ExtensionsView() {
  const { state, toast } = useStore();
  const wb = useWB();
  const [plugins, setPlugins] = useState(null);
  const [skills, setSkills] = useState(null);
  const [q, setQ] = useState('');
  const [openMenu, menuEl] = useContextMenu();
  const p = wb.project;

  const reload = () => {
    api.get('/api/plugins').then(setPlugins).catch(() => setPlugins([]));
    api.get('/api/skills').then(setSkills).catch(() => setSkills({ library: [], global: [] }));
  };
  useEffect(reload, []);

  const cfg = p?.config || { plugins: {}, skills: [], extensions: [] };
  const save = async (patch) => {
    try {
      await api.put(`/api/projects/${p.id}/config`, patch);
      wb.reloadProject();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const ql = q.trim().toLowerCase();
  const match = (x) => !ql || `${x.name} ${x.description || ''}`.toLowerCase().includes(ql);
  const installed = useMemo(() => (plugins || []).filter((x) => x.installed && match(x)), [plugins, ql]); // eslint-disable-line react-hooks/exhaustive-deps
  const available = useMemo(() => (ql ? (plugins || []).filter((x) => !x.installed && match(x)).slice(0, 40) : []), [plugins, ql]); // eslint-disable-line react-hooks/exhaustive-deps
  const exts = wb.extensions.filter(match);
  const tokens = useMemo(() => {
    let t = 0;
    for (const x of plugins || []) if (cfg.plugins[x.id]) t += x.details?.tokens || 0;
    for (const s of skills?.library || []) if (cfg.skills.includes(s.folder)) t += s.tokens;
    for (const s of skills?.global || []) t += s.tokens;
    return t;
  }, [plugins, skills, cfg]);

  const install = async (x) => {
    toast(`Installing ${x.name}…`);
    try {
      await api.post('/api/plugins/install', { id: x.id });
      toast(`${x.name} installed. Turn it on for the projects that need it.`, 'good');
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <>
      <div className="pane-title">
        Extensions
        <span className="actions">
          <IconBtn icon="settings-gear" title="AI Plugins and Skills: all settings" onClick={() => wb.openEditor('settings', { section: 'ai' })} />
          <IconBtn icon="library" title="Browse the plugin catalog" onClick={() => wb.openEditor('catalog')} />
          <IconBtn icon="new-file" title="Create a Mindbase extension" onClick={() => wb.runCommand('extensions.create')} />
          <IconBtn icon="refresh" title="Refresh" onClick={reload} />
          <IconBtn
            icon="ellipsis"
            title="More actions"
            onClick={(e) =>
              openMenu(e, [
                { label: 'Open Extensions Folder', run: () => wb.runCommand('extensions.openFolder') },
                { label: 'How to Write Extensions', run: () => wb.runCommand('help.extensionsGuide') },
                '-',
                { label: 'Plugins and Skills for This Project (full view)', run: () => wb.runCommand('project.plugins'), disabled: !p },
              ])
            }
          />
        </span>
      </div>
      <div className="side-filter">
        <input className="input" placeholder="Search extensions, plugins and skills" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="pane-body">
        {p && (
          <div className="view-empty" style={{ padding: '0 20px 8px', gap: 4 }}>
            <span className="small-text">
              Fixed cost of this project's Claude sessions: <b style={{ color: 'var(--wb-fg)' }}>≈{tokens} tokens</b>. Changes apply from the next message.
            </span>
          </div>
        )}
        <Section id="ext-mindbase" title={`Mindbase Extensions (${exts.length})`}>
          {exts.map((x) => (
            <div
              key={x.id}
              className="list-row"
              onClick={() => wb.openEditor('extension', { id: x.id, name: x.name })}
              onContextMenu={(e) =>
                openMenu(e, [
                  { label: x.enabled ? 'Disable' : 'Enable', run: () => api.put(`/api/extensions/${x.id}/enabled`, { enabled: !x.enabled }) },
                  { label: 'Reveal in File Explorer', run: () => api.post('/api/open', { app: 'explorer', path: x.dir }) },
                ])
              }
              style={{ gridTemplateColumns: '32px 1fr auto', display: 'grid', alignItems: 'center', columnGap: 8, opacity: x.enabled ? 1 : 0.6 }}
            >
              <I name={x.icon} style={{ fontSize: 26, color: 'var(--accent)' }} />
              <span style={{ minWidth: 0 }}>
                <span className="t">
                  <b style={{ fontWeight: 600 }}>{x.name}</b>
                  <span className="muted small-text">{x.version}</span>
                </span>
                <span className="s" style={{ display: 'block' }}>
                  {x.problems.length ? <span className="error-text">{x.problems[0]}</span> : x.description}
                </span>
              </span>
              {p && x.modes.length + x.skills.length > 0 ? (
                <span onClick={(e) => e.stopPropagation()} title="Chat modes and skills of this extension in this project">
                  <Switch
                    checked={(cfg.extensions || []).includes(x.id)}
                    disabled={!x.enabled || x.problems.length > 0}
                    label={`Use ${x.name} in this project`}
                    onChange={(on) => save({ extensions: on ? [...new Set([...(cfg.extensions || []), x.id])] : (cfg.extensions || []).filter((e) => e !== x.id) })}
                  />
                </span>
              ) : (
                <span />
              )}
            </div>
          ))}
        </Section>
        {p ? (
          <>
            <Section id="ext-plugins" title={`Claude Code Plugins (${installed.length})`}>
              {plugins === null && <div className="view-empty">Loading…</div>}
              {installed.map((x) => (
                <Hint key={x.id} item={{ key: x.id, kind: 'plugin', name: x.name, description: x.description, details: x.details }}>
                  <div className="list-row" style={{ display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', columnGap: 8 }}>
                    <span style={{ minWidth: 0 }}>
                      <span className="t">
                        <b style={{ fontWeight: 600 }}>{x.name}</b>
                        <span className="muted small-text">≈{x.details?.tokens ?? 0} tok</span>
                      </span>
                      <span className="s" style={{ display: 'block' }}>
                        {x.description}
                      </span>
                    </span>
                    <Switch checked={!!cfg.plugins[x.id]} label={`Plugin ${x.name}`} onChange={(on) => save({ plugins: { ...cfg.plugins, [x.id]: on } })} />
                  </div>
                </Hint>
              ))}
            </Section>
            <Section id="ext-skills" title={`Skills (${(skills?.library.length || 0) + (skills?.global.length || 0)})`}>
              {(skills?.library || []).filter(match).map((s) => (
                <Hint key={s.folder} item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
                  <div className="list-row" style={{ display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', columnGap: 8 }}>
                    <span style={{ minWidth: 0 }}>
                      <span className="t">
                        <b style={{ fontWeight: 600 }}>{s.name}</b>
                        <span className="muted small-text">≈{s.tokens} tok</span>
                      </span>
                      <span className="s" style={{ display: 'block' }}>
                        {s.description}
                      </span>
                    </span>
                    <Switch checked={cfg.skills.includes(s.folder)} label={`Skill ${s.name}`} onChange={(on) => save({ skills: on ? [...new Set([...cfg.skills, s.folder])] : cfg.skills.filter((f) => f !== s.folder) })} />
                  </div>
                </Hint>
              ))}
              {(skills?.global || []).filter(match).map((s) => (
                <Hint key={s.name} item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
                  <div className="list-row">
                    <span className="t">
                      <b style={{ fontWeight: 600 }}>{s.name}</b>
                      <span className="chip outline" title="Global skills load in every Claude session, also outside Mindbase">
                        always on
                      </span>
                    </span>
                    <span className="s">{s.description}</span>
                  </div>
                </Hint>
              ))}
            </Section>
          </>
        ) : (
          <div className="view-empty">Open a project to choose which Claude Code plugins and skills it uses.</div>
        )}
        {available.length > 0 && (
          <Section id="ext-available" title={`Available in Marketplaces (${available.length})`}>
            {available.map((x) => (
              <Hint key={x.id} item={{ key: x.id, kind: 'plugin', name: x.name, description: x.description, details: x.details }}>
                <div className="list-row" style={{ display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', columnGap: 8 }}>
                  <span style={{ minWidth: 0 }}>
                    <span className="t">
                      <b style={{ fontWeight: 600 }}>{x.name}</b>
                      <span className="muted small-text">{x.marketplace}</span>
                    </span>
                    <span className="s" style={{ display: 'block' }}>
                      {x.description}
                    </span>
                  </span>
                  <button className="btn small primary" onClick={() => install(x)}>
                    Install
                  </button>
                </div>
              </Hint>
            ))}
          </Section>
        )}
        {state.loaded && !ql && (
          <div className="view-empty">
            <button className="btn" onClick={() => wb.openEditor('catalog')}>
              <I name="library" /> Browse the plugin catalog
            </button>
          </div>
        )}
      </div>
      {menuEl}
    </>
  );
}
