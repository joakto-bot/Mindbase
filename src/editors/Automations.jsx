// Automations: scheduled prompts, the per-project heartbeat (HEARTBEAT.md), the Telegram/Discord gateway and
// background mode. Everything runs as ordinary Mindbase chats, so every run can be opened and continued.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, timeAgo } from '../workbench/parts.jsx';
import { Switch } from '../components/ui.jsx';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PERM_OPTS = [
  ['acceptEdits', 'Edit files, ask before commands'],
  ['bypassPermissions', 'Do everything without asking'],
  ['default', 'Ask before every change'],
  ['plan', 'Read only (plan, no changes)'],
];

export function describeSchedule(s) {
  if (!s) return '';
  if (s.type === 'interval') {
    const m = Number(s.minutes) || 60;
    return m % 60 === 0 ? `every ${m / 60 === 1 ? 'hour' : `${m / 60} hours`}` : `every ${m} min`;
  }
  if (s.type === 'daily') {
    const days = Array.isArray(s.days) && s.days.length && s.days.length < 7 ? s.days.map((d) => DAYS[d]).join(', ') : 'every day';
    return `${days} at ${s.time || '09:00'}`;
  }
  return `cron ${s.expr}`;
}

const EMPTY = { name: '', projectId: 'quick', prompt: '', schedule: { type: 'daily', time: '09:00', days: [1, 2, 3, 4, 5] }, permissionMode: 'acceptEdits', notify: true, enabled: true };

const IDEAS = [
  { name: 'Morning briefing', prompt: 'Summarize what changed in this project since yesterday (git log, open TODOs in PROJECT.md) and list the 3 most important next steps.', schedule: { type: 'daily', time: '08:30', days: [1, 2, 3, 4, 5] }, permissionMode: 'plan' },
  { name: 'Dependency check', prompt: 'Check for outdated or vulnerable dependencies (npm outdated / npm audit or the equivalent). Report only what needs action, with the exact commands to fix it. Do not change files.', schedule: { type: 'daily', time: '10:00', days: [1] }, permissionMode: 'plan' },
  { name: 'Nightly tests', prompt: 'Run the test suite. If something fails, find the cause and describe the fix; fix it only if it is small and safe.', schedule: { type: 'daily', time: '23:00' }, permissionMode: 'acceptEdits' },
  { name: 'Memory tidy-up', prompt: 'Review the project memory: merge duplicate notes, mark outdated ones with memory_supersede, and make sure the important decisions from the last week are recorded.', schedule: { type: 'daily', time: '18:00', days: [5] }, permissionMode: 'acceptEdits' },
];

