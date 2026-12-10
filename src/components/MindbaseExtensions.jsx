// Mindbase extensions turned on for one project: their chat modes, skills and templates only load where enabled.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { Switch } from './ui.jsx';

export function MindbaseExtensionsSection({ project, onSaved }) {
  const { toast } = useStore();
  const wb = useWB();
  const [busy, setBusy] = useState(null);
  const enabled = new Set(project.config?.extensions || []);
  const list = wb.extensions;

  const toggle = async (id, on) => {
    const next = on ? [...enabled, id] : [...enabled].filter((x) => x !== id);
    try {
      await api.put(`/api/projects/${project.id}/config`, { extensions: next });
      onSaved?.();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const applyTpl = async (ext, t) => {
    setBusy(`${ext.id}/${t.id}`);
    try {
      const r = await api.post(`/api/projects/${project.id}/template`, { ext: ext.id, template: t.id });
      await wb.sendToChat(r.adaptPrompt, { newChat: true });
      toast(`Copied ${r.copied.length} files${r.skipped.length ? `, skipped ${r.skipped.length} that already exist` : ''}. Claude is adapting the template in a new chat.`, 'good');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel pad-panel" style={{ display: 'grid', gap: 10 }} aria-label="Mindbase extensions">
      <div className="row">
        <h3 className="section-title" style={{ margin: 0 }}>
          Mindbase extensions in this project
        </h3>
        <div className="grow" />
        <button className="btn ghost small" onClick={() => wb.revealView('extensions')}>
          Manage Extensions
        </button>
        <button className="btn small" onClick={() => wb.runCommand('extensions.create')}>
          New Extension
        </button>
      </div>
      <p className="muted small-text" style={{ margin: 0 }}>
        Extensions add views, editors, commands, chat modes, skills and templates. Views and editors are available everywhere; chat modes and skills load only in projects where you turn the extension on here, so they cost no tokens elsewhere.
      </p>
      {list.length === 0 ? (
        <p className="muted">No extensions yet. Create one with “New Extension”.</p>
      ) : (
        list.map((x) => (
          <div key={x.id} className="ext-row" style={{ alignItems: 'flex-start' }}>
            <Switch checked={enabled.has(x.id)} disabled={x.problems.length > 0 || !x.enabled} onChange={(v) => toggle(x.id, v)} label={`Use ${x.name} in this project`} />
            <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
              <div className="row">
                <b>{x.name}</b>
                <span className="muted small-text">v{x.version}</span>
                {!x.enabled && <span className="chip">disabled globally</span>}
              </div>
              <span className="muted small-text">{x.description}</span>
              <div className="chips">
                {x.modes.map((m) => (
                  <span className="chip" key={m.id} title={m.description}>
                    mode: {m.label}
                  </span>
                ))}
                {x.skills.map((s) => (
                  <span className="chip" key={s}>
                    skill: {s.split('/').pop()}
                  </span>
                ))}
                {x.templates.length > 0 && <span className="chip">{x.templates.length} templates</span>}
              </div>
              {x.problems.length > 0 && <span className="small-text error-text">Fix in extension.json: {x.problems.join('; ')}</span>}
              {enabled.has(x.id) && x.templates.length > 0 && (
                <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
                  {x.templates.map((t) => (
                    <div key={t.id} className="row">
                      {t.preview && <img src={t.preview} alt="" style={{ width: 72, height: 46, objectFit: 'cover', borderRadius: 4 }} />}
                      <div style={{ display: 'grid' }}>
                        <span>{t.name}</span>
                        <span className="muted small-text">{t.description}</span>
                      </div>
                      <div className="grow" />
                      <button className="btn small" disabled={busy === `${x.id}/${t.id}`} onClick={() => applyTpl(x, t)}>
                        Use Template
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
