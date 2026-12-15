// Catalog: every plugin in every marketplace, importable skills, and marketplace sources.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Hint } from './ui.jsx';

const PAGE = 60;

export default function Catalog({ embedded, initialTab = 'plugins' }) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div className="pad" style={{ display: 'grid', gap: 16 }}>
      {!embedded && (
        <div>
          <h1 style={{ font: '600 26px/1.2 var(--font-display)', margin: 0 }}>Plugin and Skill Catalog</h1>
          <p className="muted" style={{ margin: '6px 0 0', maxWidth: '75ch' }}>
            An installed plugin is available to every project but loads only where you turn it on. An imported skill goes to the Mindbase library.
          </p>
        </div>
      )}
      <div className="seg" role="tablist" style={{ justifySelf: 'start' }}>
        <button aria-pressed={tab === 'plugins'} onClick={() => setTab('plugins')}>
          Plugins
        </button>
        <button aria-pressed={tab === 'skills'} onClick={() => setTab('skills')}>
          Skills
        </button>
        <button aria-pressed={tab === 'sources'} onClick={() => setTab('sources')}>
          Sources
        </button>
      </div>
      {tab === 'plugins' && <Plugins />}
      {tab === 'skills' && <Skills />}
      {tab === 'sources' && <Sources />}
    </div>
  );
}

function useFilter(list, fields) {
  const [q, setQ] = useState('');
  const [market, setMarket] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const markets = useMemo(() => [...new Set((list || []).map((x) => x.marketplace))].sort(), [list]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list || []).filter((x) => (!market || x.marketplace === market) && (!s || fields.some((f) => String(x[f] || '').toLowerCase().includes(s))));
  }, [list, q, market]); // eslint-disable-line react-hooks/exhaustive-deps
  return { q, setQ: (v) => (setQ(v), setLimit(PAGE)), market, setMarket: (v) => (setMarket(v), setLimit(PAGE)), markets, rows, limit, more: () => setLimit((l) => l + PAGE) };
}

