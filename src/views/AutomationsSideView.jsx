// Automations side view: what is scheduled, when it last ran, and quick access to the Automations editor.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, Section, timeAgo } from '../workbench/parts.jsx';
import { describeSchedule } from '../editors/Automations.jsx';

export default function AutomationsSideView() {
  const { state, toast } = useStore();
  const wb = useWB();
  const [data, setData] = useState(null);
  const [gw, setGw] = useState(null);
  const load = () => {
    api.get('/api/automations').then(setData).catch(() => {});
    api.get('/api/gateway').then(setGw).catch(() => {});
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);
  const nameOf = (id) => (id === 'quick' ? 'Quick Chat' : state.projects.find((p) => p.id === id)?.name || id);
  const open = () => wb.openEditor('automations');
  const run = (j) =>
    api
      .post(`/api/automations/${j.id}/run`, {})
      .then((r) => (wb.openChat(j.projectId, r.session), load()))
      .catch((e) => toast(e.message, 'error'));

  return (
    <>
      <div className="pane-title">
        Automations
        <span className="grow" />
        <IconBtn icon="add" title="New Automation" onClick={open} />
        <IconBtn icon="refresh" title="Refresh" onClick={load} />
      </div>
      <div className="pane-body">
        <Section title="Scheduled" id="auto-sched">
          {!data ? (
            <div className="pad muted small-text">Loading…</div>
          ) : !data.schedules.length ? (
            <div className="pad muted small-text">
              Nothing scheduled.{' '}
              <button className="link-btn" onClick={open}>
                Create an automation
              </button>
            </div>
          ) : (
            data.schedules.map((j) => (
              <div key={j.id} className="list-row" onClick={() => (j.lastSession ? wb.openChat(j.projectId, j.lastSession) : open())} title={j.prompt}>
                <span className="t">
                  <I name={j.enabled ? 'watch' : 'circle-slash'} />
                  <span className="grow">{j.name}</span>
                  <IconBtn icon="play" title="Run now" onClick={(e) => (e.stopPropagation(), run(j))} />
                </span>
                <span className="s">
                  {describeSchedule(j.schedule)} · {nameOf(j.projectId)}
                  {j.lastRun ? ` · ${timeAgo(j.lastRun)}` : ''}
                </span>
              </div>
            ))
          )}
        </Section>
        <Section title="Heartbeat" id="auto-hb">
          {(data?.heartbeats || []).filter((h) => h.enabled).length ? (
            data.heartbeats
              .filter((h) => h.enabled)
              .map((h) => (
                <div key={h.projectId} className="list-row" onClick={open}>
                  <span className="t">
                    <I name="pulse" />
                    <span>{h.name}</span>
                  </span>
                  <span className="s">
                    every {h.minutes || 30} min, {h.from || '08:00'}–{h.to || '22:00'}
                    {h.lastRun ? ` · ${timeAgo(h.lastRun)}` : ''}
                  </span>
                </div>
              ))
          ) : (
            <div className="pad muted small-text">
              Off in all projects.{' '}
              <button className="link-btn" onClick={open}>
                Set up
              </button>
            </div>
          )}
        </Section>
        <Section title="Gateway" id="auto-gw">
          {['telegram', 'discord'].map((k) => {
            const st = gw?.status?.[k] || {};
            return (
              <div key={k} className="list-row" onClick={open}>
                <span className="t">
                  <I name={k === 'telegram' ? 'send' : 'comment-discussion'} />
                  <span>{k === 'telegram' ? 'Telegram' : 'Discord'}</span>
                </span>
                <span className="s">{st.state === 'on' ? st.bot : st.state === 'error' ? 'error' : st.state || 'off'}</span>
              </div>
            );
          })}
        </Section>
      </div>
    </>
  );
}
