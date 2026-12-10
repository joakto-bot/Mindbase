// Extension details page: what it contributes, enable/disable, its README, and where its files live.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I } from '../workbench/parts.jsx';
import { Markdown } from '../components/ui.jsx';

export default function ExtensionDetail({ id }) {
  const { toast } = useStore();
  const wb = useWB();
  const x = wb.extensions.find((e) => e.id === id);
  const [readme, setReadme] = useState(null);
  useEffect(() => {
    if (!x) return;
    fetch(`/ext/${encodeURIComponent(x.folder)}/README.md`)
      .then((r) => (r.ok ? r.text() : ''))
      .then(setReadme)
      .catch(() => setReadme(''));
  }, [x?.folder, x?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!x) return <div className="page muted">The extension {id} is not installed.</div>;
  const c = x.contributes;
  const toggle = () => api.put(`/api/extensions/${encodeURIComponent(x.id)}/enabled`, { enabled: !x.enabled }).catch((e) => toast(e.message, 'error'));
  const inProject = wb.project?.config?.extensions?.includes(x.id);
  const toggleProject = () =>
    api
      .put(`/api/projects/${wb.project.id}/config`, { extensions: inProject ? wb.project.config.extensions.filter((e) => e !== x.id) : [...(wb.project.config.extensions || []), x.id] })
      .then(() => wb.reloadProject())
      .catch((e) => toast(e.message, 'error'));
  const rows = [
    ...c.activityBar.map((a) => ['Activity bar view', a.title, a.icon, () => wb.revealView(`ext:${x.id}:${a.id}`)]),
    ...c.editors.map((e) => ['Editor', `${e.title}${e.filePatterns.length ? ` (${e.filePatterns.join(', ')})` : ''}`, e.icon, () => wb.openExtEditor(x.id, e.id, {})]),
    ...c.panels.map((pn) => ['Panel', pn.title, 'layout-panel', () => wb.togglePanel(`ext:${x.id}:${pn.id}`)]),
    ...c.commands.map((cmd) => ['Command', cmd.title, 'symbol-event', () => wb.runCommand(cmd.id)]),
    ...x.modes.map((m) => ['Chat mode', m.label, m.icon || 'comment', null]),
    ...x.skills.map((s) => ['Skill', s.split('/').pop(), 'lightbulb', null]),
    ...x.templates.map((t) => ['Template', t.name, 'file-code', null]),
  ];
  return (
    <div className="page">
      <div className="row" style={{ gap: 16, alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div style={{ width: 72, height: 72, borderRadius: 8, display: 'grid', placeItems: 'center', background: 'rgba(128,128,128,0.12)', flex: 'none' }}>
          <I name={x.icon} style={{ fontSize: 40, color: 'var(--accent)' }} />
        </div>
        <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
          <h1 style={{ margin: 0 }}>{x.name}</h1>
          <div className="muted">
            {x.author || 'Local extension'} · v{x.version} · {x.bundled ? 'bundled with Mindbase' : 'user extension'}
          </div>
          <div>{x.description}</div>
          <div className="row" style={{ marginTop: 6 }}>
            <button className={`btn ${x.enabled ? '' : 'primary'}`} onClick={toggle}>
              {x.enabled ? 'Disable' : 'Enable'}
            </button>
            {wb.project && (x.modes.length > 0 || x.skills.length > 0 || x.templates.length > 0) && (
              <button className="btn" disabled={!x.enabled} onClick={toggleProject} title="Chat modes, skills and templates load only in projects where the extension is turned on">
                {inProject ? `Turn Off in ${wb.project.name}` : `Use in ${wb.project.name}`}
              </button>
            )}
            <button className="btn ghost" onClick={() => api.post('/api/open', { app: 'explorer', path: x.dir })}>
              Open Folder
            </button>
            <button className="btn ghost" onClick={() => api.post('/api/open', { app: 'code', path: x.dir })}>
              Edit in VS Code
            </button>
          </div>
        </div>
      </div>
      {x.problems.length > 0 && (
        <p className="note-warn" style={{ marginTop: 18 }}>
          Problems in extension.json: {x.problems.join('; ')}
        </p>
      )}
      <h2>Contributions</h2>
      {rows.length === 0 ? (
        <p className="muted">This extension contributes nothing yet. Edit its extension.json.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Kind</th>
              <th>Name</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(([kind, name, icon, run], i) => (
              <tr key={i}>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                  <I name={icon || 'circle-small'} /> {kind}
                </td>
                <td>{name}</td>
                <td style={{ textAlign: 'right' }}>
                  {run && x.enabled && (
                    <button className="btn small ghost" onClick={run}>
                      Open
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2>Details</h2>
      <dl className="kv">
        <dt>Identifier</dt>
        <dd>{x.id}</dd>
        <dt>Folder</dt>
        <dd style={{ overflowWrap: 'anywhere' }}>{x.dir}</dd>
      </dl>
      {readme && (
        <>
          <h2>README</h2>
          <Markdown text={readme} />
        </>
      )}
    </div>
  );
}
