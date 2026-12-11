// Claude chat in the Claude Code idiom. Lives in the secondary side bar (where="aux") or in an editor tab
// (where="editor"). The transcript shows plain assistant text, tool calls as status-dot lines with indented
// results, diffs for edits, todo lists, subagent trees and permission/plan/question cards.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, useContextMenu, timeAgo } from '../workbench/parts.jsx';
import { Markdown, EFFORTS, PERMS, fmtTokens } from '../components/ui.jsx';
import { ModelPicker, useProviders } from '../components/Models.jsx';
import { modelLabel } from '../components/ProjectModels.jsx';
import { useExtensionModes, ModeFields, defaultsFor } from './extModes.jsx';

export const MODES = [
  { id: 'chat', label: 'Chat', icon: 'comment', text: 'A normal conversation: ask, edit code, run commands.' },
  { id: 'plan', label: 'Plan', icon: 'checklist', text: 'Claude only reads and plans. Nothing changes until you approve the plan.' },
  { id: 'loop', label: 'Loop', icon: 'sync', text: 'Claude works on its own, iteration after iteration, until the done condition is met or the limit is reached.' },
  { id: 'research', label: 'Deep Research', icon: 'globe', text: 'Parallel web research by subagents; a sourced report is saved to research/.' },
  { id: 'swarm', label: 'Swarm', icon: 'organization', text: 'Several agents at once: subagents in one session, or separate processes with their own tasks.' },
];
const MODE_LABEL = Object.fromEntries(MODES.map((m) => [m.id, m.label]));
// loop and swarm work on PROJECT.md, so Quick Chat offers only these
const QUICK_MODES = new Set(['chat', 'plan', 'research']);

const baseName = (p) => String(p || '').split(/[\\/]/).pop();
const shortPath = (p, dir) => {
  let s = String(p || '').replace(/\\/g, '/');
  const d = String(dir || '').replace(/\\/g, '/');
  if (d && s.toLowerCase().startsWith(`${d.toLowerCase()}/`)) s = s.slice(d.length + 1);
  return s;
};

export default function ChatPanel({ project, where = 'aux', tab }) {
  const { state, dispatch, toast } = useStore();
  const wb = useWB();
  const inEditor = where === 'editor';
  const key = inEditor ? tab?.input?.key || null : wb.chatKey;
  const setKey = (k) => {
    if (inEditor) {
      wb.updateTab(tab.id, { input: { ...tab.input, key: k } });
    } else wb.setChatKey(k);
  };
  const list = state.sessions[project.id] || [];
  const session = list.find((s) => s.key === key) || null;
  const [openMenu, menuEl] = useContextMenu();

  useEffect(() => {
    if (key && !state.transcripts[key]) {
      api
        .get(`/api/projects/${project.id}/sessions/${key}/transcript`)
        .then((items) => dispatch({ type: 'transcript', key, items }))
        .catch(() => setKey(null));
    }
  }, [key, project.id]); // eslint-disable-line react-hooks/exhaustive-deps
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
      {!inEditor && wb.project && (
        <div className="cc-scope" role="tablist" aria-label="Chat with">
          <button role="tab" aria-selected={!isQuick} onClick={() => wb.setChatScope('project')} title="Chats of the open project: PROJECT.md, memory and the project's plugins">
            <I name="folder" /> {wb.project.name}
          </button>
          <button role="tab" aria-selected={isQuick} onClick={() => wb.setChatScope('quick')} title="Chats that belong to no project">
            <I name="comment" /> Quick Chat
          </button>
        </div>
      )}
      <div className="cc-head">
        <button className="title" onClick={pickChat} title={list.length ? 'Switch chat' : undefined}>
          <I name="sparkle" className="spark" />
          <span>{session ? session.title : 'New chat'}</span>
          {list.length > 0 && <I name="chevron-down" style={{ color: 'var(--wb-muted)' }} />}
        </button>
        {session?.status === 'running' && <span className="dot running" title="AI is working" />}
        <IconBtn icon="add" title="New Chat (Ctrl+Alt+N)" onClick={() => setKey(null)} />
        <IconBtn icon="history" title="All Chats" onClick={() => wb.revealView('chats')} />
        {!inEditor && <IconBtn icon="link-external" title="Open in Editor" disabled={!session} onClick={openInEditor} />}
        <IconBtn icon="ellipsis" title="More Actions" onClick={moreMenu} />
      </div>
      <Transcript project={project} session={session} items={key ? state.transcripts[key] : []} draft={key ? state.drafts[key] : null} transient={key ? state.transient[key] : null} />
      <Composer project={project} session={session} onSession={setKey} slash={session?.slashCommands?.length ? session.slashCommands : list.find((s) => s.slashCommands?.length)?.slashCommands || []} where={where} />
      {menuEl}
    </div>
  );
}

