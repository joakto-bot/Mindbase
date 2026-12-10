// Project memory: filters (segregation), six views, and a note reader with backlinks.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Markdown } from './ui.jsx';
import Constellation from './viz/Constellation.jsx';
import MindMap from './viz/MindMap.jsx';
import { Timeline, GoalMap, Mosaic, NotesTable } from './viz/Charts.jsx';
import { GROUPS, SHAPE_LABELS, ShapeIcon, usePalette } from './viz/common.jsx';
import { SchemaView, SearchView } from './MemorySchema.jsx';

const Space3D = lazy(() => import('./viz/Space3D.jsx'));

const VIEWS = [
  ['mindmap', 'Mind Map'],
  ['graph', 'Constellation'],
  ['3d', '3D Space'],
  ['timeline', 'Timeline'],
  ['goals', 'Goal Map'],
  ['mosaic', 'Mosaic'],
  ['table', 'Notes'],
  ['search', 'Search'],
  ['schema', 'Schema'],
];

const REL_LABEL = { mentions: 'mentions', relates_to: 'relates to', depends_on: 'depends on', derived_from: 'derived from', part_of: 'is part of', supersedes: 'supersedes', contradicts: 'contradicts', source: 'source' };

export default function MemoryView({ project, initialView }) {
  const { state, toast } = useStore();
  const pal = usePalette();
  const [data, setData] = useState(null);
  const [view, setView] = useState(() => initialView || localStorage.getItem('mem-view') || 'mindmap');
  useEffect(() => {
    if (initialView) setView(initialView);
  }, [initialView]);
  const [groups, setGroups] = useState({ plan: true, knowledge: true, claude: true, missing: true });
  const [filters, setFilters] = useState({ q: '', space: '', type: '', status: '', tag: '' });
  const [showOld, setShowOld] = useState(() => localStorage.getItem('mem-old') !== '0');
  const [selected, setSelected] = useState(null);

  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    api
      .get(`/api/projects/${project.id}/memory`)
      .then(setData)
      .catch((e) => toast(e.message, 'error'));
  }, [project.id, state.memoryVersion[project.id], toast, tick]);

  const choose = (v) => {
    setView(v);
    localStorage.setItem('mem-view', v);
  };

  const facets = useMemo(() => {
    const f = { space: new Set(), type: new Set(), status: new Set(), tag: new Set() };
    for (const n of data?.nodes || []) {
      if (n.group !== 'plan' && n.group !== 'missing') {
        f.space.add(n.space);
        f.status.add(n.status);
      }
      f.type.add(n.type);
      for (const t of n.tags || []) f.tag.add(t);
    }
    return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, [...v].filter(Boolean).sort()]));
  }, [data]);

  const filtered = useMemo(() => {
    if (!data) return null;
    const q = filters.q.trim().toLowerCase();
    const keep = new Set(
      data.nodes
        .filter((n) => groups[n.group])
        .filter((n) => !n.generated)
        .filter((n) => showOld || !['outdated', 'archived'].includes(n.status))
        .filter((n) => !q || n.title.toLowerCase().includes(q) || n.excerpt?.toLowerCase().includes(q) || n.tags?.some((t) => t.toLowerCase().includes(q)))
        .filter((n) => !filters.space || n.space === filters.space || n.group === 'plan')
        .filter((n) => !filters.type || n.type === filters.type)
        .filter((n) => !filters.status || n.status === filters.status || n.group === 'plan')
        .filter((n) => !filters.tag || n.tags?.includes(filters.tag))
        .map((n) => n.id),
    );
    return { ...data, nodes: data.nodes.filter((n) => keep.has(n.id)), links: data.links.filter((l) => keep.has(l.source) && keep.has(l.target)) };
  }, [data, groups, filters, showOld]);

  if (!data) return <div className="pad muted">Loading memory…</div>;
  const counts = Object.fromEntries(GROUPS.map((g) => [g.id, data.nodes.filter((n) => n.group === g.id).length]));
  const knowledge = counts.knowledge + counts.claude;
  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className={`mem ${selected && view !== 'mindmap' ? '' : 'no-reader'}`} style={{ position: 'relative' }}>
      <div className="mem-main">
        <div className="mem-bar">
          <div className="seg" role="group" aria-label="Memory view">
            {VIEWS.map(([id, l]) => (
              <button key={id} aria-pressed={view === id} onClick={() => choose(id)}>
                {l}
              </button>
            ))}
          </div>
          {!["schema", "search"].includes(view) && (<>
          <input className="input" style={{ width: 200 }} placeholder="Filter notes" value={filters.q} onChange={setF('q')} aria-label="Filter notes" />
          {[
            ['space', 'Space'],
            ['type', 'Type'],
            ['status', 'Status'],
            ['tag', 'Tag'],
          ].map(([k, l]) =>
            facets[k].length > 0 ? (
              <select key={k} className="select" value={filters[k]} onChange={setF(k)} aria-label={l}>
                <option value="">{l}: all</option>
                {facets[k].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            ) : null,
          )}
          <label className="row small-text" style={{ gap: 5 }}>
            <input
              type="checkbox"
              checked={showOld}
              onChange={(e) => {
                setShowOld(e.target.checked);
                localStorage.setItem('mem-old', e.target.checked ? '1' : '0');
              }}
            />
            outdated
          </label>
          <div className="legend" role="group" aria-label="Groups">
            {GROUPS.map((g) => (
              <label key={g.id}>
                <input type="checkbox" checked={groups[g.id]} onChange={(e) => setGroups((x) => ({ ...x, [g.id]: e.target.checked }))} />
                <span className="sw" style={{ background: pal[g.id], border: g.id === 'missing' ? `1px dashed ${pal.ink3}` : undefined }} aria-hidden="true" />
                {g.label} ({counts[g.id]})
              </label>
            ))}
          </div>
          </>)}
        </div>
        <div className="mem-canvas">
          {view === 'schema' ? (
            <SchemaView project={project} data={data} onSelect={setSelected} />
          ) : view === 'search' ? (
            <SearchView project={project} data={data} onSelect={setSelected} />
          ) : view === 'mindmap' ? (
            <>
              <MindMap data={filtered} plan={data.plan} project={project} onSelect={setSelected} selectedId={selected?.id} onChanged={reload} />
              {selected && <Reader floating project={project} node={selected} data={data} onClose={() => setSelected(null)} onSelect={setSelected} />}
            </>
          ) : knowledge === 0 && view !== 'goals' ? (
            <div className="empty" style={{ margin: 22 }}>
              <b>The project memory is still empty.</b>
              <p style={{ margin: '8px auto 0', maxWidth: '60ch' }}>
                Claude writes notes to the memory/ folder while it works: decisions, findings, solved problems. You can also ask directly, e.g. “remember that payments go through Stripe”.
              </p>
            </div>
          ) : view === 'graph' ? (
            <>
              <Constellation data={filtered} onSelect={setSelected} selectedId={selected?.id} />
              <ShapeLegend />
            </>
          ) : view === '3d' ? (
            <Suspense fallback={<div className="pad muted">Loading the 3D view…</div>}>
              <Space3D data={filtered} onSelect={setSelected} />
            </Suspense>
          ) : view === 'timeline' ? (
            <Timeline data={filtered} sessions={state.sessions[project.id]} onSelect={setSelected} />
          ) : view === 'goals' ? (
            <GoalMap plan={data.plan} title={data.plan.title || project.name} />
          ) : view === 'mosaic' ? (
            <Mosaic data={filtered} onSelect={setSelected} />
          ) : (
            <NotesTable data={filtered} onSelect={setSelected} />
          )}
        </div>
      </div>
      {selected && view !== 'mindmap' && <Reader project={project} node={selected} data={data} onClose={() => setSelected(null)} onSelect={setSelected} />}
    </div>
  );
}