function Plugins() {
  const { toast } = useStore();
  const [list, setList] = useState(null);
  const [onlyInstalled, setOnlyInstalled] = useState(false);
  const [busy, setBusy] = useState({});
  const load = () => api.get('/api/plugins').then(setList);
  useEffect(() => {
    load();
  }, []);
  const f = useFilter(onlyInstalled ? list?.filter((p) => p.installed) : list, ['name', 'description', 'category']);
  const act = async (p, action) => {
    setBusy((b) => ({ ...b, [p.id]: true }));
    try {
      await api.post(`/api/plugins/${action}`, { id: p.id });
      window.dispatchEvent(new Event('libraryChanged'));
      toast(action === 'install' ? `Installed ${p.name}. Turn it on in the projects that need it.` : `Uninstalled ${p.name}.`, 'good');
      await load();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy((b) => ({ ...b, [p.id]: false }));
    }
  };
  if (!list) return <p className="muted">Loading the catalog…</p>;
  return (
    <>
      <div className="row">
        <input className="input" style={{ width: 320 }} placeholder="Search: name, description, category" value={f.q} onChange={(e) => f.setQ(e.target.value)} />
        <select className="select" value={f.market} onChange={(e) => f.setMarket(e.target.value)}>
          <option value="">All sources</option>
          {f.markets.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={onlyInstalled} onChange={(e) => setOnlyInstalled(e.target.checked)} /> Installed only
        </label>
        <span className="muted small-text">{f.rows.length} results</span>
      </div>
      <div className="panel">
        {f.rows.slice(0, f.limit).map((p) => (
          <Hint key={p.id} item={{ key: p.id, kind: 'plugin', name: p.name, description: p.description, details: p.details }}>
            <div className="ext-row">
              <span className={`dot`} style={{ background: p.installed ? 'var(--s-good)' : 'var(--line-strong)' }} title={p.installed ? 'installed' : 'not installed'} />
              <div style={{ minWidth: 0 }}>
                <div className="nm">
                  {p.name}
                  <span className="chip">{p.marketplace}</span>
                  {p.category && <span className="chip">{p.category}</span>}
                  {p.details?.tokens > 0 && <span className="chip">≈{p.details.tokens} tok</span>}
                </div>
                <div className="ds">{p.description}</div>
              </div>
              {p.installed ? (
                <button className="btn small" disabled={busy[p.id]} onClick={() => act(p, 'uninstall')}>
                  {busy[p.id] ? 'Removing…' : 'Uninstall'}
                </button>
              ) : (
                <button className="btn small primary" disabled={busy[p.id]} onClick={() => act(p, 'install')}>
                  {busy[p.id] ? 'Installing…' : 'Install'}
                </button>
              )}
            </div>
          </Hint>
        ))}
      </div>
      {f.rows.length > f.limit && (
        <button className="btn" style={{ justifySelf: 'center' }} onClick={f.more}>
          Show More
        </button>
      )}
    </>
  );
}

function Skills() {
  const { toast } = useStore();
  const [list, setList] = useState(null);
  const [lib, setLib] = useState(null);
  const load = () => {
    api.get('/api/skills/importable').then(setList);
    api.get('/api/skills').then(setLib);
  };
  useEffect(load, []);
  const f = useFilter(list, ['name', 'description']);
  const [repoUrl, setRepoUrl] = useState('');
  const [repo, setRepo] = useState(null);
  const [fetching, setFetching] = useState(false);
  // Every import is scanned first; anything flagged is shown to the user before it enters the library.
  const doImport = async (s) => {
    try {
      const scan = s.scan || (await api.post('/api/skills/scan', { dir: s.dir }));
      if (scan.level === 'high' || scan.level === 'medium') {
        const lines = scan.findings.map((x) => `• [${x.severity}] ${x.file}${x.line ? `:${x.line}` : ''}: ${x.why}${x.excerpt ? `\n    ${x.excerpt}` : ''}`).join('\n');
        const ok = window.confirm(`Security scan of "${s.name}": ${scan.level.toUpperCase()} risk\n\n${lines}\n\nOpen and read the skill before trusting it. Import anyway?`);
        if (!ok) return;
      }
      await api.post('/api/skills/import', { dir: s.dir, acceptRisk: scan.level === 'high' });
      window.dispatchEvent(new Event('libraryChanged'));
      toast(`Skill ${s.name} is in the library. Turn it on in a project, or let Auto-pick choose it.`, 'good');
      load();
      if (repo) setRepo((r) => ({ ...r, skills: r.skills.map((x) => (x.dir === s.dir ? { ...x, imported: true } : x)) }));
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const fetchRepo = async () => {
    setFetching(true);
    try {
      setRepo(await api.post('/api/skills/fetch-repo', { url: repoUrl }));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setFetching(false);
    }
  };
  const remove = async (folder) => {
    if (!window.confirm(`Remove skill ${folder} from the Mindbase library?`)) return;
    try {
      await api.del(`/api/skills/${encodeURIComponent(folder)}`);
      window.dispatchEvent(new Event('libraryChanged'));
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  if (!list || !lib) return <p className="muted">Loading skills…</p>;
  return (
    <>
      <h3 className="section-title">Your library ({lib.library.length})</h3>
      <div className="panel">
        {lib.library.map((s) => (
          <Hint key={s.folder} item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
            <div className="ext-row">
              <span className="chip">≈{s.tokens} tok</span>
              <div style={{ minWidth: 0 }}>
                <div className="nm">{s.name}</div>
                <div className="ds">{s.description}</div>
              </div>
              <button className="btn small danger" onClick={() => remove(s.folder)}>
                Remove
              </button>
            </div>
          </Hint>
        ))}
      </div>
      <h3 className="section-title" style={{ marginTop: 8 }}>
        Import from a Git repository
      </h3>
      <div className="row">
        <input className="input" style={{ width: 420 }} placeholder="https://github.com/owner/repo" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && repoUrl.trim() && fetchRepo()} />
        <button className="btn primary" disabled={!repoUrl.trim() || fetching} onClick={fetchRepo}>
          {fetching ? 'Fetching…' : 'Fetch Skills'}
        </button>
        <span className="muted small-text">Every skill is security-scanned before import (download-and-run, credential access, prompt injection, hidden characters…).</span>
      </div>
      {repo && (
        <div className="panel">
          {!repo.skills.length && <div className="pad muted">No SKILL.md found in {repo.source}.</div>}
          {repo.skills.map((s) => (
            <Hint key={s.dir} item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
              <div className="ext-row">
                <ScanBadge scan={s.scan} />
                <div style={{ minWidth: 0 }}>
                  <div className="nm">{s.name}</div>
                  <div className="ds">{s.description}</div>
                </div>
                {s.imported ? (
                  <span className="muted small-text">in library</span>
                ) : (
                  <button className={`btn small ${s.scan.level === 'high' ? 'danger' : 'primary'}`} onClick={() => doImport(s)}>
                    Import
                  </button>
                )}
              </div>
            </Hint>
          ))}
        </div>
      )}
      <h3 className="section-title" style={{ marginTop: 8 }}>
        Available to import ({list.length})
      </h3>
      <div className="row">
        <input className="input" style={{ width: 320 }} placeholder="Search skills" value={f.q} onChange={(e) => f.setQ(e.target.value)} />
        <select className="select" value={f.market} onChange={(e) => f.setMarket(e.target.value)}>
          <option value="">All sources</option>
          {f.markets.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <span className="muted small-text">{f.rows.length} results</span>
      </div>
      <div className="panel">
        {f.rows.slice(0, f.limit).map((s) => (
          <Hint key={s.dir} item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
            <div className="ext-row">
              <span className="chip">{s.marketplace}</span>
              <div style={{ minWidth: 0 }}>
                <div className="nm">{s.name}</div>
                <div className="ds">{s.description}</div>
              </div>
              {s.imported ? (
                <span className="muted small-text">in library</span>
              ) : (
                <button className="btn small primary" onClick={() => doImport(s)}>
                  Import
                </button>
              )}
            </div>
          </Hint>
        ))}
      </div>
      {f.rows.length > f.limit && (
        <button className="btn" style={{ justifySelf: 'center' }} onClick={f.more}>
          Show More
        </button>
      )}
    </>
  );
}

function ScanBadge({ scan }) {
  const tone = { clean: 'var(--s-good)', low: 'var(--s-todo)', medium: 'var(--s-warn)', high: 'var(--s-bad)' }[scan.level];
  const tip = scan.findings.length ? scan.findings.map((x) => `[${x.severity}] ${x.file}${x.line ? `:${x.line}` : ''}: ${x.why}`).join('\n') : 'No risky patterns found';
  return (
    <span className="chip" style={{ borderColor: tone, color: tone }} title={tip}>
      {scan.level === 'clean' ? 'scan: clean' : `risk: ${scan.level}`}
    </span>
  );
}

function Sources() {
  const { toast } = useStore();
  const [src, setSrc] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, 'good');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="panel" style={{ padding: 18, display: 'grid', gap: 14, maxWidth: 760 }}>
      <p style={{ margin: 0 }}>
        A source is a GitHub repository with a catalog of plugins or skills. Once added, its plugins and skills appear in the catalog.
      </p>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="input" placeholder="owner/repository" value={src} onChange={(e) => setSrc(e.target.value)} />
        <button className="btn primary" disabled={busy || !src.trim()} onClick={() => run(() => api.post('/api/marketplaces', { source: src.trim() }), 'Source added.')}>
          Add Source
        </button>
      </div>
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => run(() => api.post('/api/marketplaces/update'), 'Catalogs are up to date.')}>
          {busy ? 'Working…' : 'Refresh All Catalogs'}
        </button>
      </div>
      <p className="muted small-text" style={{ margin: 0 }}>
        Plugins and skills from third-party sources run someone else's code on your computer. Install from repositories you trust.
      </p>
    </div>
  );
}
