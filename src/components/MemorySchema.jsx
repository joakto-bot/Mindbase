// Memory schema (types, spaces, relations, tag groups) with counts, a type-to-type relation matrix, the start-of-session
// brief preview, and engine search with the ranking explained.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { Markdown, fmtTokens } from './ui.jsx';
import { ShapeIcon, shapeOf, usePalette } from './viz/common.jsx';

const KINDS = [
  ['spaces', 'Spaces', 'Large areas of the project. A note belongs to one space (a folder in memory/).'],
  ['types', 'Note types', 'What a note is. The type sets its shape in the graph and what goes into the brief.'],
  ['relations', 'Relations', 'How notes connect. In the body: “- depends_on [[Title]]”.'],
  ['tagGroups', 'Tag groups', 'Ordered sets of tags, e.g. area or priority.'],
];

export function SchemaView({ project, data, onSelect }) {
  const { toast } = useStore();
  const wb = useWB();
  const pal = usePalette();
  const [sch, setSch] = useState(null);
  const [adding, setAdding] = useState(null);
  const [form, setForm] = useState({ id: '', label: '', description: '', values: '' });

  useEffect(() => {
    api.get(`/api/projects/${project.id}/memory/schema`).then(setSch).catch((e) => toast(e.message, 'error'));
  }, [project.id, data, toast]);

  const notes = useMemo(() => (data?.nodes || []).filter((n) => n.group === 'knowledge' && !n.generated), [data]);
  const count = (kind, id) => {
    if (kind === 'spaces') return notes.filter((n) => n.space === id).length;
    if (kind === 'types') return notes.filter((n) => n.type === id).length;
    if (kind === 'relations') return (data?.links || []).filter((l) => l.rel === id).length;
    return null;
  };

  // Type x type matrix of links between knowledge notes.
  const matrix = useMemo(() => {
    const byId = new Map(notes.map((n) => [n.id, n]));
    const cells = new Map();
    for (const l of data?.links || []) {
      const a = byId.get(l.source);
      const b = byId.get(l.target);
      if (!a || !b) continue;
      const k = `${a.type}|${b.type}`;
      cells.set(k, (cells.get(k) || 0) + 1);
    }
    const types = [...new Set(notes.map((n) => n.type))].sort();
    const max = Math.max(1, ...cells.values());
    return { types, cells, max };
  }, [notes, data]);

  if (!sch) return <div className="pad muted">Loading the schema…</div>;
  const { schema, stats } = sch;
  const outdated = stats.byStatus.filter((s) => s.k === 'outdated' || s.k === 'archived').reduce((a, s) => a + s.n, 0);

  const save = async () => {
    const id = form.id.trim();
    if (!id) return;
    const entry = adding === 'tagGroups' ? { id, label: form.label || id, values: form.values.split(',').map((v) => v.trim()).filter(Boolean) } : { id, label: form.label || id, description: form.description };
    const next = { types: schema.types, spaces: schema.spaces, relations: schema.relations, tagGroups: schema.tagGroups, [adding]: [...schema[adding], entry] };
    try {
      setSch(await api.put(`/api/projects/${project.id}/memory/schema`, next));
      setAdding(null);
      setForm({ id: '', label: '', description: '', values: '' });
      toast('Schema saved. Claude sees the changes in the next chat.');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div className="schema pad">
      <div className="summary-strip panel">
        <div>
          <div className="big">{stats.total - outdated}</div>
          <div className="lbl">active notes</div>
        </div>
        <div>
          <div className="big">{outdated}</div>
          <div className="lbl">outdated and archived</div>
        </div>
        <div>
          <div className="big">{(data?.links || []).filter((l) => !String(l.target).startsWith('missing:')).length}</div>
          <div className="lbl">links</div>
        </div>
        <div>
          <div className="big">{(data?.nodes || []).filter((n) => n.group === 'missing').length}</div>
          <div className="lbl">missing notes</div>
        </div>
      </div>

      <div className="schema-grid">
        {KINDS.map(([kind, label, help]) => {
          const list = schema[kind];
          const max = Math.max(1, ...list.map((x) => count(kind, x.id) || 0));
          return (
            <section className="panel pad-panel schema-col" key={kind} aria-label={label}>
              <div className="row">
                <h3 className="section-title" style={{ margin: 0 }}>
                  {label}
                </h3>
                <div className="grow" />
                <button className="btn ghost small" onClick={() => setAdding(adding === kind ? null : kind)}>
                  {adding === kind ? 'Cancel' : 'Add'}
                </button>
              </div>
              <p className="muted small-text">{help}</p>
              {adding === kind && (
                <div className="schema-form">
                  <input className="input" placeholder="id, e.g. contract" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
                  <input className="input" placeholder="Label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
                  {kind === 'tagGroups' ? (
                    <input className="input" placeholder="Values, comma-separated" value={form.values} onChange={(e) => setForm({ ...form, values: e.target.value })} />
                  ) : (
                    <input className="input" placeholder="Description for Claude: when to use it" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                  )}
                  <button className="btn primary small" onClick={save}>
                    Save
                  </button>
                </div>
              )}
              <ul className="schema-list">
                {list.map((x) => {
                  const c = count(kind, x.id);
                  return (
                    <li key={x.id} title={x.description || ''}>
                      <div className="row" style={{ gap: 8 }}>
                        {kind === 'types' && <ShapeIcon shape={shapeOf(x.id)} color={pal.knowledge} />}
                        {kind === 'relations' && (
                          <span className="rel-glyph" aria-hidden="true">
                            →
                          </span>
                        )}
                        <b>{x.label}</b>
                        <div className="grow" />
                        {c !== null && <span className="num muted">{c}</span>}
                      </div>
                      {kind === 'tagGroups' ? (
                        <div className="chips">
                          {x.values.map((v) => (
                            <span className="chip" key={v}>
                              #{v}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <>
                          {c !== null && (
                            <div className="schema-bar" aria-hidden="true">
                              <i style={{ width: `${(c / max) * 100}%` }} />
                            </div>
                          )}
                          {x.description && <span className="muted small-text">{x.description}</span>}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <section className="panel pad-panel" style={{ marginTop: 14 }} aria-label="Link matrix">
        <h3 className="section-title" style={{ marginTop: 0 }}>
          How types link to each other
        </h3>
        <p className="muted small-text">The row links to the column. A darker cell means more links. Empty rows are types without links: worth connecting.</p>
        {matrix.types.length < 2 ? (
          <p className="muted">Not enough notes to show the matrix.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="matrix">
              <thead>
                <tr>
                  <th />
                  {matrix.types.map((t) => (
                    <th key={t} scope="col">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.types.map((a) => (
                  <tr key={a}>
                    <th scope="row">{a}</th>
                    {matrix.types.map((b) => {
                      const v = matrix.cells.get(`${a}|${b}`) || 0;
                      return (
                        <td key={b} title={`${a} → ${b}: ${v}`} style={{ background: v ? `color-mix(in oklab, var(--accent) ${15 + (v / matrix.max) * 70}%, var(--surface-chart))` : undefined, color: v / matrix.max > 0.55 ? 'var(--accent-ink)' : undefined }}>
                          {v || ''}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <BriefPreview project={project} />

      <section className="panel pad-panel" style={{ marginTop: 14, display: 'grid', gap: 8 }} aria-label="Cleanup">
        <h3 className="section-title" style={{ margin: 0 }}>
          Memory cleanup
        </h3>
        <p className="muted small-text" style={{ margin: 0 }}>
          Claude reviews the notes: merges duplicates, marks outdated ones by superseding them, links notes without relations, fixes types and spaces, and describes contradictions instead of guessing. Nothing is deleted, and every change goes to the history.
        </p>
        <button
          className="btn"
          style={{ justifySelf: 'start' }}
          onClick={() =>
            wb
              .sendToChat(
                'Clean up the project memory with the memory_* tools. 1) memory_schema and memory_list to see the whole picture. 2) Find duplicates and notes on the same topic: merge with memory_update (add the missing facts to the better note) and memory_supersede for the worse one. 3) Link notes without relations to the right hub, goal or module with memory_link; if a topic has 4+ notes and no hub, create one. 4) Fix clearly wrong types and spaces. 5) Contradictions: do not settle them yourself, add a contradicts relation and describe them in your reply. Delete nothing. End with a short list of changes.',
                { newChat: true, options: { ...project.config.defaults, model: 'sonnet' } },
              )
              .then(() => toast('Claude is cleaning up the memory in a new chat (Sonnet, to keep it cheap).'))
              .catch((e) => toast(e.message, 'error'))
          }
        >
          Clean Up Memory with Claude
        </button>
      </section>

      <section className="panel pad-panel" style={{ marginTop: 14 }}>
        <h3 className="section-title" style={{ marginTop: 0 }}>
          Note format
        </h3>
        <p className="muted small-text">Notes are plain Markdown files: open them in Obsidian, Filamental or any editor. You can write them by hand and Mindbase indexes them itself.</p>
        <pre className="code-sample">{`---
title: Payments through Stripe
type: decision
space: business
tags: [payments, priority-high]
importance: 4
---
We chose Stripe because it supports local payment methods and has a good API.
Rejected: PayPal (weaker docs).

- [fact] Fee 1.4% + 0.25 EUR #costs
- depends_on [[Company account]]
- relates_to [[Shop]]`}</pre>
        {onSelect && null}
      </section>
    </div>
  );
}

function BriefPreview({ project }) {
  const { toast } = useStore();
  const [budget, setBudget] = useState(project.config?.memory?.briefBudget || 1200);
  const [brief, setBrief] = useState(null);
  useEffect(() => {
    api.get(`/api/projects/${project.id}/memory/brief?budget=${budget}`).then(setBrief).catch((e) => toast(e.message, 'error'));
  }, [project.id, budget, toast]);
  const saveBudget = async () => {
    try {
      await api.put(`/api/projects/${project.id}/config`, { memory: { ...(project.config?.memory || {}), briefBudget: budget } });
      toast('Brief budget saved.');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <section className="panel pad-panel" style={{ marginTop: 14 }} aria-label="Brief">
      <div className="row">
        <h3 className="section-title" style={{ margin: 0 }}>
          What Claude gets at the start of a chat
        </h3>
        <div className="grow" />
        <label className="row small-text" style={{ gap: 6 }}>
          Budget
          <select className="select" value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
            {[400, 800, 1200, 2000, 3000].map((b) => (
              <option key={b} value={b}>
                {b} tokens
              </option>
            ))}
          </select>
        </label>
        <button className="btn small" onClick={saveBudget}>
          Set for Project
        </button>
      </div>
      <p className="muted small-text">
        This summary goes into every new chat, so Claude knows the key decisions right away. It reads the rest with memory_search only when it needs it. Pinned notes always come first; private notes never appear.
      </p>
      {brief ? (
        <>
          <div className="brief-box">
            <Markdown text={brief.text} />
          </div>
          <span className="muted small-text">about {fmtTokens(brief.tokens)} tokens</span>
        </>
      ) : (
        <p className="muted">Loading…</p>
      )}
    </section>
  );
}

// Six ranking signals shown as three groups, so the bar uses the three validated categorical slots.
const W = { text: 0.5, title: 0.15, recency: 0.1, importance: 0.1, pinned: 0.08, graph: 0.07 };
const GROUPS3 = [
  ['match', 'match: body and title', ['text', 'title'], 'var(--g-knowledge)'],
  ['context', 'context: recency, importance, pinned', ['recency', 'importance', 'pinned'], 'var(--g-plan)'],
  ['graph', 'graph neighbourhood', ['graph'], 'var(--g-claude)'],
];
const part = (h, keys) => keys.reduce((a, k) => a + (h.explain[k] || 0) * W[k], 0);

export function SearchView({ project, data, onSelect }) {
  const { toast } = useStore();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [hits, setHits] = useState(null);
  useEffect(() => {
    if (!q.trim()) return setHits(null);
    const t = setTimeout(() => {
      api.get(`/api/projects/${project.id}/memory/search?q=${encodeURIComponent(q)}${all ? '&all=1' : ''}`).then(setHits).catch((e) => toast(e.message, 'error'));
    }, 200);
    return () => clearTimeout(t);
  }, [q, all, project.id, toast]);
  const byTitle = new Map((data?.nodes || []).map((n) => [n.title, n]));
  return (
    <div className="pad" style={{ maxWidth: 900 }}>
      <div className="row">
        <input className="input grow" autoFocus placeholder="Search the way Claude searches (handles word forms and missing accents)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Query" />
        <label className="row small-text" style={{ gap: 6 }}>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> include outdated
        </label>
      </div>
      <div className="row small-text muted" style={{ flexWrap: 'wrap', gap: 12, margin: '10px 0' }} aria-label="Ranking legend">
        {GROUPS3.map(([k, l, keys, c]) => (
          <span key={k} className="row" style={{ gap: 5 }}>
            <i className="rank-sw" style={{ background: c }} aria-hidden="true" />
            {l} (up to {Math.round(keys.reduce((a, x) => a + W[x], 0) * 100)}%)
          </span>
        ))}
      </div>
      {hits === null ? (
        <p className="muted">Type a query. The score is a sum of signals: the longer the bar, the higher the note ranks for Claude.</p>
      ) : hits.length === 0 ? (
        <p className="muted">Nothing matches.</p>
      ) : (
        <ol className="hits">
          {hits.map((h) => (
            <li key={h.id}>
              <button className="hit" onClick={() => byTitle.get(h.title) && onSelect(byTitle.get(h.title))}>
                <div className="row">
                  <b>{h.title}</b>
                  <span className="chip">{h.type}</span>
                  <span className="chip">{h.space}</span>
                  {h.status !== 'active' && <span className="chip">{h.status}</span>}
                  <div className="grow" />
                  <span className="num muted">{h.score.toFixed(2)}</span>
                </div>
                <div className="rank-bar" title={GROUPS3.map(([, l, keys]) => `${l}: ${part(h, keys).toFixed(3)}`).join('\n')}>
                  {GROUPS3.map(([k, , keys, c]) => (
                    <i key={k} style={{ width: `${part(h, keys) * 100}%`, background: c }} />
                  ))}
                </div>
                <span className="muted small-text">{h.excerpt}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
