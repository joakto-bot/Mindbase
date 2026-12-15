// Editor group: tabs, breadcrumbs and the active editor. Inactive editors stay mounted (hidden) so their
// state survives tab switches, like VS Code keeps models alive.
import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useWB } from './wb.jsx';
import { I, FileIcon, useContextMenu } from './parts.jsx';
import WebviewHost from './Webview.jsx';
import Welcome from '../editors/Welcome.jsx';
import ChatPanel from '../chat/ChatPanel.jsx';
import SettingsEditor from '../editors/Settings.jsx';
import ExtensionDetail from '../editors/ExtensionDetail.jsx';
import DocEditor from '../editors/DocEditor.jsx';
import PlanView from '../components/PlanView.jsx';
import ProjectExtensions from '../components/Extensions.jsx';
import Catalog from '../components/Catalog.jsx';
import Automations from '../editors/Automations.jsx';
import VSCodium from '../editors/VSCodium.jsx';

const FileEditor = lazy(() => import('../editors/FileEditor.jsx'));
const MemoryEditor = lazy(() => import('../editors/MemoryEditor.jsx'));

const FILL = new Set(['file', 'chat', 'memory', 'webview', 'settings', 'vscodium']);

export default function EditorArea({ onNewProject }) {
  const wb = useWB();
  const [openMenu, menuEl] = useContextMenu();
  const [dragOver, setDragOver] = useState(null);
  const { tabs, active } = wb;
  const cur = tabs.find((t) => t.id === active);

  useEffect(() => {
    document.querySelector('.tabsbar .etab[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  const tabMenu = (t) => [
    { label: 'Close', kb: 'Ctrl+W', run: () => wb.closeEditor(t.id) },
    { label: 'Close Others', run: () => tabs.filter((x) => x.id !== t.id).forEach((x) => wb.closeEditor(x.id)) },
    { label: 'Close to the Right', run: () => tabs.slice(tabs.findIndex((x) => x.id === t.id) + 1).forEach((x) => wb.closeEditor(x.id)) },
    { label: 'Close All', run: () => wb.closeAll() },
    '-',
    ...(t.type === 'file'
      ? [
          { label: 'Copy Relative Path', run: () => navigator.clipboard.writeText(t.input.path) },
          { label: 'Add to AI Chat', run: () => wb.focusChat({ attach: t.input.path }) },
          { label: 'Reveal in File Explorer', run: () => api.post('/api/open', { app: 'explorer', path: `${wb.project?.dir}\\${t.input.path.replace(/\//g, '\\')}` }) },
          '-',
        ]
      : []),
    { label: t.preview ? 'Keep Open' : 'Pinned', disabled: !t.preview, run: () => wb.pinTab(t.id) },
  ];

  return (
    <div className="editor-area">
      {tabs.length > 0 && !window.mbDesktop?.native && (
        <div className="tabsbar" role="tablist" onDoubleClick={(e) => e.target === e.currentTarget && wb.runCommand('workbench.action.files.newFile')}>
          {tabs.map((t) => (
            <div
              key={t.id}
              className="etab"
              role="tab"
              aria-selected={t.id === active}
              title={t.type === 'file' ? t.input.path : t.title}
              onClick={() => wb.setActive(t.id)}
              onDoubleClick={() => wb.pinTab(t.id)}
              onMouseDown={(e) => e.button === 1 && (e.preventDefault(), wb.closeEditor(t.id))}
              onContextMenu={(e) => openMenu(e, tabMenu(t))}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/mindbase-tab', t.id)}
              onDragOver={(e) => (e.preventDefault(), setDragOver(t.id))}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => {
                setDragOver(null);
                const from = e.dataTransfer.getData('text/mindbase-tab');
                if (from) wb.moveTab(from, t.id);
              }}
              style={dragOver === t.id ? { boxShadow: 'inset 2px 0 0 var(--focus)' } : undefined}
            >
              {t.type === 'file' ? <FileIcon name={t.title} /> : <I name={t.icon} className="fi" style={t.type === 'chat' ? { color: 'var(--claude)' } : undefined} />}
              <span className={`title ${t.preview ? 'preview' : ''}`}>{t.title}</span>
              <button
                className={`close ${t.dirty ? 'dirty' : ''}`}
                aria-label={`Close ${t.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  wb.closeEditor(t.id);
                }}
              >
                {t.dirty && <I name="circle-filled" />}
                <I name="close" />
              </button>
            </div>
          ))}
        </div>
      )}
      {cur?.type === 'file' && <Breadcrumbs path={cur.input.path} project={wb.project} />}
      {tabs.length === 0 && (
        <div className="editor-body">
          <Watermark />
        </div>
      )}
      {tabs.map((t) => (
        <div key={t.id} className={`editor-body ${FILL.has(t.type) ? 'fill' : ''}`} style={t.id === active ? undefined : { display: 'none' }}>
          <Suspense fallback={<div className="pad muted">Loading…</div>}>
            <EditorFor tab={t} visible={t.id === active} onNewProject={onNewProject} />
          </Suspense>
        </div>
      ))}
      {menuEl}
    </div>
  );
}

function EditorFor({ tab, visible, onNewProject }) {
  const wb = useWB();
  const p = wb.project;
  const needs = (el) => (p ? el : <div className="pad muted">Open a project to use this editor.</div>);
  switch (tab.type) {
    case 'welcome':
      return <Welcome onNewProject={onNewProject} />;
    case 'file':
      return needs(<FileEditor key={p?.id} tab={tab} visible={visible} project={p} />);
    case 'chat':
      if (tab.input.quick) return wb.quickChat ? <ChatPanel project={wb.quickChat} where="editor" tab={tab} /> : null;
      return needs(<ChatPanel project={p} where="editor" tab={tab} />);
    case 'memory':
      return needs(<MemoryEditor project={p} tab={tab} />);
    case 'plan':
      return needs(<PlanView project={p} onAsk={() => wb.setLayout({ aux: true })} />);
    case 'projectExtensions':
      return needs(<ProjectExtensions project={p} onSaved={wb.reloadProject} onCatalog={() => wb.openEditor('catalog')} />);
    case 'catalog':
      return <Catalog embedded key={tab.input.request} initialTab={tab.input.section} />;
    case 'automations':
      return <Automations />;
    case 'vscodium':
      return needs(<VSCodium project={p} visible={visible} />);
    case 'settings':
      return <SettingsEditor tab={tab} />;
    case 'extension':
      return <ExtensionDetail id={tab.input.id} />;
    case 'doc':
      return <DocEditor name={tab.input.name} />;
    case 'webview':
      return <WebviewHost kind="editor" tabId={tab.id} ext={tab.input.ext} viewId={tab.input.editor} url={tab.input.url} input={tab.input.input || {}} visible={visible} />;
    default:
      return <div className="pad muted">Unknown editor: {tab.type}</div>;
  }
}

function Breadcrumbs({ path, project }) {
  const parts = path.split('/');
  return (
    <div className="breadcrumbs">
      <span>{project?.name}</span>
      {parts.map((p, i) => (
        <span key={i} className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
          <I name="chevron-right" />
          {i === parts.length - 1 && <FileIcon name={p} />}
          <span style={i === parts.length - 1 ? { color: 'var(--wb-fg)' } : undefined}>{p}</span>
        </span>
      ))}
    </div>
  );
}

function Watermark() {
  const K = ({ k }) => (
    <dd>
      {k.split('+').map((x) => (
        <kbd key={x}>{x}</kbd>
      ))}
    </dd>
  );
  return (
    <div className="editor-watermark">
      <img src="/favicon.svg" alt="" />
      <dl className="shortcuts">
        <dt>Show All Commands</dt>
        <K k="Ctrl+Shift+P" />
        <dt>Go to File</dt>
        <K k="Ctrl+P" />
        <dt>Focus AI Chat</dt>
        <K k="Ctrl+Alt+I" />
        <dt>New Chat</dt>
        <K k="Ctrl+Alt+N" />
        <dt>Toggle Terminal</dt>
        <K k="Ctrl+`" />
        <dt>Find in Files</dt>
        <K k="Ctrl+Shift+F" />
      </dl>
    </div>
  );
}