export default function Automations() {
  const { state, toast, saveSettings } = useStore();
  const wb = useWB();
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const projects = state.projects || [];
  const nameOf = (id) => (id === 'quick' ? 'Quick Chat' : projects.find((p) => p.id === id)?.name || id);

  const load = () => api.get('/api/automations').then(setData).catch((e) => toast(e.message, 'error'));
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (job) => {
    try {
      await api.post('/api/automations', job);
      setEdit(null);
      load();
      toast('Automation saved.', 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const runNow = async (job) => {
    try {
      const r = await api.post(`/api/automations/${job.id}/run`, {});
      toast(`Started "${job.name}".`, 'good', { actions: [{ label: 'Open chat', run: () => wb.openChat(job.projectId, r.session) }] });
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const remove = async (job) => {
    if (!window.confirm(`Delete the automation "${job.name}"? Its past chats stay.`)) return;
    await api.del(`/api/automations/${job.id}`).catch((e) => toast(e.message, 'error'));
    load();
  };

  return (
    <div className="ai-page auto-page">
      <h2>Automations</h2>
      <p className="muted" style={{ maxWidth: 820 }}>
        Let Claude work when you are not at the keyboard: prompts on a schedule, a heartbeat that checks a list you write, and a bot so you can talk to Mindbase from your phone. Each run is a normal chat you can open and continue.
      </p>

      <h3 className="section-title">Background</h3>
      <div className="panel ai-table">
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Keep running in the tray when the window is closed</div>
            <div className="ds">Needed for schedules, the heartbeat and the gateway. Quit from the tray icon.</div>
          </div>
          <Switch checked={state.settings['app.runInBackground'] !== false} onChange={(on) => saveSettings({ 'app.runInBackground': on })} label="Run in background" />
        </div>
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Start with Windows (in the tray)</div>
            <div className="ds">Mindbase starts hidden when you sign in, so automations run even if you never open it.</div>
          </div>
          <Switch
            checked={!!state.settings['app.startAtLogin']}
            onChange={async (on) => {
              await saveSettings({ 'app.startAtLogin': on });
              window.mbDesktop?.applyLoginItem?.();
            }}
            label="Start with Windows"
          />
        </div>
      </div>

      <div className="row" style={{ margin: '22px 0 8px' }}>
        <h3 className="section-title" style={{ margin: 0 }}>
          Scheduled tasks
        </h3>
        <div className="grow" />
        <button className="btn primary small" onClick={() => setEdit({ ...EMPTY, projectId: wb.projectId || 'quick' })}>
          <I name="add" /> New Automation
        </button>
      </div>
      {edit && <ScheduleForm job={edit} projects={projects} onSave={save} onCancel={() => setEdit(null)} />}
      {!data ? (
        <p className="muted">Loading…</p>
      ) : !data.schedules.length && !edit ? (
        <div className="panel auto-empty">
          <p className="muted" style={{ margin: '0 0 10px' }}>
            No scheduled tasks yet. Start from an idea:
          </p>
          <div className="auto-ideas">
            {IDEAS.map((x) => (
              <button key={x.name} className="auto-idea" onClick={() => setEdit({ ...EMPTY, ...x, projectId: wb.projectId || 'quick' })}>
                <b>{x.name}</b>
                <span>{describeSchedule(x.schedule)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="panel ai-table">
          {data.schedules.map((j) => (
            <div key={j.id} className="ai-row auto-row">
              <Switch checked={j.enabled} onChange={(on) => save({ ...j, enabled: on })} label={`Enable ${j.name}`} />
              <div className="ai-name grow">
                <div className="nm">{j.name}</div>
                <div className="ds">
                  {describeSchedule(j.schedule)} · {nameOf(j.projectId)} · {PERM_OPTS.find((x) => x[0] === j.permissionMode)?.[1] || j.permissionMode}
                  {j.lastRun ? ` · last run ${timeAgo(j.lastRun)}` : ' · never ran'}
                </div>
              </div>
              {j.lastSession && (
                <button className="btn small ghost" onClick={() => wb.openChat(j.projectId, j.lastSession)}>
                  Last run
                </button>
              )}
              <button className="btn small" onClick={() => runNow(j)}>
                <I name="play" /> Run now
              </button>
              <button className="icon-btn" title="Edit" onClick={() => setEdit(j)}>
                <I name="edit" />
              </button>
              <button className="icon-btn" title="Delete" onClick={() => remove(j)}>
                <I name="trash" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Heartbeat projects={projects} heartbeats={data?.heartbeats || []} onChanged={load} />
      <Gateway />
    </div>
  );
}

function ScheduleForm({ job, projects, onSave, onCancel }) {
  const [j, setJ] = useState(job);
  const set = (patch) => setJ((x) => ({ ...x, ...patch }));
  const sch = j.schedule;
  const setSch = (patch) => set({ schedule: { ...sch, ...patch } });
  return (
    <div className="panel auto-form">
      <div className="auto-grid">
        <label className="field">
          <span>Name</span>
          <input className="input" value={j.name} onChange={(e) => set({ name: e.target.value })} placeholder="Morning briefing" />
        </label>
        <label className="field">
          <span>Where</span>
          <select className="select" value={j.projectId} onChange={(e) => set({ projectId: e.target.value })}>
            <option value="quick">Quick Chat (no project)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>What Claude should do</span>
        <textarea className="textarea" rows={4} value={j.prompt} onChange={(e) => set({ prompt: e.target.value })} placeholder="Check the issues on GitHub and summarize the new ones…" />
      </label>
      <div className="auto-grid">
        <label className="field">
          <span>How often</span>
          <select className="select" value={sch.type} onChange={(e) => setSch({ type: e.target.value, ...(e.target.value === 'interval' ? { minutes: sch.minutes || 60 } : e.target.value === 'cron' ? { expr: sch.expr || '0 9 * * 1-5' } : { time: sch.time || '09:00' }) })}>
            <option value="daily">At a time of day</option>
            <option value="interval">Every N minutes</option>
            <option value="cron">Cron expression</option>
          </select>
        </label>
        {sch.type === 'interval' && (
          <label className="field">
            <span>Minutes (min. 5)</span>
            <input className="input" type="number" min={5} value={sch.minutes || 60} onChange={(e) => setSch({ minutes: Number(e.target.value) })} />
          </label>
        )}
        {sch.type === 'daily' && (
          <label className="field">
            <span>Time</span>
            <input className="input" type="time" value={sch.time || '09:00'} onChange={(e) => setSch({ time: e.target.value })} />
          </label>
        )}
        {sch.type === 'cron' && (
          <label className="field">
            <span>minute hour day month weekday</span>
            <input className="input mono" value={sch.expr || ''} onChange={(e) => setSch({ expr: e.target.value })} placeholder="0 9 * * 1-5" />
          </label>
        )}
      </div>
      {sch.type === 'daily' && (
        <div className="auto-days" role="group" aria-label="Days">
          {DAYS.map((d, i) => {
            const days = Array.isArray(sch.days) && sch.days.length ? sch.days : [0, 1, 2, 3, 4, 5, 6];
            const on = days.includes(i);
            return (
              <button key={d} className={`auto-day ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setSch({ days: on ? days.filter((x) => x !== i) : [...days, i].sort() })}>
                {d}
              </button>
            );
          })}
        </div>
      )}
      <div className="auto-grid">
        <label className="field">
          <span>Permissions while unattended</span>
          <select className="select" value={j.permissionMode} onChange={(e) => set({ permissionMode: e.target.value })}>
            {PERM_OPTS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <small>If Claude needs a permission you did not give, the run waits and you get a notification.</small>
        </label>
        <label className="field row" style={{ alignItems: 'center', gap: 8 }}>
          <Switch checked={j.notify} onChange={(on) => set({ notify: on })} label="Notify" />
          <span>Notify me when it finishes</span>
        </label>
      </div>
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" onClick={() => onSave(j)}>
          Save
        </button>
      </div>
    </div>
  );
}

function Heartbeat({ projects, heartbeats, onChanged }) {
  const { toast } = useStore();
  const wb = useWB();
  const [pid, setPid] = useState(wb.projectId || projects[0]?.id || '');
  const [hb, setHb] = useState(null);
  const [text, setText] = useState('');
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!pid) return;
    setHb(null);
    api.get(`/api/projects/${pid}/heartbeat`).then((r) => {
      setHb({ enabled: false, minutes: 30, from: '08:00', to: '22:00', permissionMode: 'acceptEdits', model: 'sonnet', ...r.config });
      setText(r.text);
      setDirty(false);
    });
  }, [pid]);
  const on = useMemo(() => heartbeats.filter((h) => h.enabled), [heartbeats]);
  const save = async (next = hb, withText = dirty) => {
    try {
      const r = await api.put(`/api/projects/${pid}/heartbeat`, { config: next, ...(withText ? { text } : {}) });
      setHb({ ...next, ...r.config });
      setDirty(false);
      onChanged();
      toast('Heartbeat saved.', 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  if (!projects.length) return null;
  return (
    <>
      <h3 className="section-title" style={{ marginTop: 22 }}>
        Heartbeat
      </h3>
      <p className="muted small-text" style={{ maxWidth: 820 }}>
        Every N minutes during your active hours Claude reads <code>HEARTBEAT.md</code> in the project and acts only on what is due. When nothing needs attention it answers HEARTBEAT_OK and stays quiet; otherwise you get a notification.
        {on.length ? ` On in: ${on.map((h) => h.name).join(', ')}.` : ''}
      </p>
      <div className="panel auto-form">
        <div className="auto-grid">
          <label className="field">
            <span>Project</span>
            <select className="select" value={pid} onChange={(e) => setPid(e.target.value)}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {hb && (
            <label className="field row" style={{ alignItems: 'center', gap: 8 }}>
              <Switch checked={hb.enabled} onChange={(v) => save({ ...hb, enabled: v })} label="Heartbeat on" />
              <span>{hb.enabled ? `On${hb.lastRun ? `, last beat ${timeAgo(hb.lastRun)}` : ''}` : 'Off'}</span>
            </label>
          )}
        </div>
        {hb && (
          <>
            <div className="auto-grid four">
              <label className="field">
                <span>Every (minutes)</span>
                <input className="input" type="number" min={10} value={hb.minutes} onChange={(e) => setHb({ ...hb, minutes: Number(e.target.value) })} onBlur={() => save()} />
              </label>
              <label className="field">
                <span>Active from</span>
                <input className="input" type="time" value={hb.from} onChange={(e) => setHb({ ...hb, from: e.target.value })} onBlur={() => save()} />
              </label>
              <label className="field">
                <span>Active until</span>
                <input className="input" type="time" value={hb.to} onChange={(e) => setHb({ ...hb, to: e.target.value })} onBlur={() => save()} />
              </label>
              <label className="field">
                <span>Model</span>
                <select className="select" value={hb.model} onChange={(e) => save({ ...hb, model: e.target.value })}>
                  <option value="haiku">Haiku (cheapest)</option>
                  <option value="sonnet">Sonnet</option>
                  <option value="opus">Opus</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>HEARTBEAT.md</span>
              <textarea className="textarea mono" rows={9} value={text} onChange={(e) => (setText(e.target.value), setDirty(true))} />
            </label>
            <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <button
                className="btn"
                onClick={() =>
                  api
                    .post(`/api/projects/${pid}/heartbeat/run`, {})
                    .then(() => toast('Heartbeat started. It shows in the project chats.', 'good'))
                    .catch((e) => toast(e.message, 'error'))
                }
              >
                <I name="pulse" /> Beat now
              </button>
              <button className="btn primary" disabled={!dirty} onClick={() => save(hb, true)}>
                Save checklist
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Gateway() {
  const { toast } = useStore();
  const [g, setG] = useState(null);
  const [tokens, setTokens] = useState({ telegram: '', discord: '' });
  const load = () => api.get('/api/gateway').then(setG).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  const put = async (patch, msg) => {
    try {
      setG(await api.put('/api/gateway', patch));
      if (msg) toast(msg, 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  if (!g) return null;
  const platform = ({ id, title, steps }) => {
    const c = g[id];
    const st = g.status[id] || {};
    return (
      <div className="panel auto-form">
        <div className="row" style={{ gap: 10 }}>
          <b style={{ color: 'var(--wb-fg-strong)' }}>{title}</b>
          <span className={`chip auto-state ${st.state}`}>{st.state === 'on' ? `connected as ${st.bot}` : st.state === 'connecting' ? 'connecting…' : st.state === 'error' ? 'error' : 'off'}</span>
          <div className="grow" />
          <Switch checked={c.enabled} disabled={!c.hasToken} onChange={(on) => put({ [id]: { enabled: on } })} label={`${title} on`} />
        </div>
        {st.error && <p className="auto-error">{st.error}</p>}
        <ol className="auto-steps">{steps}</ol>
        <div className="auto-grid">
          <label className="field">
            <span>Bot token {c.hasToken ? `(saved ${c.tokenHint})` : ''}</span>
            <input className="input mono" type="password" autoComplete="off" value={tokens[id]} placeholder={c.hasToken ? 'Paste a new token to replace it' : 'Paste the token'} onChange={(e) => setTokens({ ...tokens, [id]: e.target.value })} />
          </label>
          <label className="field">
            <span>Allowed user IDs (comma-separated)</span>
            <input className="input mono" defaultValue={c.allow.join(', ')} key={c.allow.join(',')} onBlur={(e) => put({ [id]: { allow: e.target.value.split(/[,\s]+/) } })} placeholder="123456789" />
          </label>
        </div>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          {c.hasToken && (
            <button className="btn ghost small" onClick={() => put({ [id]: { clearToken: true, enabled: false } }, 'Token removed.')}>
              Remove token
            </button>
          )}
          <button
            className="btn primary small"
            disabled={!tokens[id].trim()}
            onClick={() => {
              put({ [id]: { token: tokens[id], enabled: true } }, `${title} bot saved. Send it a message.`);
              setTokens({ ...tokens, [id]: '' });
            }}
          >
            Save and connect
          </button>
        </div>
      </div>
    );
  };
  return (
    <>
      <h3 className="section-title" style={{ marginTop: 22 }}>
        Gateway: Mindbase on your phone
      </h3>
      <p className="muted small-text" style={{ maxWidth: 820 }}>
        Your own bot relays messages to Mindbase on this computer. Commands: <code>/projects</code>, <code>/use name</code>, <code>/new</code>, <code>/status</code>, <code>/stop</code>, <code>/allow</code>, <code>/deny</code>. Only allowlisted IDs are answered; tokens stay in <code>~/.mindbase/gateway.json</code>.
      </p>
      {g.pending.length > 0 && (
        <div className="panel ai-table" style={{ marginBottom: 10 }}>
          {g.pending.map((x) => (
            <div key={`${x.platform}${x.userId}`} className="ai-row auto-row">
              <I name="person" />
              <div className="ai-name grow">
                <div className="nm">
                  {x.name || x.userId} wants to use your {x.platform === 'telegram' ? 'Telegram' : 'Discord'} bot
                </div>
                <div className="ds">
                  ID {x.userId} · {timeAgo(x.at)}. Allow only people you know: they can run Claude on this computer.
                </div>
              </div>
              <button className="btn small ghost" onClick={() => api.post('/api/gateway/dismiss', x).then(setG)}>
                Ignore
              </button>
              <button className="btn small primary" onClick={() => api.post('/api/gateway/allow', x).then(setG)}>
                Allow
              </button>
            </div>
          ))}
        </div>
      )}
      {platform({
        id: 'telegram',
        title: 'Telegram',
        steps: (
          <>
            <li>
              In Telegram, message <b>@BotFather</b>, send <code>/newbot</code> and copy the token.
            </li>
            <li>Paste it below and connect, then message your bot: it replies with your ID. Click Allow above.</li>
          </>
        ),
      })}
      {platform({
        id: 'discord',
        title: 'Discord',
        steps: (
          <>
            <li>
              In the Discord Developer Portal create an application → Bot → Reset Token, and turn on <b>Message Content Intent</b>.
            </li>
            <li>Invite the bot to your server (OAuth2 → bot scope) or message it directly. In servers it answers when mentioned.</li>
          </>
        ),
      })}
      <div className="panel ai-table" style={{ marginTop: 10 }}>
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Permissions for chats from the phone</div>
            <div className="ds">When Claude needs a permission you did not give here, the bot asks and you answer with /allow or /deny.</div>
          </div>
          <select className="select" style={{ width: 'auto' }} value={g.permissionMode} onChange={(e) => put({ permissionMode: e.target.value })}>
            {PERM_OPTS.filter((x) => x[0] !== 'plan').map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
    </>
  );
}
