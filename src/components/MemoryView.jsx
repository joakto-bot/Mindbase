// Project memory: a gallery of layouts over one model (viz/model.js: one colour per memory space everywhere),
// filters, a space legend that doubles as a filter, and a note reader with links and history.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { I } from '../workbench/parts.jsx';
import { Markdown } from './ui.jsx';
import Constellation from './viz/Constellation.jsx';
import MindMap from './viz/MindMap.jsx';
import { Bubbles, Orbits } from './viz/Hierarchy.jsx';
import Threads from './viz/Threads.jsx';
import Cards from './viz/Cards.jsx';
import Freshness from './viz/Freshness.jsx';
import { GoalMap, Mosaic, NotesTable, Timeline } from './viz/Charts.jsx';
import { layoutById, LayoutPicker, normalizeLayout } from './viz/layouts.jsx';
import { usePalette } from './viz/common.jsx';
import { ago, buildTree, memoryModel, TYPE_ICON } from './viz/model.js';
import { SchemaView, SearchView } from './MemorySchema.jsx';
import '../styles/memory.css';

const Space3D = lazy(() => import('./viz/Space3D.jsx'));

const REL_LABEL = { mentions: 'mentions', relates_to: 'relates to', depends_on: 'depends on', derived_from: 'derived from', part_of: 'is part of', supersedes: 'supersedes', contradicts: 'contradicts', source: 'source' };
const KINDS = [
  ['plan', 'Plan'],
  ['notes', 'Notes'],
  ['research', 'Research'],
  ['claude', 'Claude memory'],
  ['missing', 'Missing'],
];
const kindOf = (n) => (n.group === 'knowledge' ? (n.id.startsWith('research:') ? 'research' : 'notes') : n.group);
const NO_FILTERS = new Set(['schema', 'search', 'goals']);
const THREE_D = { '3d': 'space', cone: 'cone', galaxy: 'galaxy', globe: 'globe' };

// a branch tree for the hierarchical layouts: no empty branches
function prune(tree) {
  tree.children = tree.children.filter((b) => b.children.some((c) => c.kind !== 'task') || (b.role === 'space' && b.hub));
  return tree;
}