function ShapeLegend() {
  const pal = usePalette();
  return (
    <div className="legend-float" aria-label="Shape legend">
      <div className="shape-row">
        {SHAPE_LABELS.map(([shape, label]) => (
          <span key={shape} className="row" style={{ gap: 5 }}>
            <ShapeIcon shape={shape} color={pal.ink2} />
            {label}
          </span>
        ))}
      </div>
      <span>Mark size: number of links. Click a node to open the note.</span>
    </div>
  );
}

function Reader({ project, node, data, onClose, onSelect, floating = false }) {
  const { state, toast } = useStore();
  const [text, setText] = useState(null);
  useEffect(() => {
    setText(null);
    if (!node.path) return setText('');
    api
      .get(`/api/projects/${project.id}/note?path=${encodeURIComponent(node.path)}`)
      .then((d) => setText(d.text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')))
      .catch((e) => setText(`_${e.message}_`));
  }, [node.id, node.path, project.id]);
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const back = data.links.filter((l) => l.target === node.id).map((l) => ({ n: byId.get(l.source), rel: l.rel })).filter((x) => x.n);
  const out = data.links.filter((l) => l.source === node.id).map((l) => ({ n: byId.get(l.target), rel: l.rel })).filter((x) => x.n);
  const [versions, setVersions] = useState(null);
  useEffect(() => setVersions(null), [node.id]);
  const isNote = node.group === 'knowledge' && node.rel?.startsWith('memory/');
  const noteRef = node.title;
  const patch = (p, msg) => api.post(`/api/projects/${project.id}/memory/note`, { ref: noteRef, patch: p }).then(() => toast(msg)).catch((e) => toast(e.message, 'error'));
  const loadVersions = () => api.get(`/api/projects/${project.id}/memory/history?note=${encodeURIComponent(noteRef)}`).then(setVersions).catch((e) => toast(e.message, 'error'));
  const showVersion = (v) => api.get(`/api/projects/${project.id}/memory/version?note=${encodeURIComponent(noteRef)}&version=${encodeURIComponent(v)}`).then((d) => setText(`> Version from ${v.slice(0, 16).replace('T', ' ')}\n\n${d.text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')}`));
  const open = (app) => api.post('/api/open', { app, path: app === 'filamental' ? `${project.dir}\\memory` : node.path || project.dir }).catch((e) => toast(e.message, 'error'));
  return (
    <aside className={`reader ${floating ? 'floating' : ''}`} aria-label="Note">
      <div className="row">
        <span className="chip">{node.type}</span>
        {node.group !== 'plan' && node.space && <span className="chip">{node.space}</span>}
        {node.status && node.status !== 'active' && node.group !== 'plan' && <span className="chip">{node.status}</span>}
        {node.pinned && <span className="chip">pinned</span>}
        {node.private && <span className="chip">private</span>}
        <div className="grow" />
        <button className="btn ghost small" onClick={onClose}>
          Close
        </button>
      </div>
      <h2>{node.title}</h2>
      {node.rel && <span className="muted small-text">{node.rel}</span>}
      {node.tags?.length > 0 && (
        <div className="chips">
          {node.tags.map((t) => (
            <span className="chip" key={t}>
              #{t}
            </span>
          ))}
        </div>
      )}
      {node.supersededBy && (
        <p className="note-warn">
          This knowledge is outdated{node.validTo ? ` since ${node.validTo}` : ''}. Superseded by: <b>{node.supersededBy}</b>
        </p>
      )}
      {text === null ? <p className="muted">Loading…</p> : node.group === 'missing' ? <p className="muted">{node.excerpt}</p> : <Markdown text={text} />}
      {(back.length > 0 || out.length > 0) && (
        <div>
          <h3 className="section-title" style={{ fontSize: 14 }}>
            Links
          </h3>
          <div style={{ display: 'grid', gap: 4 }}>
            {out.map(({ n, rel }) => (
              <button key={`o${n.id}${rel}`} className="btn ghost small block" onClick={() => onSelect(n)}>
                <span className="muted">{REL_LABEL[rel] || rel}:</span> {n.title}
              </button>
            ))}
            {back.map(({ n, rel }) => (
              <button key={`b${n.id}${rel}`} className="btn ghost small block" onClick={() => onSelect(n)}>
                {n.title} <span className="muted">{REL_LABEL[rel] || rel} this note</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="row">
        {node.path && (
          <button className="btn small" onClick={() => open('explorer')}>
            Reveal File
          </button>
        )}
        {isNote && (
          <>
            <button className="btn small" onClick={() => patch({ pinned: !node.pinned }, node.pinned ? 'Unpinned.' : 'Pinned: the note is always in the brief.')}>
              {node.pinned ? 'Unpin' : 'Pin'}
            </button>
            <button className="btn small" onClick={() => patch({ private: !node.private }, node.private ? 'Claude can see the note again.' : 'Private: Claude will not see it in search or the brief.')}>
              {node.private ? 'Unhide' : 'Hide from Claude'}
            </button>
            {node.status !== 'archived' && (
              <button className="btn small" onClick={() => patch({ status: 'archived' }, 'Archived.')}>
                Archive
              </button>
            )}
            <button className="btn ghost small" onClick={loadVersions}>
              History
            </button>
          </>
        )}
        {state.apps.filamental && (
          <button className="btn small" onClick={() => open('filamental')}>
            Open Memory in Filamental
          </button>
        )}
      </div>
      {versions && (
        <div style={{ display: 'grid', gap: 4 }}>
          {versions.length === 0 ? (
            <span className="muted small-text">No earlier versions.</span>
          ) : (
            versions.map((v) => (
              <button key={v.version} className="btn ghost small block" onClick={() => showVersion(v.version)}>
                Version from {v.version.slice(0, 16).replace('T', ' ')}
              </button>
            ))
          )}
        </div>
      )}
    </aside>
  );
}
