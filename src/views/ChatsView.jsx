// AI chats: the open project's conversations and Multi lane groups, and Quick Chats (no project), with status and actions.
import { useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, Section, useContextMenu, timeAgo } from '../workbench/parts.jsx';

export function statusText(s) {
  if (s.status === 'permission') return 'waiting for you';
  if (s.status === 'running') return s.loop?.active ? `loop ${s.loop.iter}/${s.loop.max}` : 'working';
  return timeAgo(s.updatedAt);
}

export default function ChatsView() {
  const { state, toast } = useStore();
  const wb = useWB();
  const [filter, setFilter] = useState('');
  const [openMenu, menuEl] = useContextMenu();
  const match = (s) => !filter || s.title.toLowerCase().includes(filter.toLowerCase());
  const list = wb.projectId ? state.sessions[wb.projectId] || [] : [];
  const quickList = state.sessions.quick || [];
  const shown = list.filter(match);
  const quickShown = quickList.filter(match);
  const groups = useMemo(() => {
    const solo = [];
    const swarms = new Map();
    for (const s of shown) {
      if (s.group) {
        if (!swarms.has(s.group)) swarms.set(s.group, []);
        swarms.get(s.group).push(s);
      } else solo.push(s);
    }
    return { solo, swarms: [...swarms.values()].map((g) => g.sort((a, b) => (a.lane || 0) - (b.lane || 0))) };
  }, [shown]);

  const pidOf = (s) => s.projectId || wb.projectId;
  const isOpen = (s) => (pidOf(s) === 'quick' ? wb.chatScope === 'quick' : wb.chatScope !== 'quick') && wb.chatKey === s.key;
  const toEditor = (s) => wb.openEditor('chat', { key: s.key, title: s.title, quick: pidOf(s) === 'quick' || undefined });
  const rename = async (s) => {
    const t = await wb.prompt({ prompt: 'Rename chat', value: s.title });
    if (t) api.put(`/api/projects/${pidOf(s)}/sessions/${s.key}`, { title: t }).catch((e) => toast(e.message, 'error'));
  };
  const menu = (s) => [
    { label: 'Open in Side Bar', run: () => wb.openChat(pidOf(s), s.key) },
    { label: 'Open in Editor', run: () => toEditor(s) },
    '-',
    { label: 'Rename...', run: () => rename(s) },
    ...(s.status !== 'ended' ? [{ label: 'Stop AI Process', run: () => api.post(`/api/projects/${pidOf(s)}/sessions/${s.key}/close`).catch((e) => toast(e.message, 'error')) }] : []),
  ];
  const Row = ({ s }) => (
    <div className="list-row" aria-selected={isOpen(s)} onClick={() => wb.openChat(pidOf(s), s.key)} onDoubleClick={() => toEditor(s)} onContextMenu={(e) => openMenu(e, menu(s))} title={s.title}>
      <span className="t">
        <span className={`dot ${s.status === 'running' ? 'running' : s.status === 'permission' ? 'permission' : ''}`} style={s.status === 'idle' || s.status === 'ended' ? { background: 'transparent', border: '1px solid var(--wb-faint)' } : undefined} />
        <span>{s.title}</span>
      </span>
      <span className="s">
        {statusText(s)}
        {s.usage?.turns ? ` · ${s.usage.turns} turn${s.usage.turns === 1 ? '' : 's'}` : ''}
      </span>
    </div>
  );
  return (
    <>
      <div className="pane-title">
        AI Chats
        <span className="actions">
          {wb.projectId && <IconBtn icon="add" title="New Project Chat (Ctrl+Alt+N)" onClick={() => (wb.openChat(wb.projectId, null), wb.focusChat())} />}
          <IconBtn icon="comment" title="New Quick Chat, no project (Ctrl+Alt+Q)" onClick={() => wb.runCommand('claude.quickChat')} />
          {wb.projectId && <IconBtn icon="organization" title="Multi: Split a Task into Parallel Agents" onClick={() => wb.runCommand('claude.multi')} />}
        </span>
      </div>
      <div className="side-filter">
        <input className="input" placeholder="Filter chats" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      <div className="pane-body">
        {wb.projectId && (
          <>
            {groups.swarms.map((g) => (
              <Section key={g[0].group} id={`swarm:${g[0].group}`} title={`${g[0].title?.startsWith('Swarm') ? 'Swarm' : 'Multi'} · ${g.length} agents`}>
                {g.map((s) => (
                  <Row key={s.key} s={s} />
                ))}
              </Section>
            ))}
            <Section id="chats" title={wb.project ? wb.project.name : 'Project'} grow>
              {groups.solo.map((s) => (
                <Row key={s.key} s={s} />
              ))}
              {list.length === 0 && (
                <div className="view-empty">
                  <span>No project chats yet. The AI knows PROJECT.md and the project memory, and runs with the plugins and skills you chose for this project.</span>
                  <button className="btn primary" onClick={() => (wb.openChat(wb.projectId, null), wb.focusChat())}>
                    <I name="sparkle" /> Start a project chat
                  </button>
                </div>
              )}
            </Section>
          </>
        )}
        <Section id="quick-chats" title="Quick Chats" grow={!wb.projectId}>
          {quickShown.map((s) => (
            <Row key={s.key} s={{ ...s, projectId: 'quick' }} />
          ))}
          {quickList.length === 0 && (
            <div className="view-empty">
              <span>Quick chats belong to no project: just you and the AI.</span>
              <button className={`btn ${wb.projectId ? '' : 'primary'}`} onClick={() => wb.runCommand('claude.quickChat')}>
                <I name="comment" /> Start a quick chat
              </button>
            </div>
          )}
        </Section>
      </div>
      {menuEl}
    </>
  );
}
