// Hosts an extension page (side bar view, editor or panel) in a sandboxed iframe and answers the calls of
// /ext-api/mindbase.js. The frame has no same-origin access: everything goes through this bridge, scoped to
// the open project.
import { useEffect, useRef } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from './wb.jsx';

const THEME_VARS = [
  '--wb-bg', '--wb-side', '--wb-panel', '--wb-editor', '--wb-input', '--wb-border', '--wb-fg', '--wb-fg-strong', '--wb-muted', '--wb-faint',
  '--wb-hover', '--wb-active', '--wb-input-border', '--wb-link', '--wb-btn2', '--wb-btn2-hover', '--wb-select', '--wb-widget', '--accent', '--accent-fg', '--accent-hover', '--focus', '--claude', '--claude-soft',
  '--s-good', '--s-warn', '--s-bad', '--font', '--mono', '--shadow',
];
export function themeVars() {
  const cs = getComputedStyle(document.documentElement);
  const vars = {};
  for (const k of THEME_VARS) vars[k] = cs.getPropertyValue(k).trim();
  return { name: document.documentElement.dataset.theme || 'dark', vars };
}

export default function WebviewHost({ kind, ext, viewId, url, input = {}, tabId, visible = true }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const frame = useRef(null);
  const wbRef = useRef(wb);
  wbRef.current = wb;
  const inputRef = useRef(input);
  inputRef.current = input;
  const p = wb.project;
  const stateKey = `mb-extstate:${ext}:${viewId}:${p?.id || 'none'}${input.path ? `:${input.path}` : ''}`;

  const post = (m) => frame.current?.contentWindow?.postMessage({ mb: 1, ...m }, '*');
  const sendInit = () =>
    post({
      type: 'init',
      ctx: {
        kind,
        extension: ext,
        view: viewId,
        input: inputRef.current,
        project: wbRef.current.project ? publicProject(wbRef.current.project) : null,
        theme: themeVars(),
      },
    });

  useEffect(() => {
    const onMsg = async (e) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data;
      if (!m || m.mb !== 1) return;
      if (m.type === 'hello') return sendInit();
      if (m.type !== 'request') return;
      try {
        const result = await handle(m.method, m.params || {});
        post({ type: 'response', id: m.id, result: result ?? null });
      } catch (err) {
        post({ type: 'response', id: m.id, error: err.message || String(err) });
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // keep pages in step with theme, project and input changes
  useEffect(() => {
    const obs = new MutationObserver(() => post({ type: 'event', name: 'theme', data: themeVars() }));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-style'] });
    return () => obs.disconnect();
  }, []);
  useEffect(() => post({ type: 'event', name: 'project', data: p ? publicProject(p) : null }), [p]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => post({ type: 'event', name: 'input', data: input }), [JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  const ev = state.fsEvents[p?.id];
  useEffect(() => {
    if (ev) post({ type: 'event', name: 'files', data: { paths: ev.paths } });
  }, [ev?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (p) post({ type: 'event', name: 'memory', data: {} });
  }, [state.memoryVersion[p?.id]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (visible) post({ type: 'event', name: 'visible', data: {} });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ctrl+S on a webview editor tab asks the page to save
  useEffect(() => {
    if (!tabId) return;
    wb.editorApis.current.set(tabId, { save: () => post({ type: 'event', name: 'save', data: {} }), focus: () => frame.current?.focus() });
  });

  async function handle(method, a) {
    const w = wbRef.current;
    const need = () => {
      if (!w.projectId) throw new Error('No project is open');
      return w.projectId;
    };
    const P = () => `/api/projects/${need()}`;
    switch (method) {
      case 'project.get':
        return w.project ? publicProject(w.project) : null;
      case 'project.useExtension': {
        // turn another Mindbase extension on in this project (e.g. the Designer offering UI Quality), after asking
        const id = String(a.id || '');
        const cur = w.project?.config?.extensions || [];
        if (cur.includes(id)) return true;
        if (!window.confirm(`The extension "${ext}" wants to turn on "${id}" in this project. Allow?`)) throw new Error('Cancelled by the user');
        await api.put(`${P()}/config`, { extensions: [...cur, id] });
        await w.reloadProject?.();
        return true;
      }
      case 'fs.read': {
        const r = await api.get(`${P()}/file?path=${encodeURIComponent(a.path)}`);
        if (r.binary) throw new Error(`${a.path} is not a text file`);
        return r.text;
      }
      case 'fs.write':
        return api.put(`${P()}/file`, { path: a.path, text: String(a.text ?? '') });
      case 'fs.list':
        return api.get(`${P()}/files?dir=${encodeURIComponent(a.dir || '')}`);
      case 'fs.files':
        return api.get(`${P()}/filelist`);
      case 'fs.mkdir':
        return api.post(`${P()}/fs`, { op: 'mkdir', path: a.path });
      case 'fs.delete':
        if (!window.confirm(`The extension "${ext}" wants to delete ${a.path}. Allow?`)) throw new Error('Cancelled by the user');
        return api.post(`${P()}/fs`, { op: 'delete', path: a.path });
      case 'fs.rename':
        return api.post(`${P()}/fs`, { op: 'rename', path: a.path, to: a.to });
      case 'fs.url':
        return `${location.origin}/raw/${need()}/${encodeURI(a.path)}`;
      case 'memory.search':
        return api.get(`${P()}/memory/search?q=${encodeURIComponent(a.q || '')}`);
      case 'memory.brief':
        return api.get(`${P()}/memory/brief?q=${encodeURIComponent(a.q || '')}`);
      case 'memory.write':
        return api.post(`${P()}/memory/note`, a);
      case 'memory.graph':
        return api.get(`${P()}/memory`);
      case 'plan.get':
        return api.get(`${P()}/plan`);
      case 'chat.send':
        need();
        return w.sendToChat(String(a.text || ''), { mode: a.mode, modeOptions: a.modeOptions, newChat: a.newChat }).then((s) => ({ key: s.key }));
      case 'chat.open':
        return w.focusChat(a.text ? { text: a.text } : undefined);
      case 'editor.open':
        return w.openFile(a.path, { line: a.line, asText: a.asText }), true;
      case 'editor.openEditor':
        return w.openExtEditor(ext, a.editor, a.input || {}, a.title), true;
      case 'editor.setTitle':
        if (tabId) w.updateTab(tabId, { title: String(a.title || '').slice(0, 80) });
        return true;
      case 'editor.setDirty':
        if (tabId) w.updateTab(tabId, { dirty: !!a.dirty, ...(a.dirty ? { preview: false } : {}) });
        return true;
      case 'ui.notify':
        return toast(String(a.text || ''), ['info', 'good', 'warn', 'error'].includes(a.tone) ? a.tone : 'info'), true;
      case 'ui.pick': {
        const items = (a.items || []).map((x, i) => (typeof x === 'string' ? { id: x, label: x } : { id: x.id ?? i, label: x.label, description: x.description, detail: x.detail, icon: x.icon }));
        const r = await w.pick(items, { placeholder: a.placeholder });
        return r ? r.id : null;
      }
      case 'ui.prompt':
        return w.prompt({ prompt: a.prompt, placeholder: a.placeholder, value: a.value });
      case 'ui.confirm':
        return window.confirm(String(a.text || 'Are you sure?'));
      case 'commands.execute':
        return w.runCommand(a.id, ...(a.args || []));
      case 'state.get':
        return JSON.parse(localStorage.getItem(stateKey) || 'null');
      case 'state.set':
        localStorage.setItem(stateKey, JSON.stringify(a.value ?? null));
        return true;
      default:
        throw new Error(`Unknown method ${method}`);
    }
  }

  if (!url) return <div className="pad muted">This extension view has no page.</div>;
  return (
    <iframe
      ref={frame}
      className="webview"
      title={`${ext} ${viewId}`}
      src={url}
      sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
      allow="clipboard-write"
      onLoad={sendInit}
    />
  );
}

function publicProject(p) {
  return { id: p.id, name: p.name, dir: p.dir, mainGoal: p.mainGoal, goals: p.goals, progress: p.progress, extensions: p.config?.extensions || [] };
}
