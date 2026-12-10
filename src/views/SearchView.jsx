// Search across project files, with match highlighting; results open at the matching line.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useWB } from '../workbench/wb.jsx';
import { I, FileIcon } from '../workbench/parts.jsx';

export default function SearchView() {
  const wb = useWB();
  const [q, setQ] = useState('');
  const [include, setInclude] = useState('');
  const [opts, setOpts] = useState({ regex: false, caseSensitive: false });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState(null);
  const [collapsed, setCollapsed] = useState(new Set());
  const timer = useRef(null);
  const input = useRef(null);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    clearTimeout(timer.current);
    if (!q.trim() || !wb.projectId) return setRes(null);
    timer.current = setTimeout(() => {
      api
        .post(`/api/projects/${wb.projectId}/search`, { q, include, ...opts })
        .then((r) => {
          setRes(r);
          setErr(null);
        })
        .catch((e) => setErr(e.message));
    }, 300);
  }, [q, include, opts, wb.projectId]);

  const total = res?.results.reduce((a, r) => a + r.matches.length, 0) || 0;
  const Toggle = ({ k, icon, title }) => (
    <button className="icon-btn" title={title} aria-pressed={opts[k]} onClick={() => setOpts((o) => ({ ...o, [k]: !o[k] }))}>
      <I name={icon} />
    </button>
  );
  return (
    <>
      <div className="pane-title">Search</div>
      <div className="side-filter" style={{ display: 'grid', gap: 6 }}>
        <div style={{ position: 'relative' }}>
          <input ref={input} className="input" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingRight: 52 }} disabled={!wb.projectId} />
          <span className="row" style={{ position: 'absolute', right: 2, top: 2, gap: 0 }}>
            <Toggle k="caseSensitive" icon="case-sensitive" title="Match Case" />
            <Toggle k="regex" icon="regex" title="Use Regular Expression" />
          </span>
        </div>
        <input className="input" placeholder="files to include, e.g. *.js, src/*" value={include} onChange={(e) => setInclude(e.target.value)} disabled={!wb.projectId} />
      </div>
      <div className="pane-body">
        {!wb.projectId && <div className="view-empty">Open a project to search its files.</div>}
        {err && <div className="view-empty error-text">{err}</div>}
        {res && (
          <div className="view-empty" style={{ paddingTop: 0, paddingBottom: 6 }}>
            {total === 0 ? 'No results found.' : `${total} result${total === 1 ? '' : 's'} in ${res.results.length} file${res.results.length === 1 ? '' : 's'}${res.truncated ? ' (more not shown)' : ''}`}
          </div>
        )}
        <div className="tree">
          {res?.results.map((r) => {
            const open = !collapsed.has(r.path);
            const name = r.path.split('/').pop();
            return (
              <div key={r.path}>
                <div className="trow" style={{ paddingLeft: 8 }} onClick={() => setCollapsed((s) => (s.has(r.path) ? (s.delete(r.path), new Set(s)) : new Set(s.add(r.path))))}>
                  <span className="twist">
                    <I name={open ? 'chevron-down' : 'chevron-right'} />
                  </span>
                  <FileIcon name={name} />
                  <span className="label" style={{ flex: 'none' }}>
                    {name}
                  </span>
                  <span className="desc">{r.path.includes('/') ? r.path.slice(0, r.path.lastIndexOf('/')) : ''}</span>
                  <span className="end">
                    <span className="chip">{r.matches.length}</span>
                  </span>
                </div>
                {open &&
                  r.matches.map((m) => {
                    const at = m.col - 1 - m.offset;
                    return (
                      <div key={`${m.line}:${m.col}`} className="trow" style={{ paddingLeft: 38 }} onClick={() => wb.openFile(r.path, { line: m.line, col: m.col, preview: true })} title={`Line ${m.line}`}>
                        <span className="label" style={{ fontSize: 12 }}>
                          {m.text.slice(0, at).trimStart()}
                          <mark style={{ background: 'rgba(234, 92, 0, 0.33)', color: 'inherit', outline: '1px solid rgba(234,92,0,.6)' }}>{m.text.slice(at, at + m.len)}</mark>
                          {m.text.slice(at + m.len)}
                        </span>
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