export default function MemoryView({ project, initialView, initialNote }) {
  const { state, toast } = useStore();
  const pal = usePalette();
  const [data, setData] = useState(null);
  const [view, setView] = useState(() => normalizeLayout(initialView || localStorage.getItem('mem-view') || 'mindmap'));
  useEffect(() => {
    if (initialView) setView(normalizeLayout(initialView));
  }, [initialView]);
  const [show, setShow] = useState(() => {
    try {
      return { plan: true, notes: true, research: true, claude: true, missing: true, ...JSON.parse(localStorage.getItem('mem-show') || '{}') };
    } catch {
      return { plan: true, notes: true, research: true, claude: true, missing: true };
    }
  });
  const [hidden, setHidden] = useState(() => new Set());
  const [filters, setFilters] = useState({ q: '', type: '', status: '', tag: '' });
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

  // a note picked in the side bar opens here
  const lastNote = useRef(null);
  useEffect(() => {
    if (!data || !initialNote || lastNote.current === initialNote) return;
    lastNote.current = initialNote;
    const n = data.nodes.find((x) => x.id === initialNote);
    if (n) setSelected(n);
  }, [data, initialNote]);

  const choose = (v) => {
    setView(v);
    localStorage.setItem('mem-view', v);
  };
  const toggleShow = (k) =>
    setShow((s) => {
      const next = { ...s, [k]: !s[k] };
      localStorage.setItem('mem-show', JSON.stringify(next));
      return next;
    });

  const model = useMemo(() => (data ? memoryModel(data, project, pal) : null), [data, project, pal]);

  const facets = useMemo(() => {
    const f = { type: new Set(), status: new Set(), tag: new Set() };
    for (const n of data?.nodes || []) {
      if (n.group !== 'plan' && n.group !== 'missing') f.status.add(n.status);
      f.type.add(n.type);
      for (const t of n.tags || []) f.tag.add(t);
    }
    return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, [...v].filter(Boolean).sort()]));
  }, [data]);

  const filtered = useMemo(() => {
    if (!data || !model) return null;
    const q = filters.q.trim().toLowerCase();
    const keep = new Set(
      data.nodes
        .filter((n) => n.id === 'PROJECT' || show[kindOf(n)])
        .filter((n) => !n.generated)
        .filter((n) => showOld || !['outdated', 'archived'].includes(n.status))
        .filter((n) => !q || n.title.toLowerCase().includes(q) || n.excerpt?.toLowerCase().includes(q) || n.tags?.some((t) => t.toLowerCase().includes(q)))
        .filter((n) => !filters.type || n.type === filters.type || n.id === 'PROJECT')
        .filter((n) => !filters.status || n.status === filters.status || n.group === 'plan')
        .filter((n) => !filters.tag || n.tags?.includes(filters.tag))
        .filter((n) => {
          const b = model.branchOf(n);
          return !b || !hidden.has(b.id);
        })
        .map((n) => n.id),
    );
    return { ...data, nodes: data.nodes.filter((n) => keep.has(n.id)), links: data.links.filter((l) => keep.has(l.source) && keep.has(l.target)) };
  }, [data, model, show, filters, showOld, hidden]);

  // the branch tree of what is shown, with the colours of the full memory
  const ftree = useMemo(() => {
    if (!filtered || !model) return null;
    const planOn = show.plan && !hidden.has('b:goals');
    const plan = planOn ? data.plan : { ...data.plan, goals: [], tasks: [] };
    return prune(buildTree(filtered, plan, project, model.slots, pal));
  }, [filtered, model, data, project, pal, show.plan, hidden]);

  if (!data || !model || !filtered) return <div className="pad muted">Loading memory…</div>;
  const counts = new Map();
  for (const n of data.nodes) {
    const b = model.branchOf(n);
    if (b && n.id !== 'PROJECT' && !(b.hub && b.hub.id === n.id)) counts.set(b.id, (counts.get(b.id) || 0) + 1);
  }
  const kindCount = Object.fromEntries(KINDS.map(([k]) => [k, data.nodes.filter((n) => kindOf(n) === k && n.id !== 'PROJECT').length]));
  const knowledge = kindCount.notes + kindCount.claude + kindCount.research;
  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const filtersOn = !NO_FILTERS.has(view);
  const lay = layoutById(view);
  const shown = filtered.nodes.filter((n) => n.group !== 'plan' && n.group !== 'missing').length;
  const common = { data: filtered, onSelect: setSelected, selectedId: selected?.id, colorOf: model.colorOf, branchOf: model.branchOf, branches: model.branches };
  const floating = view === 'mindmap' || view in THREE_D;

  return (
    <div className={`mem ${selected && !floating ? '' : 'no-reader'}`} style={{ position: 'relative' }}>
      <div className="mem-main">
        <div className="mem-head">
          <LayoutPicker value={view} onChange={choose} />
          <span className="mem-desc">{lay.desc}</span>
          <span className="grow" />
          <span className="mem-count">
            {shown === knowledge ? `${knowledge} notes` : `${shown} of ${knowledge} notes`}, {filtered.links.length} links
          </span>
        </div>
        {filtersOn && (
          <div className="mem-filters">
            <label className="mem-search">
              <I name="filter" />
              <input placeholder="Filter notes" value={filters.q} onChange={setF('q')} aria-label="Filter notes" />
            </label>
            {[
              ['type', 'Type'],
              ['status', 'Status'],
              ['tag', 'Tag'],
            ].map(([k, l]) =>
              facets[k].length > 0 ? (
                <select key={k} className="select mem-select" value={filters[k]} onChange={setF(k)} aria-label={l}>
                  <option value="">{l}: all</option>
                  {facets[k].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              ) : null,
            )}
            <span className="mem-sep" />
            <div className="mem-toggles" role="group" aria-label="Show">
              {KINDS.filter(([k]) => kindCount[k] > 0 || k === 'plan').map(([k, l]) => (
                <button key={k} aria-pressed={!!show[k]} onClick={() => toggleShow(k)}>
                  {l}
                </button>
              ))}
              <button
                aria-pressed={showOld}
                onClick={() => {
                  setShowOld(!showOld);
                  localStorage.setItem('mem-old', showOld ? '0' : '1');
                }}
                title="Show outdated and archived notes"
              >
                Outdated
              </button>
            </div>
          </div>
        )}
        {filtersOn && (
          <div className="mem-legend" role="group" aria-label="Branches: click to hide or show">
            {model.branches.map((b) => (
              <button key={b.id} className="mem-chip" aria-pressed={!hidden.has(b.id)} style={{ '--c': b.color }} onClick={() => setHidden((h) => (h.has(b.id) ? (h.delete(b.id), new Set(h)) : new Set(h.add(b.id))))} title={hidden.has(b.id) ? `Show ${b.title}` : `Hide ${b.title}`}>
                <span className="dot" aria-hidden="true" />
                {b.title}
                {counts.get(b.id) ? <span className="n">{counts.get(b.id)}</span> : null}
              </button>
            ))}
            {hidden.size > 0 && (
              <button className="mem-chip reset" onClick={() => setHidden(new Set())}>
                Show all
              </button>
            )}
          </div>
        )}
        <div className="mem-canvas">
          {view === 'schema' ? (
            <SchemaView project={project} data={data} onSelect={setSelected} />
          ) : view === 'search' ? (
            <SearchView project={project} data={data} onSelect={setSelected} />
          ) : view === 'goals' ? (
            <GoalMap plan={data.plan} title={data.plan.title || project.name} />
          ) : view === 'mindmap' ? (
            <MindMap data={filtered} plan={data.plan} project={project} onSelect={setSelected} selectedId={selected?.id} onChanged={reload} slots={model.slots} />
          ) : knowledge === 0 ? (
            <div className="empty" style={{ margin: 22 }}>
              <b>The project memory is still empty.</b>
              <p style={{ margin: '8px auto 0', maxWidth: '60ch' }}>Claude writes notes to the memory/ folder while it works: decisions, findings, solved problems. You can also ask directly, for example “remember that payments go through Stripe”.</p>
            </div>
          ) : view === 'graph' ? (
            <Constellation {...common} />
          ) : view in THREE_D ? (
            <Suspense fallback={<div className="pad muted">Loading the 3D view…</div>}>
              <Space3D {...common} tree={ftree} mode={THREE_D[view]} />
            </Suspense>
          ) : view === 'orbits' ? (
            <Orbits {...common} tree={ftree} project={project} />
          ) : view === 'bubbles' ? (
            <Bubbles {...common} tree={ftree} />
          ) : view === 'threads' ? (
            <Threads {...common} />
          ) : view === 'timeline' ? (
            <Timeline {...common} sessions={state.sessions[project.id]} />
          ) : view === 'fresh' ? (
            <Freshness {...common} />
          ) : view === 'mosaic' ? (
            <Mosaic {...common} />
          ) : view === 'cards' ? (
            <Cards {...common} tree={ftree} />
          ) : (
            <NotesTable {...common} />
          )}
          {selected && floating && <Reader floating project={project} node={selected} data={data} model={model} onClose={() => setSelected(null)} onSelect={setSelected} />}
        </div>
      </div>
      {selected && !floating && <Reader project={project} node={selected} data={data} model={model} onClose={() => setSelected(null)} onSelect={setSelected} />}
    </div>
  );
}

