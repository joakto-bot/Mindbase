// Explorer: open editors and the project file tree with create, rename, delete and "add to chat".
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, IconBtn, FileIcon, Section, useContextMenu } from '../workbench/parts.jsx';

const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

export default function ExplorerView({ onNewProject }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const { project, projectId } = wb;
  const [children, setChildren] = useState({}); // dir -> entries
  const [expanded, setExpanded] = useState(() => new Set(JSON.parse(localStorage.getItem(`mb-exp:${projectId}`) || '[]')));
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null); // { mode: 'rename'|'newFile'|'newFolder', path, dir }
  const [openMenu, menuEl] = useContextMenu();
  const treeRef = useRef(null);

  const load = useCallback(
    async (dir) => {
      if (!projectId) return;
      try {
        const list = await api.get(`/api/projects/${projectId}/files?dir=${encodeURIComponent(dir)}`);
        setChildren((c) => ({ ...c, [dir]: list }));
      } catch {
        setChildren((c) => {
          const n = { ...c };
          delete n[dir];
          return n;
        });
      }
    },
    [projectId],
  );

  useEffect(() => {
    setChildren({});
    setExpanded(new Set(JSON.parse(localStorage.getItem(`mb-exp:${projectId}`) || '[]')));
  }, [projectId]);
  useEffect(() => {
    if (!projectId) return;
    load('');
    for (const d of expanded) load(d);
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // refresh folders touched by changes on disk
  const ev = state.fsEvents[projectId];
  useEffect(() => {
    if (!ev) return;
    const dirs = new Set(ev.paths.map(parentOf));
    for (const d of dirs) if (d === '' || expanded.has(d)) load(d);
  }, [ev?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = (set) => localStorage.setItem(`mb-exp:${projectId}`, JSON.stringify([...set]));
  const toggle = (dir) => {
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(dir)) n.delete(dir);
      else {
        n.add(dir);
        load(dir);
      }
      persist(n);
      return n;
    });
  };
  const expand = (dir) => {
    if (!dir) return;
    setExpanded((s) => {
      const n = new Set(s);
      n.add(dir);
      persist(n);
      return n;
    });
    load(dir);
  };
  const collapseAll = () => {
    setExpanded(new Set());
    persist(new Set());
  };

  const fsOp = async (body, okMsg) => {
    try {
      const r = await api.post(`/api/projects/${projectId}/fs`, body);
      await load(parentOf(body.path));
      if (body.to) await load(parentOf(body.to));
      if (okMsg) toast(okMsg, 'good');
      return r;
    } catch (e) {
      toast(e.message, 'error');
      return null;
    }
  };
  const targetDir = (entry) => (entry ? (entry.dir ? entry.path : parentOf(entry.path)) : '');
  const startNew = (mode, entry) => {
    const dir = targetDir(entry);
    expand(dir);
    setEditing({ mode, dir, path: dir });
  };
  const commit = async (name) => {
    const e = editing;
    setEditing(null);
    if (!name || !name.trim()) return;
    if (e.mode === 'rename') {
      const to = `${parentOf(e.path) ? `${parentOf(e.path)}/` : ''}${name.trim()}`;
      if (to !== e.path) await fsOp({ op: 'rename', path: e.path, to });
    } else {
      const path = `${e.dir ? `${e.dir}/` : ''}${name.trim()}`;
      const r = await fsOp({ op: e.mode === 'newFolder' ? 'mkdir' : 'touch', path });
      if (r && e.mode === 'newFile') wb.openFile(path);
    }
  };
  const remove = async (entry) => {
    if (!window.confirm(`Are you sure you want to delete '${entry.name}'${entry.dir ? ' and its contents' : ''}?\n\nThis cannot be undone.`)) return;
    await fsOp({ op: 'delete', path: entry.path });
    const tab = wb.tabs.find((t) => t.type === 'file' && (t.input.path === entry.path || t.input.path.startsWith(`${entry.path}/`)));
    if (tab) wb.closeEditor(tab.id, { force: true });
  };
  const addToChat = (entry) => wb.focusChat({ attach: entry.path });

  const menuFor = (entry) => [
    ...(entry && !entry.dir
      ? [
          { label: 'Open', run: () => wb.openFile(entry.path) },
          ...(entry.name.endsWith('.design.json') ? [{ label: 'Open as Text', run: () => wb.openFile(entry.path, { asText: true }) }] : []),
          '-',
        ]
      : []),
    { label: 'New File...', run: () => startNew('newFile', entry) },
    { label: 'New Folder...', run: () => startNew('newFolder', entry) },
    '-',
    ...(entry
      ? [
          { label: 'Add to Claude Chat', run: () => addToChat(entry) },
          { label: 'Ask Claude to Explain', run: () => wb.sendToChat(`Explain ${entry.dir ? 'the folder' : 'the file'} @${entry.path}: what it does and how it fits into the project.`).catch((e) => toast(e.message, 'error')) },
          '-',
          { label: 'Reveal in File Explorer', run: () => api.post('/api/open', { app: 'explorer', path: `${project.dir}\\${entry.path.replace(/\//g, '\\')}` }) },
          { label: 'Copy Path', run: () => navigator.clipboard.writeText(`${project.dir}\\${entry.path.replace(/\//g, '\\')}`) },
          { label: 'Copy Relative Path', run: () => navigator.clipboard.writeText(entry.path) },
          '-',
          { label: 'Rename...', kb: 'F2', run: () => setEditing({ mode: 'rename', path: entry.path }) },
          { label: 'Delete', kb: 'Delete', run: () => remove(entry) },
        ]
      : [{ label: 'Reveal in File Explorer', run: () => api.post('/api/open', { app: 'explorer', path: project.dir }) }]),
  ];

  // flat list of visible rows for keyboard navigation
  const rows = [];
  const walk = (dir, depth) => {
    if (editing && editing.mode !== 'rename' && editing.dir === dir) rows.push({ edit: true, depth, key: `__new:${dir}` });
    for (const e of children[dir] || []) {
      rows.push({ entry: e, depth, key: e.path });
      if (e.dir && expanded.has(e.path)) walk(e.path, depth + 1);
    }
  };
  walk('', 0);

  const onKey = (e) => {
    if (editing) return;
    const i = rows.findIndex((r) => r.entry?.path === selected);
    const cur = rows[i]?.entry;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next?.entry) setSelected(next.entry.path);
    } else if (e.key === 'ArrowRight' && cur?.dir && !expanded.has(cur.path)) toggle(cur.path);
    else if (e.key === 'ArrowLeft' && cur) {
      if (cur.dir && expanded.has(cur.path)) toggle(cur.path);
      else if (parentOf(cur.path)) setSelected(parentOf(cur.path));
    } else if (e.key === 'Enter' && cur) {
      if (cur.dir) toggle(cur.path);
      else wb.openFile(cur.path);
    } else if (e.key === 'F2' && cur) setEditing({ mode: 'rename', path: cur.path });
    else if (e.key === 'Delete' && cur) remove(cur);
  };

  if (!project) {
    return (
      <>
        <div className="pane-title">Explorer</div>
        <div className="view-empty">
          <span>You have not opened a project yet.</span>
          <button className="btn primary" onClick={() => onNewProject()}>
            New Project
          </button>
          <button className="btn" onClick={() => wb.runCommand('project.open')}>
            Open Project
          </button>
          <button className="btn" onClick={() => onNewProject({ clone: true })}>
            Clone Repository
          </button>
          <span>A project is a folder with a goal, a plan in PROJECT.md and its own Claude memory.</span>
        </div>
      </>
    );
  }

  const openTabs = wb.tabs;
  return (
    <>
      <div className="pane-title">
        Explorer
        <span className="actions">
          <IconBtn icon="ellipsis" title="More actions" onClick={(e) => openMenu(e, [{ label: 'Open Project...', run: () => wb.runCommand('project.open') }, { label: 'New Project...', run: () => onNewProject() }, { label: 'Open in Mindbase Code (VS Code Extensions)', run: () => wb.openEditor('vscodium') }, { label: 'Close Project', run: () => wb.openProject(null) }])} />
        </span>
      </div>
      <div className="pane-body" onContextMenu={(e) => openMenu(e, menuFor(null))}>
        <Section id="open-editors" title="Open Editors" defaultOpen={false}>
          <div className="tree">
            {openTabs.map((t) => (
              <div key={t.id} className="trow" style={{ paddingLeft: 20 }} aria-selected={t.id === wb.active} onClick={() => wb.setActive(t.id)}>
                <I name={t.dirty ? 'circle-filled' : 'close'} style={{ fontSize: 12, visibility: t.dirty ? 'visible' : 'hidden' }} />
                {t.type === 'file' ? <FileIcon name={t.title} /> : <I name={t.icon} className="fi" />}
                <span className="label">{t.title}</span>
                {t.type === 'file' && <span className="desc">{t.input.path.includes('/') ? parentOf(t.input.path) : ''}</span>}
              </div>
            ))}
            {openTabs.length === 0 && <div className="view-empty">No open editors.</div>}
          </div>
        </Section>
        <Section
          id="folder"
          title={project.name}
          grow
          actions={
            <>
              <IconBtn icon="new-file" title="New File..." onClick={() => startNew('newFile', rows.find((r) => r.entry?.path === selected)?.entry)} />
              <IconBtn icon="new-folder" title="New Folder..." onClick={() => startNew('newFolder', rows.find((r) => r.entry?.path === selected)?.entry)} />
              <IconBtn icon="refresh" title="Refresh Explorer" onClick={() => (load(''), [...expanded].forEach(load))} />
              <IconBtn icon="collapse-all" title="Collapse Folders in Explorer" onClick={collapseAll} />
              <IconBtn icon="mindbase" title="Open in Mindbase Code (VS Code extensions)" onClick={() => wb.openEditor('vscodium')} />
            </>
          }
        >
          <div className="tree" ref={treeRef} tabIndex={0} onKeyDown={onKey} role="tree" aria-label="Files">
            {rows.map((r) =>
              r.edit ? (
                <div key={r.key} className="trow" style={{ paddingLeft: 8 + r.depth * 8 + 16 }}>
                  <I name={editing.mode === 'newFolder' ? 'folder' : 'file'} className="fi" />
                  <InlineInput onDone={commit} />
                </div>
              ) : (
                <Row
                  key={r.key}
                  entry={r.entry}
                  depth={r.depth}
                  open={expanded.has(r.entry.path)}
                  selected={selected === r.entry.path}
                  active={wb.tabs.find((t) => t.id === wb.active)?.input?.path === r.entry.path}
                  renaming={editing?.mode === 'rename' && editing.path === r.entry.path}
                  onRename={commit}
                  onClick={(ev) => {
                    setSelected(r.entry.path);
                    if (r.entry.dir) toggle(r.entry.path);
                    else wb.openFile(r.entry.path, { preview: !ev.detail || ev.detail < 2 });
                  }}
                  onDouble={() => !r.entry.dir && wb.pinTab(`file:${r.entry.path}`)}
                  onMenu={(ev) => {
                    setSelected(r.entry.path);
                    openMenu(ev, menuFor(r.entry));
                  }}
                  onDragStart={(ev) => ev.dataTransfer.setData('text/mindbase-path', r.entry.path)}
                />
              ),
            )}
            {children[''] && children[''].length === 0 && !editing && <div className="view-empty">The folder is empty.</div>}
          </div>
        </Section>
      </div>
      {menuEl}
    </>
  );
}

