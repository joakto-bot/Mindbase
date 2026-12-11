// Cards: one column per branch (same order and colour as the mind map), one card per note, newest first.
// The quickest way to read the memory rather than look at it.
import { useMemo } from 'react';
import { I } from '../../workbench/parts.jsx';
import { ago, TYPE_ICON } from './model.js';

export default function Cards({ data, tree, onSelect, selectedId, colorOf, branchOf }) {
  const columns = useMemo(() => {
    const order = tree.children.map((b) => b.id);
    const cols = new Map(tree.children.map((b) => [b.id, { id: b.id, title: b.title, color: b.color, icon: b.icon, notes: [] }]));
    const loose = { id: 'other', title: 'Other', color: null, icon: 'circle-large-outline', notes: [] };
    for (const n of data.nodes) {
      if (n.type === 'project' || n.group === 'missing' || n.generated) continue;
      const b = branchOf(n);
      // a hub names its branch: show it as the column's description, not as a card
      if (b && b.hub && b.hub.id === n.id) {
        cols.get(b.id).hub = n;
        continue;
      }
      (b && cols.get(b.id) ? cols.get(b.id) : loose).notes.push(n);
    }
    for (const c of [...cols.values(), loose]) c.notes.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.updated || '').localeCompare(String(a.updated || '')));
    return [...order.map((id) => cols.get(id)), loose].filter((c) => c.notes.length || c.hub);
  }, [data, tree, branchOf]);

  if (!columns.length) return <div className="empty" style={{ margin: 22 }}>No notes match the filters.</div>;
  return (
    <div className="cards-wrap">
      {columns.map((c) => (
        <section key={c.id} className="cards-col" style={{ '--c': c.color || 'var(--mem-other)' }} aria-label={c.title}>
          <header>
            <span className="dot" aria-hidden="true" />
            <h3>{c.title}</h3>
            <span className="n">{c.notes.length}</span>
          </header>
          {c.hub?.excerpt && (
            <button className="cards-hub" onClick={() => onSelect(c.hub)}>
              {c.hub.excerpt}
            </button>
          )}
          <div className="cards-list">
            {c.notes.map((n) => {
              const old = ['outdated', 'archived'].includes(n.status);
              return (
                <button key={n.id} className={`mcard ${n.id === selectedId ? 'sel' : ''} ${old ? 'old' : ''}`} style={{ '--c': colorOf(n) }} onClick={() => onSelect(n)}>
                  <span className="mcard-type">
                    <I name={n.group === 'plan' ? 'target' : TYPE_ICON[n.type] || 'note'} />
                    {n.type}
                    {n.status && n.status !== 'active' && n.group !== 'plan' && <em>{n.status}</em>}
                    {n.pinned && <I name="pinned" title="Pinned: always in the brief" />}
                    {n.private && <I name="eye-closed" title="Private: hidden from Claude" />}
                  </span>
                  <b>{n.title}</b>
                  {n.excerpt && <span className="mcard-x">{n.excerpt}</span>}
                  <span className="mcard-foot">
                    {n.updated && <span>{ago(n.updated)}</span>}
                    <span>
                      {n.degree || 0} {n.degree === 1 ? 'link' : 'links'}
                    </span>
                    {n.tags?.length > 0 && <span className="tags">{n.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