function Reader({ project, node, data, model, onClose, onSelect, floating = false }) {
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
  const branch = model.branchOf(node);
  const patch = (p, msg) => api.post(`/api/projects/${project.id}/memory/note`, { ref: noteRef, patch: p }).then(() => toast(msg)).catch((e) => toast(e.message, 'error'));
  const loadVersions = () => api.get(`/api/projects/${project.id}/memory/history?note=${encodeURIComponent(noteRef)}`).then(setVersions).catch((e) => toast(e.message, 'error'));
  const showVersion = (v) => api.get(`/api/projects/${project.id}/memory/version?note=${encodeURIComponent(noteRef)}&version=${encodeURIComponent(v)}`).then((d) => setText(`> Version from ${v.slice(0, 16).replace('T', ' ')}\n\n${d.text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')}`));
  const open = (app) => api.post('/api/open', { app, path: app === 'filamental' ? `${project.dir}\\memory` : node.path || project.dir }).catch((e) => toast(e.message, 'error'));
  const LinkRow = ({ n, label }) => (
    <button className="reader-link" onClick={() => onSelect(n)}>
      <span className="dot" style={{ background: model.colorOf(n) }} aria-hidden="true" />
      <span className="t">{n.title}</span>
      <span className="r">{label}</span>
    </button>
  );
  return (
    <aside className={`reader ${floating ? 'floating' : ''}`} aria-label="Note" style={{ '--c': model.colorOf(node) }}>
      <div className="reader-top">
        <span className="reader-branch">
          <span className="dot" aria-hidden="true" />
          {branch?.title || (node.group === 'missing' ? 'Missing note' : node.space)}
        </span>
        <span className="grow" />
        <button className="btn ghost small" onClick={onClose} aria-label="Close the note">
          <I name="close" />
        </button>
      </div>
      <h2>{node.title}</h2>
      <div className="reader-meta">
        <span>
          <I name={TYPE_ICON[node.type] || 'note'} /> {node.type}
        </span>
        {node.updated && <span title={new Date(node.updated).toLocaleString()}>updated {ago(node.updated)}</span>}
        {node.status && node.status !== 'active' && node.group !== 'plan' && <span className="chip">{node.status}</span>}
        {node.pinned && <span className="chip">pinned</span>}
        {node.private && <span className="chip">private</span>}
      </div>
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
      <div className="reader-body">{text === null ? <p className="muted">Loading…</p> : node.group === 'missing' ? <p className="muted">{node.excerpt}</p> : <Markdown text={text} />}</div>
      {(back.length > 0 || out.length > 0) && (
        <div className="reader-links">
          <h3>Links</h3>
          {out.map(({ n, rel }) => (
            <LinkRow key={`o${n.id}${rel}`} n={n} label={REL_LABEL[rel] || rel} />
          ))}
          {back.map(({ n, rel }) => (
            <LinkRow key={`b${n.id}${rel}`} n={n} label={`${REL_LABEL[rel] || rel} this`} />
          ))}
        </div>
      )}
      <div className="row reader-actions">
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