function sessionDetails(s) {
  const plugins = (s.plugins || []).filter((p) => !p.endsWith('@builtin')).map((p) => p.split('@')[0]);
  return [
    `Status: ${s.status}`,
    `Model: ${s.model || s.options?.model || 'default'}`,
    `Context: ${fmtTokens(s.context)} tokens · ${s.usage?.turns || 0} turns · $${(s.usage?.costUsd || 0).toFixed(2)} at API prices`,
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
          {it.auto ? it.text.split('\n')[0] : it.shown || it.text}
        </div>,
      );
    } else if (it.kind === 'assistant') {
      (it.blocks || []).forEach((b, i) => {
        const k = `${it.id}:${i}`;
        if (b.type === 'text' && b.text.trim()) out.push(<Markdown key={k} text={b.text} className="a-text" />);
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
              <span key={x} className="pick-chip plugin" title="Claude Code plugin">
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

function Transcript({ project, session, items = [], draft, transient }) {
  const { state, toast } = useStore();
  const wb = useWB();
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
    return { results, childrenOf, dir: project.dir, showThinking: state.settings['chat.showThinking'] !== false, expand: !!state.settings['chat.expandToolOutput'], queue: session?.queue || [], sendNow: session?.status === 'waiting' ? null : sendNow };
  }, [items, project.dir, project.id, state.settings, session?.queue, session?.key, session?.status]); // eslint-disable-line react-hooks/exhaustive-deps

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
          <span>The AI knows PROJECT.md and the project memory, and runs with the plugins and skills you chose for this project. Pick a mode under the message box: Plan, Loop, Deep Research or Swarm.</span>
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
        {draft?.text && <Markdown text={draft.text} className="a-text" />}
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

let fileCache = { projectId: null, at: 0, list: [] };
async function projectFiles(projectId) {
  if (fileCache.projectId === projectId && Date.now() - fileCache.at < 30000) return fileCache.list;
  const r = await api.get(`/api/projects/${projectId}/filelist`);
  fileCache = { projectId, at: Date.now(), list: r.files || r };
  return fileCache.list;
}

function Composer({ project, session, slash, onSession, where }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const [mode, setMode] = useState('chat');
  const [text, setText] = useState('');
  const [attach, setAttach] = useState([]);
  const [loop, setLoop] = useState({ goal: '', doneWhen: '', max: 10 });
  const [research, setResearch] = useState({ depth: 'standard' });
  const [swarm, setSwarm] = useState({ agents: 3, strategy: 'subagents', tasks: '', fromPlan: true });
  const extModes = useExtensionModes(project);
  const extMode = extModes.find((m) => m.id === mode);
  const [extValues, setExtValues] = useState({});
  const extVals = extMode ? { ...defaultsFor(extMode), ...(extValues[mode] || {}) } : {};
  const [opts, setOpts] = useState(() => ({ autoPick: !!state.settings['ai.autoPick'], ...project.config.defaults, ...(session?.options || {}) }));
  const [popup, setPopup] = useState(null); // { kind: 'slash'|'file', items, sel, start }
  const [showModel, setShowModel] = useState(false);
  const { data: providers } = useProviders();
  const [busy, setBusy] = useState(false);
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
  // the server can change the mode too (leaving plan mode, YOLO from a permission card)
  useEffect(() => {
    const m = session?.options?.permissionMode;
    if (m && m !== opts.permissionMode) setOpts((o) => ({ ...o, permissionMode: m }));
  }, [session?.options?.permissionMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // seeds from commands and other views: { text, mode, attach }
  useEffect(() => {
    const s = wb.composerSeed;
    if (!s || (where === 'editor' && wb.layout.aux)) return;
    if (s.mode) setMode(s.mode);
    if (s.text) setText(s.text);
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

  const updatePopup = async (value, caret) => {
    if (value.startsWith('/') && !value.includes(' ') && slash.length) {
      const q = value.slice(1).toLowerCase();
      const items = slash.filter((c) => c.toLowerCase().includes(q)).slice(0, 40).map((c) => ({ id: c, label: `/${c}` }));
      return setPopup(items.length ? { kind: 'slash', items, sel: 0 } : null);
    }
    const before = value.slice(0, caret);
    const m = /(^|\s)@([^\s@]*)$/.exec(before);
    if (m) {
      const q = m[2].toLowerCase();
      const files = await projectFiles(project.id).catch(() => []);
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
    setBusy(true);
    try {
      const refs = attach.length ? `\n\nFiles I am referring to (read them as needed):\n${attach.map((f) => `- ${f}`).join('\n')}` : '';
      if (mode === 'swarm' && swarm.strategy === 'processes') {
        const lanes = await api.post(`/api/projects/${project.id}/swarm`, { text: text + refs, tasks: swarm.tasks, fromPlan: swarm.fromPlan && !swarm.tasks.trim(), max: swarm.agents, options: opts });
        onSession(lanes[0]?.key || null);
        wb.revealView('chats');
      } else {
        const modeOptions = mode === 'loop' ? loop : mode === 'research' ? research : mode === 'swarm' ? { agents: Number(swarm.agents) || 3 } : extMode ? extVals : {};
        const m = await api.post(`/api/projects/${project.id}/send`, { key: session?.key, text: text.trim() ? text + refs : refs.trim(), mode, modeOptions, options: opts });
        if (!session || session.key !== m.key) onSession(m.key);
      }
      setText('');
      setAttach([]);
      if (mode !== 'chat') setMode('chat');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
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
      // Shift+Tab cycles the permission mode, like Claude Code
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
  const canSend = mode === 'loop' ? !!loop.goal.trim() : mode === 'swarm' && swarm.strategy === 'processes' ? !!(swarm.tasks.trim() || swarm.fromPlan) : !!(text.trim() || attach.length);

  const perm = PERMS.find((p) => p.id === opts.permissionMode) || PERMS[1];
  const effort = EFFORTS.find((x) => x.id === opts.effort);
  const baseModes = project.kind === 'quick' ? MODES.filter((m) => QUICK_MODES.has(m.id)) : MODES;
  const curMode = [...baseModes, ...extModes].find((m) => m.id === mode) || MODES[0];
  const ctxPct = session?.context ? Math.min(100, Math.round((session.context / 200000) * 100)) : 0;

  const pickPerm = (e) =>
    openMenu(
      e,
      PERMS.map((p) => ({ label: p.label, checked: p.id === opts.permissionMode, run: () => saveOpts({ ...opts, permissionMode: p.id }) })),
    );
  const pickModel = (e) => {
    const list = project.config.models || [];
    if (!list.length) return setShowModel(!showModel);
    const cur = { provider: opts.provider || 'subscription', model: opts.model };
    openMenu(e, [
      ...list.map((m) => ({ label: modelLabel(m, providers?.providers), checked: (m.provider || 'subscription') === cur.provider && m.model === cur.model, run: () => saveOpts({ ...opts, provider: m.provider || 'subscription', model: m.model }) })),
      '-',
      { label: 'Other Model…', run: () => setShowModel(true) },
      ...(project.kind === 'quick' ? [] : [{ label: 'Edit Project Models…', run: () => wb.openEditor('settings', { section: 'project' }) }]),
    ]);
  };
  const pickEffort = (e) =>
    openMenu(
      e,
      EFFORTS.map((x) => ({ label: `Effort: ${x.label}`, checked: x.id === opts.effort, run: () => saveOpts({ ...opts, effort: x.id }) })),
    );
  // Ctrl+V with an image on the clipboard: save it in the project and attach it like a file
  const onPasteImages = (e) => {
    const imgs = [...(e.clipboardData?.items || [])].filter((it) => it.kind === 'file' && it.type.startsWith('image/'));
    if (!imgs.length) return;
    e.preventDefault();
    imgs.forEach((it) => {
      const file = it.getAsFile();
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const data = String(reader.result).split(',')[1] || '';
        api
          .post(`/api/projects/${project.id}/paste-image`, { data, ext: file.type })
          .then((r) => setAttach((a) => (a.includes(r.path) ? a : [...a, r.path])))
          .catch((err) => toast(`Could not attach the image: ${err.message}`, 'error'));
      };
      reader.readAsDataURL(file);
    });
  };
  const attachFile = async () => {
    const files = await projectFiles(project.id).catch(() => []);
    const f = await wb.pick(
      files.slice(0, 5000).map((x) => ({ id: x, label: baseName(x), description: x, icon: 'file' })),
      { placeholder: 'Attach a file from the project' },
    );
    if (f) setAttach((a) => (a.includes(f.id) ? a : [...a, f.id]));
  };

  return (
    <div className="cc-bottom">
      {session?.loop?.active && (
        <div className="loop-strip">
          <I name="sync" className="spark" />
          <span className="grow">
            Loop {session.loop.iter}/{session.loop.max}: {session.loop.goal}
          </span>
          <button className="btn small" onClick={stopLoop}>
            Stop loop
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
          {mode === 'swarm' && (
            <>
              <div className="field wide">
                <span>Strategy</span>
                <div className="seg">
                  <button aria-pressed={swarm.strategy === 'subagents'} onClick={() => setSwarm({ ...swarm, strategy: 'subagents' })}>
                    Subagents in one session
                  </button>
                  <button aria-pressed={swarm.strategy === 'processes'} onClick={() => setSwarm({ ...swarm, strategy: 'processes' })}>
                    Separate processes
                  </button>
                </div>
                <small className="muted">{swarm.strategy === 'subagents' ? 'One Claude splits the work and integrates the results. Cheaper and conflict-free.' : 'Each agent is its own chat with its own task. Faster, but more tokens and a risk of file conflicts.'}</small>
              </div>
              <label className="field">
                <span>Agents</span>
                <input className="input" type="number" min={2} max={8} value={swarm.agents} onChange={(e) => setSwarm({ ...swarm, agents: e.target.value })} />
              </label>
              {swarm.strategy === 'processes' && (
                <label className="field wide">
                  <span>Tasks, one per line (empty: open tasks from PROJECT.md)</span>
                  <textarea className="textarea" value={swarm.tasks} onChange={(e) => setSwarm({ ...swarm, tasks: e.target.value })} />
                </label>
              )}
            </>
          )}
        </div>
      )}
      {showModel && (
        <div className="mode-form" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }}>
          <ModelPicker provider={opts.provider} model={opts.model} onChange={(v) => saveOpts({ ...opts, ...v })} />
          <button className="btn small ghost" onClick={() => setShowModel(false)}>
            Done
          </button>
        </div>
      )}
      <div className="composer-box">
        {attach.length > 0 && (
          <div className="attach-list">
            {attach.map((f) => (
              <span key={f} className="attach" title={f}>
                <I name="file" /> {baseName(f)}
                <button aria-label={`Remove ${f}`} onClick={() => setAttach((a) => a.filter((x) => x !== f))}>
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
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            updatePopup(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={onKey}
          onPaste={onPasteImages}
          onBlur={() => setTimeout(() => setPopup(null), 150)}
          placeholder={mode === 'loop' ? 'Extra guidance for the loop (optional)' : mode === 'research' ? 'What should the AI research?' : running ? 'Queue another message…' : project.kind === 'quick' ? 'Ask anything… (/ for commands)' : 'Ask the AI to edit, explain or build… (@ to add files, / for commands)'}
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
            <span>{opts.model ? modelLabel({ provider: opts.provider, model: opts.model }, providers?.providers).split(' · ')[0] : 'default'}</span>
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
            <span>Auto</span>
          </button>
          <button className="tool-pill" title="Reasoning effort" onClick={pickEffort}>
            <I name="dashboard" />
            <span>{effort?.label || 'Effort'}</span>
          </button>
          <div className="send-group">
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
            <span title="Context window used by this conversation">
              <b>{fmtTokens(session.context)}</b> context{ctxPct ? ` (${ctxPct}%)` : ''}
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
