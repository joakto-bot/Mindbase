// AI chat in the AI idiom. Lives in the secondary side bar (where="aux") or in an editor tab
// (where="editor"). The transcript shows plain assistant text, tool calls as status-dot lines with indented
// results, diffs for edits, todo lists, subagent trees and permission/plan/question cards.
import { composerDraft } from './drafts.mjs';
import { fileHeader, messageParts } from './attachments.mjs';
import { projectImageUrl } from '../lib/projectImage.js';
import { useLayoutEffect, useSyncExternalStore, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, useContextMenu, timeAgo } from '../workbench/parts.jsx';
import { Markdown, EFFORTS, PERMS, fmtTokens } from '../components/ui.jsx';
import { ModelPicker, useProviders } from '../components/Models.jsx';
import { modelLabel } from '../components/ProjectModels.jsx';
import { modelMenuSections } from '../lib/modelMenu.mjs';
import { useExtensionModes, ModeFields, defaultsFor } from './extModes.jsx';

function pilotDefaults(id) {
  let supervised = false;
  try { supervised = JSON.parse(localStorage.getItem('pilot:' + id))?.supervised === true; }
  catch { /* Invalid preferences must not block opening a chat. */ }
  return { supervised, checks: false, target: '' };
}

export const MODES = [
  { id: 'chat', label: 'Chat', icon: 'comment', text: 'A normal conversation: ask, edit code, run commands.' },
  { id: 'plan', label: 'Plan', icon: 'checklist', text: 'Plan without editing code. Ask to save tasks to the project.' },
  { id: 'autopilot', label: 'Autopilot', icon: 'sync', text: 'Plan, implement, test, review with a second model and repair up to three times.' },
  { id: 'loop', label: 'Loop', icon: 'sync', text: 'AI works on its own, iteration after iteration, until the done condition is met or the limit is reached.' },
  { id: 'research', label: 'Deep Research', icon: 'globe', text: 'Parallel web research by subagents; a sourced report is saved to research/.' },
];
// "swarm" stays for old chats; Multi (in the model menu) replaced it
const MODE_LABEL = { ...Object.fromEntries(MODES.map((m) => [m.id, m.label])), swarm: 'Swarm', multi: 'Multi' };
// loop works on PROJECT.md, so Quick Chat offers only these
const QUICK_MODES = new Set(['chat', 'plan', 'research']);

const baseName = (p) => String(p || '').split(/[\\/]/).pop();
const shortPath = (p, dir) => {
  let s = String(p || '').replace(/\\/g, '/');
  const d = String(dir || '').replace(/\\/g, '/');
  if (d && s.toLowerCase().startsWith(`${d.toLowerCase()}/`)) s = s.slice(d.length + 1);
  return s;
};

const shortLabel = (e, providers) => modelLabel(e, providers).split(' · ')[0];

// The model pill: "Auto" (or "Auto · Sonnet" after a pick), "Multi", or the model name.
function pillLabel(opts, session, providers) {
  if (opts.route === 'auto') return session?.autoPick ? `Auto · ${shortLabel(session.autoPick, providers)}` : 'Auto';
  if (opts.route === 'multi') return 'Multi';
  return opts.model ? shortLabel({ provider: opts.provider, model: opts.model }, providers) : 'default';
}

// The chat's model menu: Auto, Multi, then the project's models by provider. onPick(patch) gets
// { route } or { provider, model, route: null }.
function modelMenuItems({ project, providers, opts, onPick, onOther, onEdit }) {
  const route = opts.route || null;
  const cur = { provider: opts.provider || 'subscription', model: opts.model };
  return [
    { label: 'Auto', checked: route === 'auto', run: () => onPick({ route: 'auto' }) },
    { label: 'Multi', checked: route === 'multi', run: () => onPick({ route: 'multi' }) },
    ...modelMenuSections(project.config.models || [], providers).flatMap((sec) => [
      '-',
      { header: true, label: sec.provider.name },
      // a pick here leaves Auto/Multi
      ...sec.models.map((m) => ({ label: m.label, checked: !route && m.provider === cur.provider && m.model === cur.model, run: () => onPick({ provider: m.provider, model: m.model, route: null }) })),
    ]),
    '-',
    { label: 'Other Model…', run: onOther },
    ...(project.kind === 'quick' ? [] : [{ label: 'Edit Project Models…', run: onEdit }]),
  ];
}

function GridTile({ project, session, current, parent }) {
  const wb = useWB();
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const status = { permission: 'Needs input', running: 'Working', waiting: 'Paused', ended: 'Ended' }[session.status] || 'Ready';
  return <article ref={ref} className={'chat-tile' + (current ? ' current' : '')}>
    <button className="tile-title" title="Open this chat" onClick={() => wb.openChat(project.id, session.key)}>
      <I name={session.parent ? 'robot' : 'comment-discussion'} />
      <span><strong>{session.title || 'Chat'}</strong>
        <small>{current && 'Current · '}{project.id === 'quick' ? 'Quick Chat' : project.name}
          {session.parent && ' · Agent of ' + (parent?.title || 'Chat')}</small></span>
      <span className={'tile-status ' + session.status}>{status}</span>
      <I name="screen-full" />
    </button>
    {visible && <ChatPanel project={project} where="grid" gridKey={session.key} />}
  </article>;
}

export function ChatGrid() {
  const wb = useWB();
  const { state } = useStore();
  const [liveOnly, setLiveOnly] = useState(false);
  const tiles = [wb.project, wb.quickChat].filter(Boolean).flatMap(project => {
    const sessions = state.sessions[project.id] || [];
    const byKey = new Map(sessions.map(s => [s.key, s]));
    return sessions.map(session => ({
      project, session, parent: byKey.get(session.parent),
      current: wb.chatProject?.id === project.id && wb.chatKey === session.key,
      live: ['running', 'permission', 'waiting'].includes(session.status)
    }));
  });
  // Keep windows stationary while messages arrive and session timestamps change.
  const order = useRef(new Map());
  useLayoutEffect(() => {
    for (const { session } of tiles) if (!order.current.has(session.key)) order.current.set(session.key, order.current.size);
  }, [tiles]);
  tiles.sort((a, b) => order.current.size
    ? (order.current.get(a.session.key) ?? Infinity) - (order.current.get(b.session.key) ?? Infinity)
    : Number(b.current) - Number(a.current) || Number(b.live) - Number(a.live));
  const shown = tiles.filter(t => !liveOnly || t.live || t.current);
  return <section className="chat-grid">
    <header className="cc-head">
      <strong>Chats · {tiles.length}</strong>
      <button className="btn" aria-pressed={liveOnly} onClick={() => setLiveOnly(!liveOnly)}>{liveOnly ? 'Show all' : 'Current & active'}</button>
      <IconBtn icon="add" title="New Chat" onClick={() => wb.openChat(wb.chatProject?.id || 'quick', null)} />
      <IconBtn icon="close" title="Exit grid" onClick={() => wb.setChatGrid(false)} />
    </header>
    <div className="chat-windows">
      {shown.map(tile => <GridTile key={tile.session.key} {...tile} />)}
      {!shown.length && <div className="view-empty">{liveOnly ? 'No active chats.' : 'Use + to start a chat.'}</div>}
    </div>
  </section>;
}

