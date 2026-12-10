// Memory side view: visualisations to open, and the notes grouped by space and type.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, Section } from '../workbench/parts.jsx';

export const MEMORY_VIEWS = [
  ['mindmap', 'Mind Map', 'type-hierarchy'],
  ['graph', 'Constellation', 'type-hierarchy-sub'],
  ['3d', '3D Space', 'globe'],
  ['timeline', 'Timeline', 'history'],
  ['goals', 'Goal Map', 'target'],
  ['mosaic', 'Mosaic', 'layout'],
  ['table', 'Notes Table', 'table'],
  ['search', 'Search', 'search'],
  ['schema', 'Schema', 'symbol-structure'],
];
const TYPE_ICON = { decision: 'law', knowledge: 'book', problem: 'bug', idea: 'lightbulb', resource: 'link', person: 'person', preference: 'heart', research: 'beaker', session: 'comment', hub: 'circle-large-outline', note: 'note', index: 'list-tree', goal: 'target', project: 'project' };

export default function MemorySideView() {
  const { state } = useStore();
  const wb = useWB();
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState(() => new Set(['__spaces']));
  useEffect(() => {
    if (!wb.projectId) return;
    api.get(`/api/projects/${wb.projectId}/memory`).then(setData).catch(() => setData(null));
  }, [wb.projectId, state.memoryVersion[wb.projectId]]);

  const tree = useMemo(() => {
    const out = new Map();
    for (const n of data?.nodes || []) {
      if (n.group !== 'knowledge' || n.generated) continue;
      if (filter && !`${n.title} ${n.tags?.join(' ')}`.toLowerCase().includes(filter.toLowerCase())) continue;
      const sp = n.id.startsWith('research:') ? 'research' : n.space || 'general';
      if (!out.has(sp)) out.set(sp, []);
      out.get(sp).push(n);
    }
    return [...out.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data, filter]);

  if (!wb.projectId) {
    return (
      <>
        <div className="pane-title">Memory</div>
        <div className="view-empty">Open a project to see its memory.</div>
      </>
    );
  }
  const notes = (data?.nodes || []).filter((n) => n.group === 'knowledge' && !n.generated);
  const claudeNotes = (data?.nodes || []).filter((n) => n.group === 'claude');
  const toggle = (k) => setOpen((s) => (s.has(k) ? (s.delete(k), new Set(s)) : new Set(s.add(k))));
  const openNote = (n) => wb.openEditor('memory', { view: wb.tabs.find((t) => t.type === 'memory')?.input?.view || 'mindmap', note: n.id });

  return (
    <>
      <div className="pane-title">
        Memory
        <span className="actions">
          <IconBtn icon="add" title="Ask Claude to remember something" onClick={() => wb.focusChat({ text: 'Remember in the project memory: ' })} />
          <IconBtn icon="symbol-structure" title="Edit Memory Schema" onClick={() => wb.openEditor('memory', { view: 'schema' })} />
        </span>
      </div>
      <div className="pane-body">
        <Section id="mem-views" title="Visualise">
          <div className="tree">
            {MEMORY_VIEWS.map(([id, label, icon]) => (
              <div key={id} className="trow" style={{ paddingLeft: 20 }} onClick={() => wb.openEditor('memory', { view: id })}>
                <I name={icon} className="fi" />
                <span className="label">{label}</span>
              </div>
            ))}
          </div>
        </Section>
        <Section id="mem-notes" title={`Notes (${notes.length})`} grow>
          <div className="side-filter" style={{ paddingTop: 4 }}>
            <input className="input" placeholder="Filter notes" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          <div className="tree">
            {tree.map(([space, list]) => {
              const isOpen = open.has(space) || !!filter;
              return (
                <div key={space}>
                  <div className="trow" style={{ paddingLeft: 8 }} onClick={() => toggle(space)}>
                    <span className="twist">
                      <I name={isOpen ? 'chevron-down' : 'chevron-right'} />
                    </span>
                    <I name="folder-library" className="fi" />
                    <span className="label">{space}</span>
                    <span className="end">{list.length}</span>
                  </div>
                  {isOpen &&
                    list
                      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || a.title.localeCompare(b.title))
                      .map((n) => (
                        <div key={n.id} className="trow" style={{ paddingLeft: 30, opacity: ['outdated', 'archived'].includes(n.status) ? 0.55 : 1 }} onClick={() => openNote(n)} title={n.excerpt}>
                          <I name={TYPE_ICON[n.type] || 'note'} className="fi" />
                          <span className="label" style={['outdated', 'archived'].includes(n.status) ? { textDecoration: 'line-through' } : undefined}>
                            {n.title}
                          </span>
                          <span className="end">
                            {n.pinned && <I name="pinned" title="Pinned: always in the brief" />}
                            {n.private && <I name="eye-closed" title="Private: hidden from Claude" />}
                          </span>
                        </div>
                      ))}
                </div>
              );
            })}
            {notes.length === 0 && (
              <div className="view-empty">
                Claude writes notes here while it works: decisions, discoveries, solved problems and your preferences. You can also ask directly, e.g. “remember that payments go through Stripe”.
              </div>
            )}
          </div>
        </Section>
        {claudeNotes.length > 0 && (
          <Section id="mem-claude" title={`Claude Code auto-memory (${claudeNotes.length})`} defaultOpen={false}>
            <div className="tree">
              {claudeNotes.map((n) => (
                <div key={n.id} className="trow" style={{ paddingLeft: 20 }} onClick={() => openNote(n)}>
                  <I name="sparkle" className="fi" style={{ color: 'var(--claude)' }} />
                  <span className="label">{n.title}</span>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>
    </>
  );
}