function Row({ entry, depth, open, selected, active, renaming, onRename, onClick, onDouble, onMenu, onDragStart }) {
  const pad = 8 + depth * 8;
  return (
    <div
      className="trow"
      role="treeitem"
      aria-expanded={entry.dir ? open : undefined}
      aria-selected={selected || (active && !selected)}
      style={{ paddingLeft: pad }}
      onClick={onClick}
      onDoubleClick={onDouble}
      onContextMenu={onMenu}
      draggable
      onDragStart={onDragStart}
      title={entry.path}
    >
      {Array.from({ length: depth }, (_, i) => (
        <span key={i} className="indent-guide" style={{ left: 16 + i * 8 }} />
      ))}
      <span className="twist">{entry.dir ? <I name={open ? 'chevron-down' : 'chevron-right'} /> : null}</span>
      <FileIcon name={entry.name} dir={entry.dir} open={open} />
      {renaming ? <InlineInput initial={entry.name} onDone={onRename} /> : <span className="label" style={/^\./.test(entry.name) || entry.name === 'node_modules' ? { opacity: 0.6 } : undefined}>{entry.name}</span>}
    </div>
  );
}

function InlineInput({ initial = '', onDone }) {
  const ref = useRef(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    el.focus();
    const dot = initial.lastIndexOf('.');
    el.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [initial]);
  const finish = (v) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      ref={ref}
      className="rename"
      defaultValue={initial}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value);
        if (e.key === 'Escape') finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}