export default function ChatPanel({ project, where = 'aux', tab, gridKey }) {
  const { state, dispatch, toast } = useStore();
  const wb = useWB();
  const inEditor = where === 'editor';
  const key = gridKey ?? (inEditor ? tab?.input?.key || null : wb.chatKey);
  const setKey = (k) => {
    if (gridKey) return wb.openChat(project.id, k);
    if (inEditor) {
      wb.updateTab(tab.id, { input: { ...tab.input, key: k } });
    } else wb.setChatKey(k);
  };
  const list = state.sessions[project.id] || [];
  const session = list.find((s) => s.key === key) || null;
  const [openMenu, menuEl] = useContextMenu();

  const [historyError, setHistoryError] = useState('');
  const [retry, setRetry] = useState(0);
  const hasHistory = !!state.transcripts[key];
  useEffect(() => {
    setHistoryError('');
    if (!key || hasHistory) return;
    let active = true;
    api.get(`/api/projects/${project.id}/sessions/${key}/transcript`)
      .then(items => { if (active) dispatch({ type: 'transcript', key, items }); })
      .catch(e => { if (active) setHistoryError(e.message); });
    return () => { active = false; };
  }, [key, project.id, hasHistory, retry, state.connectionVersion, dispatch]);
  useEffect(() => {
    if (inEditor && session && tab.title !== session.title) wb.updateTab(tab.id, { title: session.title });
  }, [inEditor, session?.title]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickChat = async () => {
    if (!list.length) return;
    const s = await wb.pick(
      [{ id: '__new', label: 'New Chat', icon: 'add' }, ...list.map((x) => ({ id: x.key, label: x.title, description: x.status === 'running' ? 'working' : x.status === 'permission' ? 'waiting for you' : timeAgo(x.updatedAt), icon: x.group ? 'organization' : 'comment-discussion' }))],
      { placeholder: 'Switch to a chat' },
    );
    if (s) setKey(s.id === '__new' ? null : s.id);
  };
  const rename = async () => {
    const t = await wb.prompt({ prompt: 'Rename chat', value: session.title });
    if (t) api.put(`/api/projects/${project.id}/sessions/${session.key}`, { title: t }).catch((e) => toast(e.message, 'error'));
  };
  const moreMenu = (e) =>
    openMenu(e, [
      { label: 'New Chat', kb: 'Ctrl+Alt+N', run: () => setKey(null) },
      { label: 'Show All Chats', run: () => wb.revealView('chats') },
      ...(inEditor ? [] : [{ label: 'Open in Editor', disabled: !session, run: openInEditor }]),
      '-',
      { label: 'Rename...', disabled: !session, run: rename },
      { label: 'Stop AI Process', disabled: !session || session.status === 'ended', run: () => api.post(`/api/projects/${project.id}/sessions/${session.key}/close`).catch((er) => toast(er.message, 'error')) },
      '-',
      { label: 'Session Details', disabled: !session, run: () => toast(sessionDetails(session), 'info', { sticky: true }) },
      { label: 'Models and Providers', run: () => wb.openEditor('settings', { section: 'models' }) },
    ]);

  const isQuick = project.kind === 'quick';
  const openInEditor = () => wb.openEditor('chat', { key: session.key, title: session.title, quick: isQuick || undefined });
  return (
    <div className={`cc ${inEditor ? 'in-editor' : ''}`}>
      {where === 'aux' && wb.project && (
        <div className="cc-scope" role="tablist" aria-label="Chat with">
          <button role="tab" aria-selected={!isQuick} onClick={() => wb.setChatScope('project')} title="Chats of the open project: PROJECT.md, memory and the project's plugins">
            <I name="folder" /> {wb.project.name}
          </button>
          <button role="tab" aria-selected={isQuick} onClick={() => wb.setChatScope('quick')} title="Chats that belong to no project">
            <I name="comment" /> Quick Chat
          </button>
        </div>
      )}
      {!gridKey && <div className="cc-head">
        <button className="title" onClick={pickChat} title={list.length ? 'Switch chat' : undefined}>
          <I name="sparkle" className="spark" />
          <span>{session ? session.title : 'New chat'}</span>
          {list.length > 0 && <I name="chevron-down" style={{ color: 'var(--wb-muted)' }} />}
        </button>
        {session?.status === 'running' && <span className="dot running" title="AI is working" />}
        <IconBtn icon="add" title="New Chat (Ctrl+Alt+N)" onClick={() => setKey(null)} />
        <IconBtn icon="history" title="All Chats" onClick={() => wb.revealView('chats')} />
        <IconBtn icon="layout" title="Show All Chats in Grid" onClick={() => wb.setChatGrid(true)} />
        {!inEditor && <IconBtn icon="link-external" title="Open in Editor" disabled={!session} onClick={openInEditor} />}
        <IconBtn icon="ellipsis" title="More Actions" onClick={moreMenu} />
      </div>}
      {historyError && <div role="alert">Could not load chat history. {historyError} <button onClick={() => setRetry(n => n + 1)}>Retry</button></div>}
      <Transcript project={project} session={session} onSession={setKey} items={key ? state.transcripts[key] : []} draft={key ? state.drafts[key] : null} transient={key ? state.transient[key] : null} />
      <Composer key={JSON.stringify([project.id, key, tab?.id])} chatKey={key} panel={tab?.id || 'aux'} project={project} session={session} onSession={setKey} slash={session?.slashCommands?.length ? session.slashCommands : list.find((s) => s.slashCommands?.length)?.slashCommands || []} where={where} />
      {menuEl}
    </div>
  );
}

function sessionDetails(s) {
  const plugins = (s.plugins || []).filter((p) => !p.endsWith('@builtin')).map((p) => p.split('@')[0]);
  return [
    `Status: ${s.status}`,
    `Model: ${s.model || s.options?.model || 'default'}`,
    `Context: ${s.context == null ? '—' : fmtTokens(s.context) + ' tokens'} · ${s.usage?.turns || 0} turns · $${(s.usage?.costUsd || 0).toFixed(2)} at API prices`,
    plugins.length ? `Plugins: ${plugins.join(', ')}` : null,
    s.mcp?.length ? `MCP: ${s.mcp.map((m) => `${m.name.replace(/^plugin:[^:]+:/, '')} (${m.status})`).join(', ')}` : null,
    s.skills?.length ? `Skills: ${s.skills.length}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------- transcript ----------

function toolTitle(name, input = {}) {
  if (name === 'Agent' || name === 'Task') return input.subagent_type ? `Agent (${input.subagent_type})` : 'Agent';
  const m = /^mcp__(.+?)__(.+)$/.exec(name);
  if (m) return `${m[2]}`;
  return { Bash: 'Bash', PowerShell: 'PowerShell', Read: 'Read', Write: 'Write', Edit: 'Update', MultiEdit: 'Update', Grep: 'Search', Glob: 'Search', WebSearch: 'Web Search', WebFetch: 'Fetch', TodoWrite: 'Update Todos', NotebookEdit: 'Notebook' }[name] || name;
}
function toolArgs(name, input = {}, dir) {
  if (/^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(name)) return shortPath(input.file_path || input.notebook_path, dir);
  if (/^(Bash|PowerShell)$/.test(name)) return input.command || input.description;
  if (name === 'Grep') return `"${input.pattern || ''}"${input.path ? ` in ${shortPath(input.path, dir)}` : ''}`;
  if (name === 'Glob') return `${input.pattern || ''}${input.path ? ` in ${shortPath(input.path, dir)}` : ''}`;
  if (name === 'WebSearch') return input.query;
  if (name === 'WebFetch') return input.url;
  if (name === 'Agent' || name === 'Task') return input.description;
  if (name === 'Skill') return input.skill || input.name;
  const m = /^mcp__(.+?)__/.exec(name);
  const s = JSON.stringify(input);
  const args = s === '{}' ? '' : s.length > 140 ? `${s.slice(0, 140)}…` : s;
  return m ? `${m[1].replace(/^plugin_[^_]+_/, '')} ${args}` : args;
}

function DiffView({ name, input, dir }) {
  const edits = name === 'MultiEdit' ? input.edits || [] : name === 'Edit' ? [{ old_string: input.old_string, new_string: input.new_string }] : [{ old_string: '', new_string: input.content || '' }];
  // a trailing newline ends the last line; it is not an extra empty line
  const split = (s) => {
    if (!s) return [];
    const a = String(s).replace(/\r\n/g, '\n').split('\n');
    if (a.length > 1 && a[a.length - 1] === '') a.pop();
    return a;
  };
  const lines = [];
  let adds = 0;
  let dels = 0;
  edits.forEach((e, i) => {
    if (i) lines.push({ t: 'file', s: '···' });
    const o = split(e.old_string);
    const n = split(e.new_string);
    dels += o.length;
    adds += n.length;
    for (const l of o.slice(0, 200)) lines.push({ t: 'del', s: l });
    if (o.length > 200) lines.push({ t: 'file', s: `… ${o.length - 200} more removed lines` });
    for (const l of n.slice(0, 400)) lines.push({ t: 'add', s: l });
    if (n.length > 400) lines.push({ t: 'file', s: `… ${n.length - 400} more added lines` });
  });
  return (
    <div className="diff">
      <div className="file">
        {shortPath(input.file_path, dir)} · <span style={{ color: 'var(--s-good)' }}>+{adds}</span> <span style={{ color: 'var(--s-bad)' }}>-{dels}</span>
      </div>
      {lines.map((l, i) =>
        l.t === 'file' ? (
          <div key={i} className="ln" data-sign=" " style={{ color: 'var(--wb-faint)' }}>
            {l.s}
          </div>
        ) : (
          <div key={i} className={`ln ${l.t}`} data-sign={l.t === 'add' ? '+' : '-'}>
            {l.s || ' '}
          </div>
        ),
      )}
    </div>
  );
}

function Todos({ todos }) {
  return (
    <div className="todos">
      {todos.map((t, i) => (
        <div key={i} className={`td ${t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'doing' : ''}`}>
          <I name={t.status === 'completed' ? 'pass-filled' : t.status === 'in_progress' ? 'circle-large-filled' : 'circle-large'} style={{ fontSize: 12, color: t.status === 'completed' ? 'var(--s-good)' : t.status === 'in_progress' ? 'var(--claude)' : undefined }} />
          <span>{t.status === 'in_progress' && t.activeForm ? t.activeForm : t.content || t.subject}</span>
        </div>
      ))}
    </div>
  );
}

function ToolOut({ result, expand }) {
  const [open, setOpen] = useState(expand);
  const text = String(result.text || '').replace(/\s+$/, '') || '(no output)';
  const lines = text.split('\n');
  const long = lines.length > 4 || text.length > 500;
  const shown = open || !long ? text : `${lines.slice(0, 3).join('\n').slice(0, 400)}`;
  return (
    <div className="tl-out">
      <div>
        <pre className={result.is_error ? 'err' : ''}>{shown}</pre>
        {long && (
          <button className="more" onClick={() => setOpen(!open)}>
            {open ? 'Show less' : `… +${lines.length - 3} lines (show all)`}
          </button>
        )}
      </div>
    </div>
  );
}

function ToolLine({ block, result, children, dir, expand }) {
  const [open, setOpen] = useState(false);
  const isAgent = block.name === 'Agent' || block.name === 'Task';
  const input = block.input || {};
  const isEdit = /^(Edit|MultiEdit|Write)$/.test(block.name) && (input.new_string != null || input.content != null || input.edits);
  const dot = !result ? 'run' : result.is_error ? 'err' : isAgent ? 'agent' : '';
  if (block.name === 'TodoWrite' && Array.isArray(input.todos)) {
    return (
      <div className="tl">
        <div className="tl-head" style={{ cursor: 'default' }}>
          <span className="tl-dot" />
          <span className="tl-name">Update Todos</span>
        </div>
        <div className="tl-out">
          <Todos todos={input.todos} />
        </div>
      </div>
    );
  }
  return (
    <div className="tl">
      <button className="tl-head" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? 'Hide details' : 'Show details'}>
        <span className={`tl-dot ${dot}`} />
        <span className="tl-name">{toolTitle(block.name, input)}</span>
        <span className="tl-args">{toolArgs(block.name, input, dir)}</span>
      </button>
      {open && !isEdit && (
        <div className="tl-out">
          <pre>{isAgent && input.prompt ? input.prompt.slice(0, 4000) : JSON.stringify(input, null, 2).slice(0, 4000)}</pre>
        </div>
      )}
      {isEdit && (!result || !result.is_error) && (
        <div className="tl-out">
          <DiffView name={block.name} input={input} dir={dir} />
        </div>
      )}
      {children && <div className="tl-sub">{children}</div>}
      {result && !(isEdit && !result.is_error) && (isAgent ? open || expand : true) && <ToolOut result={result} expand={expand} />}
      {result && isAgent && !open && !expand && (
        <div className="tl-out">
          <span>Done{result.is_error ? ' with an error' : ''}. Click the line to see the report.</span>
        </div>
      )}
    </div>
  );
}

function ChatImage({ src, name }) {
  const dialog = useRef(null);
  const image = useRef(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState('Copy image');
  async function copy() {
    try {
      const img = image.current;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      const png = await new Promise(resolve => canvas.toBlob(resolve));
      if (!png) throw new Error('PNG conversion failed');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      setStatus('Copied');
    } catch {
      setStatus('Copy failed · Retry');
    }
  }
  if (failed) return <span title={name}>{baseName(name)} (unavailable)</span>;
  return (
    <div>
      <button className="chat-thumb" aria-label={`Enlarge ${name}`} onClick={() => {
        setStatus('Copy image');
        dialog.current.showModal();
      }}>
        <img ref={image} loading="lazy" src={src} alt={baseName(name)} onError={() => setFailed(true)} />
      </button>
      <dialog className="chat-preview" ref={dialog} aria-label={name}
        onClick={e => { if (e.target === e.currentTarget) dialog.current.close(); }}>
        <img src={src} loading="lazy" alt={baseName(name)} />
        <button className="btn" onClick={copy} aria-live="polite">{status}</button>
        <button className="btn ghost" onClick={() => dialog.current.close()}>Close</button>
      </dialog>
    </div>
  );
}

function UserContent({ value, project }) {
  const { text, files } = messageParts(value);
  return <>
    {!!files.length && <div className="chat-files">{files.map((file, i) => {
      const src = projectImageUrl(file.replaceAll('%', '%25').replaceAll('#', '%23').replaceAll('?', '%3F'), project);
      return /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(file) && src.startsWith('/raw/' + encodeURIComponent(project.id) + '/')
        ? <ChatImage key={src + i} src={src} name={file} />
        : <span key={i} title={file}><I name="file" /> {baseName(file)}</span>;
    })}</div>}
    {text}
  </>;
}

function renderItems(items, parent, ctx) {
  const out = [];
  for (const it of items) {
    if ((it.parent || null) !== parent) continue;
    if (it.kind === 'user') {
      const tag = it.mode && it.mode !== 'chat' ? (it.auto ? 'Loop · next iteration' : MODE_LABEL[it.mode] || (String(it.mode).startsWith('ext:') ? String(it.mode).split(':')[2] : it.mode)) : null;
      out.push(
        <div key={it.id} className="u-msg">
          {tag && (
            <div className="tag">
              <I name="sparkle" /> {tag}
            </div>
          )}
          {it.queued && ctx.queue?.includes(it.id) && (
            <div className="q-bar">
              <span className="q-tag">
                <I name="clock" /> Queued
              </span>
              <button className="q-now" title="Stop the current turn and send this message now" onClick={() => ctx.sendNow?.(it.id)}>
                <I name="send" /> Send now
              </button>
            </div>
          )}
          {it.auto ? it.text.split('\n')[0] : <UserContent value={it.shown || it.text} project={ctx.project} />}
        </div>,
      );
    } else if (it.kind === 'assistant') {
      (it.blocks || []).forEach((b, i) => {
        const k = `${it.id}:${i}`;
        if (b.type === 'text' && b.text.trim()) out.push(<Markdown key={k} text={b.text} project={ctx.project} className="a-text" />);
        else if (b.type === 'thinking' && b.text && ctx.showThinking) {
          out.push(
            <details key={k} className="think">
              <summary>
                <I name="lightbulb" /> Thinking
              </summary>
              <div>{b.text}</div>
            </details>,
          );
        } else if (b.type === 'tool_use') {
          const kids = ctx.childrenOf.has(b.id) ? renderItems(ctx.childrenOf.get(b.id), b.id, ctx) : null;
          out.push(
            <ToolLine key={k} block={b} result={ctx.results.get(b.id)} dir={ctx.dir} expand={ctx.expand}>
              {kids?.length ? kids : null}
            </ToolLine>,
          );
        }
      });
    } else if (it.kind === 'result' && !parent) {
      const label = it.isError ? (it.subtype === 'error_during_execution' ? 'Interrupted' : it.subtype === 'error_max_turns' ? 'Step limit reached' : 'Turn failed') : 'Done';
      out.push(
        <div key={it.id} className="cc-turn" style={it.isError ? { color: 'var(--s-warn)' } : undefined}>
          {label}
          {it.durationMs ? ` in ${Math.round(it.durationMs / 1000)}s` : ''}
          {it.numTurns ? ` · ${it.numTurns} steps` : ''}
          {it.costUsd ? ` · $${it.costUsd.toFixed(2)}` : ''}
        </div>,
      );
    } else if (it.kind === 'checkpoint') {
      out.push(<CheckpointLine key={it.id} item={it} />);
    } else if (it.kind === 'note' && it.route) {
      out.push(
        <button key={it.id} className="cc-route" title="Auto chose this model. Click to choose another one for the next messages." onClick={(e) => ctx.routeMenu?.(e)}>
          <I name="sparkle" />
          <span>
            Auto → <b>{shortLabel(it.route, ctx.providers)}</b>
            {it.route.why ? ` · ${it.route.why}` : ''}
          </span>
        </button>,
      );
    } else if (it.kind === 'multi-plan') {
      out.push(<MultiPlanCard key={it.id} item={it} ctx={ctx} />);
    } else if (it.kind === 'note' && it.pick) {
      out.push(
        <div key={it.id} className="cc-pick">
          <div className="cc-pick-head">
            <I name="sparkle" /> Auto-picked for this task
          </div>
          <div className="cc-pick-chips">
            {it.pick.skills.map((x) => (
              <span key={x} className="pick-chip skill" title="Library skill">
                <I name="book" /> {x}
              </span>
            ))}
            {it.pick.plugins.map((x) => (
              <span key={x} className="pick-chip plugin" title="AI plugin">
                <I name="plug" /> {x.split('@')[0]}
              </span>
            ))}
            {!it.pick.skills.length && !it.pick.plugins.length && <span className="pick-none">nothing extra: the base tools are enough</span>}
          </div>
          {it.pick.why && <div className="cc-pick-why">{it.pick.why}</div>}
        </div>,
      );
    } else if (it.kind === 'note') {
      const icon = { error: 'error', warn: 'warning', good: 'pass', info: 'info' }[it.tone] || 'info';
      out.push(
        <div key={it.id} className={`cc-note ${it.tone || ''}`}>
          <I name={icon} />
          <span>{it.text}</span>
        </div>,
      );
    }
  }
  return out;
}

// A Multi plan: the parts the orchestrator proposed, each with its model. Run starts one chat per part.
function MultiPlanCard({ item, ctx }) {
  const { toast } = useStore();
  const [parts, setParts] = useState(item.parts || []);
  const [busy, setBusy] = useState(false);
  useEffect(() => setParts(item.parts || []), [item]);
  const { project, session } = ctx;
  const models = project.config.models || [];
  const pending = item.status === 'pending';
  const keyOf = (m) => `${m.provider || 'subscription'}\u0000${m.model}`;
  const set = (i, patch) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const act = async (what) => {
    setBusy(true);
    try {
      const r = await api.post(`/api/projects/${project.id}/sessions/${session.key}/multi/${what}`, { itemId: item.id, parts });
      if (what === 'run' && r?.length) toast(`Started ${r.length} lanes. They are grouped in the chats list.`, 'info');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const lane = (k) => ctx.lanes.find((x) => x.key === k);
  return (
    <div className={`cc-multi ${item.status}`}>
      <div className="cc-multi-head">
        <I name="organization" /> Multi · {parts.length} {parts.length === 1 ? 'part' : 'parts'}
        <span className="cc-multi-status">{pending ? 'waiting for Run' : { started: 'started', summarizing: 'summarizing…', done: 'done' }[item.status] || 'cancelled'}</span>
      </div>
      <ol className="cc-multi-parts">
        {parts.map((p, i) => (
          <li key={i}>
            {pending ? (
              <>
                <textarea className="textarea" rows={2} value={p.task} aria-label={`Part ${i + 1} task`} onChange={(e) => set(i, { task: e.target.value })} />
                <select
                  className="input"
                  aria-label={`Part ${i + 1} model`}
                  value={keyOf(p)}
                  onChange={(e) => {
                    const m = models.find((x) => keyOf(x) === e.target.value);
                    if (m) set(i, { provider: m.provider || 'subscription', model: m.model });
                  }}
                >
                  {models.map((m) => (
                    <option key={keyOf(m)} value={keyOf(m)}>
                      {modelLabel(m, ctx.providers)}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <div className="cc-multi-row">
                <span className="cc-multi-task">{p.task}</span>
                <span className="cc-multi-model">{shortLabel(p, ctx.providers)}</span>
                {item.lanes?.[i] && (
                  <button className="btn small ghost" onClick={() => ctx.openChat?.(item.lanes[i])} title={lane(item.lanes[i])?.title || 'Open this lane'}>
                    <I name="link-external" /> Open{lane(item.lanes[i])?.status === 'running' ? ' · working' : ''}
                  </button>
                )}
              </div>
            )}
            {p.why && <small className="muted">{p.why}</small>}
          </li>
        ))}
      </ol>
      {pending && (
        <div className="cc-multi-actions">
          <button className="btn small" disabled={busy || !parts.some((p) => p.task.trim())} onClick={() => act('run')}>
            <I name="play" /> Run
          </button>
          <button className="btn small ghost" disabled={busy} onClick={() => act('cancel')}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

// A checkpoint: the project files as they were before this turn. Restoring shows what will change first.
function CheckpointLine({ item }) {
  const { toast } = useStore();
  const wb = useWB();
  const pid = wb.project?.id;
  const [busy, setBusy] = useState(false);
  const restore = async (commit, undoable = true) => {
    if (!pid) return;
    setBusy(true);
    try {
      const diff = await api.post(`/api/projects/${pid}/checkpoints/diff`, { commit });
      if (!diff.length) return toast('The files already match this checkpoint.', 'info');
      const list = diff.slice(0, 14).map((d) => `${{ M: 'changed', A: 'added since (will be deleted)', D: 'deleted since (will come back)' }[d.status] || d.status}: ${d.path}`).join('\n');
      if (!window.confirm(`Restore the project files to this checkpoint?\n\n${list}${diff.length > 14 ? `\n…and ${diff.length - 14} more` : ''}\n\nThe current state is saved first, so you can undo this.`)) return;
      const r = await api.post(`/api/projects/${pid}/checkpoints/restore`, { commit });
      toast(`Restored ${diff.length} file${diff.length > 1 ? 's' : ''} to the checkpoint.`, 'good', undoable && r.undo ? { actions: [{ label: 'Undo', run: () => restore(r.undo, false) }], sticky: true } : {});
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="cc-checkpoint">
      <span className="line" />
      <button className="cp-btn" disabled={busy} onClick={() => restore(item.commit)} title={`Checkpoint ${item.commit.slice(0, 8)}: the project files before this turn`}>
        <I name="history" /> {busy ? 'Restoring…' : 'Restore files to here'}
      </button>
      <span className="line" />
    </div>
  );
}

function Transcript({ project, session, onSession, items = [], draft, transient }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const { data: providers } = useProviders();
  const [openMenu, menuEl] = useContextMenu();
  const ref = useRef(null);
  const stick = useRef(true);
  const ctx = useMemo(() => {
    const results = new Map();
    const childrenOf = new Map();
    for (const it of items || []) {
      if (it.kind === 'tool_result') for (const r of it.results || []) results.set(r.tool_use_id, r);
      if (it.parent) {
        if (!childrenOf.has(it.parent)) childrenOf.set(it.parent, []);
        childrenOf.get(it.parent).push(it);
      }
    }
    const sendNow = (itemId) => api.post(`/api/projects/${project.id}/sessions/${session.key}/send-queued`, { itemId }).catch((e) => toast(e.message, 'error'));
    // the Auto line opens the model menu; a pick there applies from the next message on
    const routeMenu = (e) =>
      session &&
      openMenu(
        e,
        modelMenuItems({
          project,
          providers: providers?.providers,
          opts: session.options || {},
          // a model picked here answers the next message only; Auto picks again after that
          onPick: (patch) => {
            const once = patch.model && session.options?.route === 'auto';
            const options = once ? { ...session.options, autoOnce: { provider: patch.provider, model: patch.model } } : { ...session.options, ...patch };
            api
              .put(`/api/projects/${project.id}/sessions/${session.key}`, { options })
              .then(() => once && toast(`${shortLabel(patch, providers?.providers)} answers your next message; then Auto picks again.`, 'info'))
              .catch((er) => toast(er.message, 'error'));
          },
          onOther: () => wb.openEditor('settings', { section: 'models' }),
          onEdit: () => wb.openEditor('settings', { section: 'project' }),
        }),
      );
    return {
      results,
      childrenOf,
      dir: project.dir,
      showThinking: state.settings['chat.showThinking'] !== false,
      expand: !!state.settings['chat.expandToolOutput'],
      queue: session?.queue || [],
      sendNow: session?.status === 'waiting' ? null : sendNow,
      routeMenu,
      providers: providers?.providers,
      project,
      session,
      openChat: onSession,
      lanes: state.sessions[project.id] || [],
    };
  }, [items, project, state.settings, state.sessions, session, providers]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });
  useEffect(() => {
    stick.current = true;
  }, [session?.key]);
  const onScroll = () => {
    const el = ref.current;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  if (!session && project.kind === 'quick') {
    const tips = [
      ['Explain a concept to me in simple terms', 'chat'],
      ['Help me write a short, friendly email', 'chat'],
      ['Brainstorm ten ideas for a weekend project', 'chat'],
      ['Research a topic and give me sources', 'research'],
    ];
    return (
      <div className="cc-scroll">
        <div className="cc-empty">
          <div className="hello">
            <I name="sparkle" className="spark" />
            <span>
              <b>Quick Chat</b>: ask the AI anything
            </span>
          </div>
          <span>
            These chats belong to no project: no PROJECT.md and no project memory, only the plugins and skills chosen for Quick Chat. Files the AI makes here go to the Quick Chat folder.
          </span>
          <div className="tips">
            {tips.map(([t, mode]) => (
              <button key={t} onClick={() => wb.focusChat({ text: t, mode })}>
                {t}
              </button>
            ))}
          </div>
          <button className="link-btn" onClick={() => wb.openEditor('settings', { section: 'ai' })}>
            <I name="extensions" /> Plugins and skills for Quick Chat…
          </button>
        </div>
      </div>
    );
  }
  if (!session) {
    const tips = [
      ['Summarize this project and propose next steps', 'chat'],
      ['Plan the next task from PROJECT.md', 'plan'],
      ['Find and fix the bugs in this codebase', 'chat'],
      ['Research the best approach for the main goal', 'research'],
    ];
    return (
      <div className="cc-scroll">
        <div className="cc-empty">
          <div className="hello">
            <I name="sparkle" className="spark" />
            <span>
              What should we do in <b>{project.name}</b>?
            </span>
          </div>
          <span>The AI knows PROJECT.md and the project memory, and runs with the plugins and skills you chose for this project. Pick a mode under the message box: Plan, Loop or Deep Research. In the model menu, Auto picks a model for each message and Multi splits a task into parallel agents.</span>
          <div className="tips">
            {tips.map(([t, mode]) => (
              <button key={t} onClick={() => wb.focusChat({ text: t, mode })}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }
  const running = session.status === 'running';
  return (
    <div className="cc-scroll" ref={ref} onScroll={onScroll}>
      <div className="cc-log">
        {renderItems(items || [], null, ctx)}
        {draft?.thinking && !draft.text && ctx.showThinking && (
          <details className="think" open>
            <summary>
              <I name="lightbulb" /> Thinking…
            </summary>
            <div>{draft.thinking.slice(-1500)}</div>
          </details>
        )}
        {draft?.text && <Markdown text={draft.text} project={project} className="a-text" />}
        {transient && (
          <div className="cc-note warn">
            <I name="warning" />
            <span>{transient}</span>
          </div>
        )}
        {running && !draft?.text && (
          <div className="cc-working">
            <I name="loading" /> {session.loop?.active ? `Looping · iteration ${session.loop.iter} of ${session.loop.max}` : 'Working…'}
          </div>
        )}
        {session.pending?.map((p) => (
          <Permission key={p.id} project={project} session={session} req={p} />
        ))}
        {session.status === 'waiting' && session.waiting && <WaitingCard project={project} session={session} />}
      </div>
      {menuEl}
    </div>
  );
}

// Every account is out of its usage limit: the chat resumes by itself at `until`.
function WaitingCard({ project, session }) {
  const { toast } = useStore();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const w = session.waiting;
  const left = Math.max(0, w.until - now);
  const h = Math.floor(left / 3600e3);
  const m = Math.floor((left % 3600e3) / 60e3);
  const sec = Math.floor((left % 60e3) / 1000);
  const act = (action) => api.post(`/api/projects/${project.id}/sessions/${session.key}/wait`, { action }).catch((e) => toast(e.message, 'error'));
  return (
    <div className="ask wait" role="status">
      <h4>
        <I name="watch" /> Waiting for the limit, resuming at {new Date(w.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </h4>
      <div className="muted small-text">
        {w.reason} Resumes in {h ? `${h} h ` : ''}
        {m} min {h ? '' : `${sec} s`}. You can close Mindbase; the wait continues when it starts again.
      </div>
      <div className="row">
        <button className="btn primary" onClick={() => act('resume')}>
          Resume now
        </button>
        <button className="btn" onClick={() => act('cancel')}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Permission({ project, session, req }) {
  const { toast } = useStore();
  const [msg, setMsg] = useState('');
  const [answers, setAnswers] = useState({});
  const [sent, setSent] = useState(false);
  const answer = async (decision) => {
    setSent(true);
    try {
      await api.post(`/api/projects/${project.id}/sessions/${session.key}/permission`, { reqId: req.id, ...decision });
    } catch (e) {
      setSent(false);
      toast(e.message, 'error');
    }
  };
  if (req.tool === 'ExitPlanMode') {
    return (
      <div className="ask plan">
        <h4>
          <I name="checklist" /> Ready to code? Here is the plan:
        </h4>
        <Markdown text={req.input?.plan || ''} />
        {session.planKickoff && <p className="muted small-text">After you approve, the plan is saved to PROJECT.md and a fresh chat executes it, without this planning talk as context.</p>}
        <textarea className="textarea" placeholder="What should change in the plan? (optional)" value={msg} onChange={(e) => setMsg(e.target.value)} />
        <div className="row">
          <button className="btn primary" disabled={sent} onClick={() => answer({ allow: true })}>
            Yes, start working
          </button>
          <button className="btn" disabled={sent} onClick={() => answer({ allow: false, message: msg || 'Revise the plan.' })}>
            No, keep planning
          </button>
        </div>
      </div>
    );
  }
  if (req.tool === 'AskUserQuestion' && Array.isArray(req.input?.questions)) {
    const qs = req.input.questions;
    const done = qs.every((q) => answers[q.question]);
    return (
      <div className="ask question">
        <h4>
          <I name="question" /> The AI has {qs.length === 1 ? 'a question' : `${qs.length} questions`}
        </h4>
        {qs.map((q) => (
          <div key={q.question} style={{ display: 'grid', gap: 6 }}>
            <b>{q.question}</b>
            <div className="opts">
              {q.options?.map((o, i) => {
                const multi = q.multiSelect;
                const cur = String(answers[q.question] || '');
                const picked = multi ? cur.split(', ').includes(o.label) : cur === o.label;
                return (
                  <button
                    key={o.label}
                    className="opt"
                    aria-pressed={picked}
                    onClick={() =>
                      setAnswers((a) => {
                        if (!multi) return { ...a, [q.question]: o.label };
                        const set = new Set(cur ? cur.split(', ') : []);
                        set.has(o.label) ? set.delete(o.label) : set.add(o.label);
                        return { ...a, [q.question]: [...set].join(', ') };
                      })
                    }
                  >
                    <span className="k">{i + 1}.</span>
                    <span>
                      {o.label}
                      {o.description && <small>{o.description}</small>}
                    </span>
                  </button>
                );
              })}
            </div>
            <input
              className="input"
              placeholder="Or type your own answer"
              value={answers[q.question] && !q.options?.some((o) => o.label === answers[q.question]) && !q.multiSelect ? answers[q.question] : ''}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.question]: e.target.value }))}
            />
          </div>
        ))}
        <div className="row">
          <button className="btn primary" disabled={!done || sent} onClick={() => answer({ allow: true, updatedInput: { ...req.input, answers } })}>
            Submit answers
          </button>
          <button className="btn ghost" disabled={sent} onClick={() => answer({ allow: false, message: 'The user skipped the questions. Choose sensible defaults and continue.' })}>
            Skip
          </button>
        </div>
      </div>
    );
  }
  const title = toolTitle(req.display || req.tool, req.input);
  const yolo = async () => {
    setSent(true);
    try {
      await api.put(`/api/projects/${project.id}/sessions/${session.key}`, { options: { ...session.options, permissionMode: 'bypassPermissions' } });
      toast('YOLO is on for this chat: the AI no longer asks before using tools.', 'info');
    } catch (e) {
      setSent(false);
      toast(e.message, 'error');
    }
  };
  return (
    <div className="ask">
      <h4>
        <I name="shield" /> Allow the AI to use {title}
        {req.description ? `: ${req.description}` : '?'}
      </h4>
      <pre>{req.input?.command || JSON.stringify(req.input, null, 2).slice(0, 3000)}</pre>
      <div className="row">
        <button className="btn primary" disabled={sent} onClick={() => answer({ allow: true })}>
          Yes
        </button>
        {req.suggestions?.length > 0 && (
          <button className="btn" disabled={sent} onClick={() => answer({ allow: true, always: true })}>
            Yes, and don't ask again this session
          </button>
        )}
        <input className="input grow" style={{ width: 'auto', minWidth: 120 }} placeholder="Tell the AI what to do instead" value={msg} onChange={(e) => setMsg(e.target.value)} />
        <button className="btn danger" disabled={sent} onClick={() => answer({ allow: false, message: msg || undefined })}>
          No
        </button>
      </div>
      <button className="btn ghost small" style={{ justifySelf: 'start' }} disabled={sent} title="Switch this chat to YOLO: every tool call is approved without asking" onClick={yolo}>
        <I name="warning" /> Allow everything in this chat (YOLO)
      </button>
    </div>
  );
}

// ---------- composer ----------

const consumedSeeds = new WeakSet();
const fileRequests = new Map();
function projectFiles(projectId) {
  if (fileRequests.has(projectId)) return fileRequests.get(projectId);
  const request = api.get(`/api/projects/${projectId}/filelist`)
    .then(result => {
      setTimeout(() => fileRequests.delete(projectId), 30000);
      return result.files || result;
    })
    .catch(error => {
      fileRequests.delete(projectId);
      throw error;
    });
  fileRequests.set(projectId, request);
  return request;
}

function Composer({ chatKey, panel, project, session, slash, onSession, where }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const [mode, setMode] = useState('chat');
  const draft = composerDraft(project.id, chatKey, panel);
  const { text, attach, selection, busy, uploading } = useSyncExternalStore(draft.subscribe, draft.read);
  const setText = draft.text;
  const setAttach = draft.files;
  const [nativeFile, setNativeFile] = useState(null);
  useEffect(() => {
    if (!window.mbDesktop) return;
    const update = e => {
      if (e.source === parent && e.data?.mindbaseAction === 'context') setNativeFile(e.data.path);
    };
    window.addEventListener('message', update);
    return () => window.removeEventListener('message', update);
  }, []);
  const activeFile = project.id === wb.project?.id && wb.projectId === project.id
    ? nativeFile ?? wb.tabs.find(t => t.id === wb.active && t.type === 'file')?.input.path : null;
  const [excluded, setExcluded] = useState(null);
  useEffect(() => setExcluded(null), [activeFile]);
  const files = activeFile && !selection && activeFile !== excluded && !attach.includes(activeFile)
    ? [activeFile, ...attach] : attach;
  const removeFile = (file) => {
    if (file === activeFile) setExcluded(file);
    setAttach(a => a.filter(f => f !== file));
  };
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [pilot, setPilot] = useState(() => pilotDefaults(project.id));
  const [diagnostics, setDiagnostics] = useState(null);
  const inspectProject = async () => {
    try { setDiagnostics(await api.get(`/api/projects/${project.id}/diagnostics`)); }
    catch (e) { toast(e.message, 'error'); }
  };
  useEffect(() => { setDiagnostics(null); setPilot(pilotDefaults(project.id)); }, [project.id]);
  const [loop, setLoop] = useState({ goal: '', doneWhen: '', max: 10 });
  const [research, setResearch] = useState({ depth: 'standard' });
  const extModes = useExtensionModes(project);
  const extMode = extModes.find((m) => m.id === mode);
  const [extValues, setExtValues] = useState({});
  const extVals = extMode ? { ...defaultsFor(extMode), ...(extValues[mode] || {}) } : {};
  const [opts, setOpts] = useState(() => ({ autoPick: !!state.settings['ai.autoPick'], ...project.config.defaults, ...(session?.options || {}) }));
  const [popup, setPopup] = useState(null); // { kind: 'slash'|'file', items, sel, start }
  const [showModel, setShowModel] = useState(false);
  const { data: providers } = useProviders();
  const ta = useRef(null);
  const [openMenu, menuEl] = useContextMenu();

  useEffect(() => {
    setOpts({ autoPick: !!state.settings['ai.autoPick'], ...project.config.defaults, ...(session?.options || {}) });
  }, [session?.key, project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // the server can change the account too (switching to the fallback order when a limit runs out)
  useEffect(() => {
    const o = session?.options;
    if (o?.provider && (o.provider !== opts.provider || o.model !== opts.model)) setOpts((x) => ({ ...x, provider: o.provider, model: o.model }));
  }, [session?.options?.provider, session?.options?.model]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (session && (session.options?.route || null) !== (opts.route || null)) setOpts((x) => ({ ...x, route: session.options?.route || null }));
  }, [session?.options?.route]); // eslint-disable-line react-hooks/exhaustive-deps
  // the server can change the mode too (leaving plan mode, YOLO from a permission card)
  useEffect(() => {
    const m = session?.options?.permissionMode;
    if (m && m !== opts.permissionMode) setOpts((o) => ({ ...o, permissionMode: m }));
  }, [session?.options?.permissionMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // seeds from commands and other views: { text, mode, attach }
  useEffect(() => {
    const s = wb.composerSeed;
    if (!s || where !== 'aux' || consumedSeeds.has(s)) return;
    consumedSeeds.add(s);
    if (s.mode) setMode(s.mode);
    if (s.route) saveOpts({ ...opts, route: s.route });
    if (s.text) setText(text ? text + '\n' + s.text : s.text);
    if (s.selection) draft.select(s.selection);
    if (s.attach) setAttach((a) => (a.includes(s.attach) ? a : [...a, s.attach]));
    setTimeout(() => ta.current?.focus(), 30);
  }, [wb.composerSeed]); // eslint-disable-line react-hooks/exhaustive-deps

  // auto-grow
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }, [text]);

  const running = session && (session.status === 'running' || session.status === 'permission');

  const saveOpts = (next) => {
    setOpts(next);
    if (session) api.put(`/api/projects/${project.id}/sessions/${session.key}`, { options: next }).catch(() => {});
  };

  const popupRequest = useRef(0);
  const updatePopup = async (value, caret) => {
    const request = ++popupRequest.current;
    if (value.startsWith('/') && !value.includes(' ') && slash.length) {
      const q = value.slice(1).toLowerCase();
      const items = slash.filter((c) => c.toLowerCase().includes(q)).slice(0, 40).map((c) => ({ id: c, label: `/${c}` }));
      return setPopup(items.length ? { kind: 'slash', items, sel: 0 } : null);
    }
    const before = value.slice(0, caret);
    const m = /(^|\s)@([^\s@]*)$/.exec(before);
    if (m) {
      const q = m[2].toLowerCase();
      setPopup(null);
      const files = await projectFiles(project.id).catch(() => []);
      if (request !== popupRequest.current || ta.current?.value !== value) return;
      const items = files
        .filter((f) => f.toLowerCase().includes(q))
        .sort((a, b) => baseName(a).toLowerCase().indexOf(q) - baseName(b).toLowerCase().indexOf(q) || a.length - b.length)
        .slice(0, 30)
        .map((f) => ({ id: f, label: baseName(f), description: f }));
      return setPopup(items.length ? { kind: 'file', items, sel: 0, start: before.length - m[2].length - 1 } : null);
    }
    setPopup(null);
  };
  const choose = (item) => {
    if (popup.kind === 'slash') setText(`${item.label} `);
    else {
      const caret = ta.current?.selectionStart ?? text.length;
      setText(text.slice(0, popup.start) + text.slice(caret));
      setAttach((a) => (a.includes(item.id) ? a : [...a, item.id]));
    }
    setPopup(null);
    ta.current?.focus();
  };

  const submit = async () => {
    if (busy || !canSend) return;
    try {
      const snippet = selection ? `\n\nSelected code from ${selection.path} (lines ${selection.from}-${selection.to}):\n\`\`\`\n${selection.text}\n\`\`\`` : '';
      const refs = files.length ? `\n\n${fileHeader}\n${files.map((f) => `- ${f}`).join('\n')}` : '';
      const modeOptions = mode === 'autopilot' ? pilot : mode === 'loop' ? loop : mode === 'research' ? research : extMode ? extVals : {};
      const m = await draft.send(() => api.post(`/api/projects/${project.id}/send`, { key: chatKey, text: text.trim() ? text + refs + snippet : (refs + snippet).trim(), mode, modeOptions, options: opts }));
      if (!m || !mounted.current) return;
      if (!session || session.key !== m.key) onSession(m.key);
      if (mode !== 'chat') setMode('chat');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      ta.current?.focus();
    }
  };

  const onKey = (e) => {
    if (popup) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        return setPopup((p) => ({ ...p, sel: (p.sel + d + p.items.length) % p.items.length }));
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        return choose(popup.items[popup.sel]);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        return setPopup(null);
      }
    }
    if (e.key === 'Escape' && running) {
      e.preventDefault();
      return interrupt();
    }
    if (e.key === 'Tab' && e.shiftKey) {
      // Shift+Tab cycles the permission mode, like AI
      e.preventDefault();
      const ids = PERMS.map((p) => p.id);
      const i = ids.indexOf(opts.permissionMode);
      return saveOpts({ ...opts, permissionMode: ids[(i + 1) % ids.length] });
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const interrupt = () => api.post(`/api/projects/${project.id}/sessions/${session.key}/interrupt`).catch((e) => toast(e.message, 'error'));
  const stopLoop = () => api.post(`/api/projects/${project.id}/sessions/${session.key}/stop-loop`).catch((e) => toast(e.message, 'error'));
  // Multi with an empty message works on the open PROJECT.md tasks
  const canSend = !uploading && (!chatKey || !!session) && (mode === 'autopilot' ? !!text.trim() && pilot.checks && !running : mode === 'loop' ? !!loop.goal.trim() : !!(text.trim() || attach.length) || (opts.route === 'multi' && mode === 'chat' && project.kind !== 'quick'));

  const perm = PERMS.find((p) => p.id === opts.permissionMode) || PERMS[1];
  const effort = EFFORTS.find((x) => x.id === opts.effort);
  const baseModes = project.kind === 'quick' ? MODES.filter((m) => QUICK_MODES.has(m.id)) : MODES;
  const curMode = [...baseModes, ...extModes].find((m) => m.id === mode) || MODES[0];
  const ctxPct = session?.context != null && session.contextWindow >= session.context && session.contextWindow > 0
    ? Math.round(session.context / session.contextWindow * 100) : null;

  const pickPerm = (e) =>
    openMenu(
      e,
      PERMS.map((p) => ({ label: p.label, checked: p.id === opts.permissionMode, run: () => saveOpts({ ...opts, permissionMode: p.id }) })),
    );
  const pickModel = (e) => {
    if (!(project.config.models || []).length) return setShowModel(!showModel);
    openMenu(e, modelMenuItems({ project, providers: providers?.providers, opts, onPick: (patch) => saveOpts({ ...opts, ...patch }), onOther: () => setShowModel(true), onEdit: () => wb.openEditor('settings', { section: 'project' }) }));
  };
  const pickEffort = (e) =>
    openMenu(
      e,
      EFFORTS.map((x) => ({ label: `Effort: ${x.label}`, checked: x.id === opts.effort, run: () => saveOpts({ ...opts, effort: x.id }) })),
    );
  // Ctrl+V with an image on the clipboard: save it in the project and attach it like a file
  const onPaste = (e) => {
    const imgs = [...(e.clipboardData?.items || [])].filter((it) => it.kind === 'file' && it.type.startsWith('image/'));
    const pasted = e.clipboardData?.getData('text/plain') || '';
    if (pasted.length >= 2000 || pasted.split(/\r\n?|\n/, 30).length >= 30) {
      e.preventDefault();
      draft.upload(async () => {
        const result = await api.post(`/api/projects/${project.id}/paste-text`, { text: pasted });
        return result.path;
      }).catch(err => toast(`Could not attach the text: ${err.message}`, 'error'));
      return;
    }
    if (!imgs.length) return;
    e.preventDefault();
    imgs.forEach((it) => {
      const file = it.getAsFile();
      if (!file) return;
      draft.upload(async () => {
        const url = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reader.onabort = () => reject(new Error('Image read failed'));
          reader.readAsDataURL(file);
        });
        const data = String(url).split(',')[1] || '';
        const result = await api.post(`/api/projects/${project.id}/paste-image`, { data, ext: file.type });
        return result.path;
      }).catch(err => toast(`Could not attach the image: ${err.message}`, 'error'));
    });
  };
  const attachFile = async () => {
    const files = await projectFiles(project.id).catch(e => toast(e.message, 'error'));
    if (!files || !mounted.current) return;
    const f = await wb.pick(
      files.slice(0, 5000).map((x) => ({ id: x, label: baseName(x), description: x, icon: 'file' })),
      { placeholder: 'Attach a file from the project' },
    );
    if (f) setAttach((a) => (a.includes(f.id) ? a : [...a, f.id]));
  };

  return (
    <div className="cc-bottom">
      {project.kind !== 'quick' && <div>
        <button className="btn small" onClick={() => diagnostics ? setDiagnostics(null) : inspectProject()}>Checkpoint Timeline ? Diagnostics</button>
        {diagnostics && <div style={{maxHeight: 220, overflow: 'auto', padding: 8}}>
          <p>Node {diagnostics.node} ? {diagnostics.models} models ? {diagnostics.notes} public notes ? checkpoints {diagnostics.checkpoints ? 'on' : 'off'}</p>
          {diagnostics.duplicates.map(n => <button key={n.id} className="btn small" onClick={async () => {
            if (!window.confirm(`Archive ?${n.title}?? ?${n.keep}? has the same body.`)) return;
            try {
              await api.post(`/api/projects/${project.id}/memory/note`, { ref: n.id, patch: { status: 'archived' } });
              await inspectProject();
            } catch (e) { toast(e.message, 'error'); }
          }}>Archive duplicate ? {n.title}</button>)}
          {!diagnostics.history.length && <p>No saved checkpoints yet.</p>}
          {diagnostics.history.map(item => <div key={item.commit}>{new Date(item.date).toLocaleString()} ? {item.label}
            {!running && <CheckpointLine item={item} />}</div>)}
        </div>}
      </div>}
      {mode === 'autopilot' && <div>
        <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
          <select className="input" style={{width:'auto'}} aria-label="Project autonomy" value={pilot.supervised ? 'supervised' : 'auto'}
            onChange={e => {
              const supervised = e.target.value === 'supervised';
              setPilot({...pilot, supervised});
              try { localStorage.setItem('pilot:' + project.id, JSON.stringify({supervised})); }
              catch { toast('Could not save supervision preference.', 'error'); }
            }}>
            <option value="auto">Autopilot</option>
            <option value="supervised">Supervised</option>
          </select>
          {[['minutes','Minutes',60],['max','Turns (3?6)',6],['tokenLimit','Tokens',0],['usdLimit','USD',0]].map(([key,label,value]) =>
            <label key={key}>{label} <input className="input" style={{width:85}} type="number" step={key === 'usdLimit' ? '0.01' : 1}
              value={pilot[key] ?? value} onChange={e => setPilot({...pilot,[key]:e.target.value})}/></label>)}
        </div>
        <small>Writer limits are checked after each turn. Zero disables token or USD limits. Time includes pauses.</small><br/>
        <label><input type="checkbox" checked={pilot.checks} onChange={e => setPilot({ ...pilot, checks: e.target.checked })} />
          Run project npm checks and send source diffs to another project model for review</label>
        <input className="input" placeholder="Optional Visual QA ? index.html or localhost URL" value={pilot.target} onChange={e => setPilot({ ...pilot, target: e.target.value })} />
      </div>}
      {session?.loop?.pilot && !session.loop.finished && !session.loop.exhausted && !running && session.status !== 'waiting' &&
        <button className="btn small" onClick={() => api.post(`/api/projects/${project.id}/sessions/${session.key}/resume-pilot`, {approval:session.loop.approval}).catch(e => toast(e.message, 'error'))}>{session.loop.approval ? 'Approve ' + session.loop.approval : 'Resume Autopilot ? ' + session.loop.phase}</button>}
      {session?.loop?.active && session.status !== 'ended' && (
        <div className="loop-strip">
          <I name="sync" className="spark" />
          <span className="grow">
            {session.loop.pilot ? 'Autopilot ? ' + session.loop.phase : 'Loop'} {session.loop.iter}/{session.loop.max}: {session.loop.goal}
          </span>
          <button className="btn small" onClick={stopLoop}>
            {session.loop.pilot ? 'Pause Autopilot' : 'Stop loop'}
          </button>
        </div>
      )}
      <div className="mode-chips" role="group" aria-label="Chat mode">
        {[...baseModes, ...extModes].map((m) => (
          <button key={m.id} className="mode-chip" aria-pressed={mode === m.id} onClick={() => setMode(m.id)} title={m.text}>
            <I name={m.icon || 'extensions'} /> {m.label}
          </button>
        ))}
      </div>
      {mode !== 'chat' && (
        <div className="mode-form">
          <span className="hint">{curMode.text}</span>
          {extMode && <ModeFields mode={extMode} values={extVals} onChange={(v) => setExtValues((x) => ({ ...x, [mode]: v }))} />}
          {mode === 'loop' && (
            <>
              <label className="field wide">
                <span>Goal</span>
                <input className="input" value={loop.goal} onChange={(e) => setLoop({ ...loop, goal: e.target.value })} placeholder="e.g. The landing page matches the mockup" />
              </label>
              <label className="field">
                <span>Done when</span>
                <input className="input" value={loop.doneWhen} onChange={(e) => setLoop({ ...loop, doneWhen: e.target.value })} placeholder="e.g. build passes, e2e test green" />
              </label>
              <label className="field">
                <span>Max iterations</span>
                <input className="input" type="number" min={1} max={100} value={loop.max} onChange={(e) => setLoop({ ...loop, max: e.target.value })} />
              </label>
            </>
          )}
          {mode === 'research' && (
            <div className="field wide">
              <span>Depth</span>
              <div className="seg">
                {[
                  ['quick', 'Quick · 3 threads'],
                  ['standard', 'Standard · 5'],
                  ['deep', 'Deep · 8'],
                ].map(([id, l]) => (
                  <button key={id} aria-pressed={research.depth === id} onClick={() => setResearch({ depth: id })}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {showModel && (
        <div className="mode-form" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }}>
          <ModelPicker provider={opts.provider} model={opts.model} onChange={(v) => saveOpts({ ...opts, ...v, route: null })} />
          <button className="btn small ghost" onClick={() => setShowModel(false)}>
            Done
          </button>
        </div>
      )}
      <div className="composer-box">
        {(selection || files.length > 0) && (
          <div className="attach-list">
            {selection && (
              <span className="attach" title={selection.path}>
                <I name="code" />
                <span className="attach-name">{baseName(selection.path)}:{selection.from}-{selection.to}</span>
                <button aria-label="Remove selection" onClick={() => {
                  setExcluded(activeFile);
                  draft.select(undefined);
                }}><I name="close" /></button>
              </span>
            )}
            {files.map((f) => (
              <span key={f} className="attach" title={f}>
                <I name="file" /> <span className="attach-name">{baseName(f)}</span>
                <button aria-label={`Remove ${f}`} onClick={() => removeFile(f)}>
                  <I name="close" />
                </button>
              </span>
            ))}
          </div>
        )}
        {popup && (
          <div className="popup-list" role="listbox">
            {popup.items.map((it, i) => (
              <div key={it.id} className="qrow" role="option" aria-selected={i === popup.sel} onMouseDown={(e) => (e.preventDefault(), choose(it))}>
                <I name={popup.kind === 'slash' ? 'symbol-event' : 'file'} />
                <span className="lbl">{it.label}</span>
                {it.description && <span className="dsc">{it.description}</span>}
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={ta}
          readOnly={busy}
          aria-busy={busy || !!uploading}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            updatePopup(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={onKey}
          onPaste={onPaste}
          onBlur={() => { ++popupRequest.current; setTimeout(() => setPopup(null), 150); }}
          placeholder={mode === 'loop' ? 'Extra guidance for the loop (optional)' : mode === 'research' ? 'What should the AI research?' : opts.route === 'multi' && mode === 'chat' && !running ? 'Describe the task; the lead agent starts sub-agents for parallel parts (empty: the open PROJECT.md tasks)' : running ? 'Queue another message…' : project.kind === 'quick' ? 'Ask anything… (/ for commands)' : 'Ask the AI to edit, explain or build… (@ to add files, / for commands)'}
          aria-label="Message the AI"
        />
        <div className="composer-tools">
          <button className="tool-pill" title="Attach a file (@)" onClick={attachFile}>
            <I name="mention" />
          </button>
          <button className={`tool-pill perm-${perm.id}`} title="Permission mode (Shift+Tab cycles)" onClick={pickPerm}>
            <I name={perm.id === 'plan' ? 'checklist' : perm.id === 'default' ? 'shield' : perm.id === 'bypassPermissions' ? 'warning' : 'zap'} />
            <span>{perm.short}</span>
          </button>
          <button className="tool-pill" title="Model and provider" onClick={pickModel}>
            <I name="hubot" />
            <span>{pillLabel(opts, session, providers?.providers)}</span>
          </button>
          <button
            className={`tool-pill auto-pick ${opts.autoPick ? 'on' : ''}`}
            aria-pressed={!!opts.autoPick}
            title={opts.autoPick ? `Auto-pick is on: the AI chooses the skills and plugins this task needs${session?.pick ? ` (now: ${[...session.pick.skills, ...session.pick.plugins.map((x) => x.split('@')[0])].join(', ') || 'nothing extra'})` : ''}. Right-click to pick again.` : 'Auto-pick skills and plugins for each task'}
            onClick={() => saveOpts({ ...opts, autoPick: !opts.autoPick })}
            onContextMenu={(e) =>
              session &&
              openMenu(e, [
                { label: opts.autoPick ? 'Turn Auto-pick Off' : 'Turn Auto-pick On', run: () => saveOpts({ ...opts, autoPick: !opts.autoPick }) },
                { label: 'Pick Again for the Next Message', run: () => api.post(`/api/projects/${project.id}/sessions/${session.key}/repick`).then(() => toast('The next message picks skills and plugins again.', 'info')) },
              ])
            }
          >
            <I name="sparkle" />
            {/* "Auto" alone is the model menu's Auto now */}
            <span>Skills</span>
          </button>
          <button className="tool-pill" title="Reasoning effort" onClick={pickEffort}>
            <I name="dashboard" />
            <span>{effort?.label || 'Effort'}</span>
          </button>
          <div className="send-group">
            {!!uploading && <span role="status">Attaching images ({uploading})?</span>}
            {running && (
              <button className="send stop" title="Stop (Esc)" aria-label="Stop" onClick={interrupt}>
                <I name="debug-stop" />
              </button>
            )}
            {(!running || canSend) && (
              <button className="send" title={running ? 'Queue this message (Enter)' : 'Send (Enter)'} aria-label={running ? 'Queue message' : 'Send'} disabled={!canSend || busy} onClick={submit}>
                <I name="arrow-up" />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="cc-foot">
        {session ? (
          <>
            <span title={ctxPct == null ? 'Context window usage unavailable' : `${session.context.toLocaleString()} / ${session.contextWindow.toLocaleString()} tokens`}>
              <b>{session.context == null ? '—' : fmtTokens(session.context)}</b> context{ctxPct != null ? ` (${ctxPct}%)` : ''}
            </span>
            <span title="API-price equivalent. On a subscription this is only a usage gauge.">
              <b>${(session.usage?.costUsd || 0).toFixed(2)}</b>
            </span>
            <span>{session.status === 'ended' ? 'process closed, the next message resumes it' : session.status}</span>
          </>
        ) : (
          <span>Enter to send · Shift+Enter new line · Shift+Tab permission mode · Esc stop</span>
        )}
        
      </div>
      {menuEl}
    </div>
  );
}
