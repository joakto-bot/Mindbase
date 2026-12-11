// Memory side view: the layouts to open (grouped as in the gallery), and the notes grouped by space, each space in
// its colour from the memory palette (viz/model.js).
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, Section } from '../workbench/parts.jsx';
import { GROUP_ORDER, LAYOUTS } from '../components/viz/layouts.jsx';
import { spaceSlots } from '../components/viz/model.js';

const spaceColor = (slots, sp) => (sp === 'research' && !slots.has('research') ? 'var(--mem-research)' : slots.get(sp) && slots.get(sp) !== 'other' ? `var(--mem-${slots.get(sp)})` : 'var(--mem-other)');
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
  const slots = useMemo(() => spaceSlots(data?.nodes || []), [data]);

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
          <IconBtn icon="add" title="Ask the AI to remember something" onClick={() => wb.focusChat({ text: 'Remember in the project memory: ' })} />
          <IconBtn icon="symbol-structure" title="Edit Memory Schema" onClick={() => wb.openEditor('memory', { view: 'schema' })} />
        </span>
      </div>
      <div className="pane-body">
        <Section id="mem-views" title="Layouts">
          <div className="tree">
            {GROUP_ORDER.map((g) => (
              <div key={g}>
                <div className="trow tgroup" style={{ paddingLeft: 12 }} aria-hidden="true">
                  <span className="label">{g}</span>
                </div>
                {LAYOUTS.filter((l) => l.group === g).map((l) => (
                  <div key={l.id} className="trow" style={{ paddingLeft: 20 }} onClick={() => wb.openEditor('memory', { view: l.id })} title={l.desc}>
                    <I name={l.icon} className="fi" />
                    <span className="label">{l.label}</span>
                  </div>
                ))}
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
                    <span className="space-dot" style={{ background: spaceColor(slots, space) }} aria-hidden="true" />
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
                            {n.private && <I name="eye-closed" title="Private: hidden from the AI" />}
                          </span>
                        </div>
                      ))}
                </div>
              );
            })}
            {notes.length === 0 && (
              <div className="view-empty">
                The AI writes notes here while it works: decisions, discoveries, solved problems and your preferences. You can also ask directly, e.g. “remember that payments go through Stripe”.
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
