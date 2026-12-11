// GitHub sync for a project: connect or create a repo, auto-pull/auto-push, status and conflicts.
// compact: the narrow Source Control side bar layout.
import { useCallback, useEffect, useState } from 'react';
import { api, onServerEvent } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { Switch, timeAgo } from './ui.jsx';

export default function GitPanel({ project, compact }) {
  const { toast } = useStore();
  const wb = useWB();
  const [st, setSt] = useState(null);
  const [gh, setGh] = useState(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(null);
  const [identity, setIdentity] = useState(null);

  const load = useCallback((fetch = false) => api.get(`/api/projects/${project.id}/git${fetch ? '?fetch=1' : ''}`).then(setSt).catch((e) => toast(e.message, 'error')), [project.id, toast]);
  useEffect(() => {
    load(true);
    api.get('/api/github').then(setGh).catch(() => {});
    return onServerEvent((m) => {
      if (m.t === 'git' && (m.projectId === project.id || m.projectId === null)) {
        load();
        if (m.projectId === null) api.get('/api/github').then((g) => (setGh(g), g.loggedIn && setLogin(null)));
      }
    });
  }, [load, project.id]);

  const run = async (fn, ok) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r && r.repo !== undefined) setSt(r);
      if (ok) toast(ok, 'good');
    } catch (e) {
      if (/name and e-mail|imienia i e-maila/.test(e.message)) setIdentity({ name: '', email: '' });
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const cfg = st?.config || {};
  const setCfg = (patch) => run(async () => (await api.put(`/api/projects/${project.id}/git`, patch), load()));

  if (!st) return <div className="muted small-text">Reading the repository…</div>;
  const stats = [
    ['branch', st.branch || '—'],
    ['uncommitted changes', st.changes ?? 0],
    ['to push', st.ahead ?? 0],
    ['to pull', st.behind ?? 0],
    ['last sync', st.lastSync ? timeAgo(st.lastSync) : 'not yet'],
  ];
  return (
    <section style={{ display: 'grid', gap: 12 }} className={compact ? '' : 'panel pad-panel'} aria-label="GitHub">
      <div className="row">
        <b style={{ fontSize: compact ? 12 : 14 }}>GitHub</b>
        <div className="grow" />
        {gh &&
          (gh.loggedIn ? (
            <span className="muted small-text">signed in as {gh.user || 'GitHub user'}</span>
          ) : gh.installed ? (
            <button
              className="btn small"
              onClick={() =>
                run(async () => {
                  const r = await api.post('/api/github/login', {});
                  setLogin(r);
                  window.open(r.url, '_blank');
                })
              }
            >
              Sign in to GitHub
            </button>
          ) : (
            <span className="muted small-text">GitHub CLI is not installed (winget install GitHub.cli)</span>
          ))}
      </div>
      {login && (
        <p className="note-warn" style={{ borderLeftColor: 'var(--accent)', margin: 0 }}>
          Enter the code <b style={{ fontFamily: 'var(--mono)', fontSize: 16, userSelect: 'all' }}>{login.code}</b>{' '}
          <button className="btn small" onClick={() => navigator.clipboard?.writeText(login.code).then(() => toast('Code copied', 'good'))}>
            Copy
          </button>{' '}
          on the GitHub page and approve access. If the page did not open,{' '}
          <a href={login.url} target="_blank" rel="noreferrer">
            open it here
          </a>
          . Mindbase detects the sign-in by itself.
        </p>
      )}

      {!st.remote ? (
        <>
          <p className="muted small-text" style={{ margin: 0 }}>
            Connect the project to a repository. Changes on GitHub are pulled to this computer, and your changes (if you turn on pushing) go to GitHub.
          </p>
          <div className={compact ? '' : 'row'} style={compact ? { display: 'grid', gap: 6 } : undefined}>
            <input className="input grow" placeholder="https://github.com/user/repository.git" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className="btn primary" disabled={busy || !url.trim()} onClick={() => run(() => api.post(`/api/projects/${project.id}/git/connect`, { url: url.trim() }), 'Connected to the repository.')}>
              Connect
            </button>
          </div>
          {gh?.loggedIn && (
            <button className="btn" disabled={busy} onClick={() => run(() => api.post(`/api/projects/${project.id}/git/connect`, { create: true, name: project.slug, visibility: 'private' }), 'Created a private repository and pushed the project.')}>
              Create private repository “{project.slug}”
            </button>
          )}
        </>
      ) : (
        <>
          {compact ? (
            <dl className="kv">
              {stats.map(([l, v]) => (
                <span key={l} style={{ display: 'contents' }}>
                  <dt>{l}</dt>
                  <dd>{v}</dd>
                </span>
              ))}
            </dl>
          ) : (
            <div className="summary-strip" style={{ padding: 0 }}>
              {stats.map(([l, v]) => (
                <div key={l}>
                  <div className="big" style={{ fontSize: typeof v === 'number' ? undefined : 16 }}>
                    {v}
                  </div>
                  <div className="lbl">{l}</div>
                </div>
              ))}
            </div>
          )}
          {st.web && (
            <a className="small-text" href={st.web} target="_blank" rel="noreferrer" style={{ overflowWrap: 'anywhere' }}>
              {st.web}
            </a>
          )}
          {st.lastCommit && (
            <span className="muted small-text">
              Last commit: {st.lastCommit.subject} ({st.lastCommit.hash}, {timeAgo(st.lastCommit.date)})
            </span>
          )}
          {(st.conflict || st.error) && (
            <div className="note-warn" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
              {st.error}
              {st.conflict && (
                <div className="row" style={{ marginTop: 8 }}>
                  <button
                    className="btn small"
                    onClick={() =>
                      wb
                        .sendToChat('The GitHub sync stopped on a conflict. Run git pull --rebase, resolve the conflicts keeping the intent of both versions, run the tests/build and push. Explain what you chose and why.', { newChat: true })
                        .then(() => toast('Claude is resolving the conflict in a new chat.'))
                        .catch((e) => toast(e.message, 'error'))
                    }
                  >
                    Ask Claude to Resolve
                  </button>
                  <button className="btn ghost small" onClick={() => run(() => api.post(`/api/projects/${project.id}/git/clear`, {}))}>
                    Resolved, Resume
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="ext-row">
            <div>
              <b>Pull changes from GitHub</b>
              <div className="muted small-text">Every {cfg.intervalSec || 60}s checks GitHub and pulls new commits (rebase; your uncommitted changes stay).</div>
            </div>
            <Switch checked={!!cfg.autoPull && !!cfg.enabled} onChange={(v) => setCfg({ enabled: true, autoPull: v })} label="Pull changes" />
          </div>
          <div className="ext-row">
            <div>
              <b>Push my changes to GitHub</b>
              <div className="muted small-text">After each Claude turn and on the interval: commit everything and push. Never rewrites history (no force push). Waits while Claude works.</div>
            </div>
            <Switch checked={!!cfg.autoPush && !!cfg.enabled} onChange={(v) => setCfg({ enabled: true, autoPush: v })} label="Push changes" />
          </div>
          <label className="row small-text" style={{ gap: 6 }}>
            Interval
            <select className="select" value={cfg.intervalSec || 60} onChange={(e) => setCfg({ intervalSec: Number(e.target.value) })}>
              {[30, 60, 300, 900].map((v) => (
                <option key={v} value={v}>
                  {v < 60 ? `${v}s` : `${v / 60} min`}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <button className="btn primary" disabled={busy || st.running} onClick={() => run(() => api.post(`/api/projects/${project.id}/git/sync`, {}), 'Synced.')}>
              {st.running ? 'Syncing…' : 'Sync Now'}
            </button>
            <button className="btn ghost" onClick={() => load(true)}>
              Refresh
            </button>
          </div>
        </>
      )}
      {identity && (
        <div className="schema-form">
          <b>Git needs a commit signature (once)</b>
          <input className="input" placeholder="Name or nickname" value={identity.name} onChange={(e) => setIdentity({ ...identity, name: e.target.value })} />
          <input className="input" placeholder="E-mail (the one on GitHub, or your GitHub noreply address)" value={identity.email} onChange={(e) => setIdentity({ ...identity, email: e.target.value })} />
          <button className="btn primary small" onClick={() => run(async () => (await api.post('/api/git/identity', identity), setIdentity(null)), 'Saved. Try again.')}>
            Save
          </button>
        </div>
      )}
    </section>
  );
}
