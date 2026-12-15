// Text editor for project files (Monaco), with save, dirty state, conflict detection, Markdown preview,
// image preview and "Ask AI" actions on the selection.
import { useEffect, useRef, useState } from 'react';
import monaco from './monaco.js';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I, langOf } from '../workbench/parts.jsx';
import { Markdown } from '../components/ui.jsx';

const IMG = /\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i;

export default function FileEditor({ tab, visible, project }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const currentWB = useRef(wb);
  currentWB.current = wb;
  const path = tab.input.path;
  const host = useRef(null);
  const ed = useRef(null);
  const model = useRef(null);
  const saved = useRef({ version: 0, mtime: 0 });
  const [info, setInfo] = useState(null); // { binary, tooLarge, size }
  const [err, setErr] = useState(null);
  const [selected, setSelected] = useState(false);
  const [preview, setPreview] = useState(false);
  const [previewText, setPreviewText] = useState('');
  const s = state.settings;
  const lang = langOf(path);
  const isImage = IMG.test(path);

  const setDirty = (dirty) => {
    if (dirty !== !!tab.dirty) wb.updateTab(tab.id, { dirty, ...(dirty ? { preview: false } : {}) });
  };

  const save = async (force = false) => {
    const m = model.current;
    if (!m) return;
    try {
      const r = await api.put(`/api/projects/${project.id}/file`, { path, text: m.getValue(), expectMtime: force ? undefined : saved.current.mtime });
      saved.current = { version: m.getAlternativeVersionId(), mtime: r.mtime };
      setDirty(false);
    } catch (e) {
      if (/changed on disk/.test(e.message)) {
        if (window.confirm(`${e.message}\n\nOK overwrites the file on disk with your version. Cancel keeps the file on disk unchanged.`)) return save(true);
      } else toast(e.message, 'error');
    }
  };

  const loadText = async (keepView) => {
    try {
      const r = await api.get(`/api/projects/${project.id}/file?path=${encodeURIComponent(path)}`);
      if (r.binary) {
        setInfo(r);
        return;
      }
      setInfo(null);
      const m = model.current;
      if (m && m.getValue() !== r.text) {
        const view = keepView ? ed.current?.saveViewState() : null;
        m.pushEditOperations([], [{ range: m.getFullModelRange(), text: r.text }], () => null);
        if (view) ed.current.restoreViewState(view);
      }
      saved.current = { version: m?.getAlternativeVersionId() || 0, mtime: r.mtime };
      setPreviewText(r.text);
      setDirty(false);
      return r;
    } catch (e) {
      setErr(e.message);
    }
  };

  // create the editor once
  useEffect(() => {
    if (isImage) {
      api.get(`/api/projects/${project.id}/file?path=${encodeURIComponent(path)}`).then(setInfo).catch((e) => setErr(e.message));
      return;
    }
    const uri = monaco.Uri.parse(`file:///${project.id}/${path}`);
    model.current = monaco.editor.getModel(uri) || monaco.editor.createModel('', lang, uri);
    const e = monaco.editor.create(host.current, {
      model: model.current,
      automaticLayout: true,
      fontSize: s['editor.fontSize'] || 14,
      fontFamily: "'Cascadia Code', Consolas, 'Courier New', monospace",
      fontLigatures: true,
      wordWrap: s['editor.wordWrap'] || 'off',
      minimap: { enabled: s['editor.minimap'] !== false },
      tabSize: s['editor.tabSize'] || 2,
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      cursorSmoothCaretAnimation: 'on',
      renderWhitespace: 'selection',
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: 'active' },
      stickyScroll: { enabled: true },
      padding: { top: 4 },
    });
    ed.current = e;
    loadText().then(() => {
      if (tab.input.line) reveal(tab.input.line, tab.input.col);
    });
    const sub1 = model.current.onDidChangeContent(() => {
      const dirty = model.current.getAlternativeVersionId() !== saved.current.version;
      setDirty(dirty);
      if (lang === 'markdown') setPreviewText(model.current.getValue());
    });
    const sub2 = e.onDidChangeCursorPosition((ev) => wb.setCursor({ line: ev.position.lineNumber, col: ev.position.column, language: lang, path }));
    e.onDidChangeCursorSelection(({ selection }) => setSelected(!selection.isEmpty()));
    const selectionText = () => {
      const sel = e.getSelection();
      const text = sel && !sel.isEmpty() ? model.current.getValueInRange(sel) : '';
      return { text, from: sel?.startLineNumber, to: sel?.endLineNumber };
    };
    e.addAction({
      id: 'mb.askClaude',
      label: 'AI: Ask About Selection',
      contextMenuGroupId: '0_claude',
      contextMenuOrder: 1,
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyA],
      run: () => {
        const { text, from, to } = selectionText();
        wb.setChatScope('project');
        wb.focusChat(text ? { mode: 'chat', selection: { path, from, to, text } } : { mode: 'chat', attach: path });
      },
    });
    e.addAction({
      id: 'mb.explain',
      label: 'AI: Explain This Code',
      contextMenuGroupId: '0_claude',
      contextMenuOrder: 2,
      run: () => {
        const { text, from, to } = selectionText();
        currentWB.current.sendToChat(text ? `Explain this code from ${path} (lines ${from}-${to}):\n\`\`\`${lang}\n${text}\n\`\`\`` : `Explain the file @${path}.`).catch((er) => toast(er.message, 'error'));
      },
    });
    e.addAction({
      id: 'mb.fix',
      label: 'AI: Fix or Improve This Code',
      contextMenuGroupId: '0_claude',
      contextMenuOrder: 3,
      run: () => {
        const { text, from, to } = selectionText();
        currentWB.current.sendToChat(text ? `In ${path}, lines ${from}-${to}, find bugs and improve this code. Edit the file directly:\n\`\`\`${lang}\n${text}\n\`\`\`` : `Review @${path} for bugs and fix them directly in the file.`).catch((er) => toast(er.message, 'error'));
      },
    });
    e.addAction({ id: 'mb.save', label: 'File: Save', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS], run: () => save() });
    return () => {
      sub1.dispose();
      sub2.dispose();
      e.dispose();
      model.current?.dispose();
    };
  }, [path, project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const reveal = (line, col = 1) => {
    const e = ed.current;
    if (!e) return;
    e.revealLineInCenter(line);
    e.setPosition({ lineNumber: line, column: col });
    e.focus();
  };

  // expose save/reveal to the workbench (Ctrl+S from the global keymap, search results)
  useEffect(() => {
    wb.editorApis.current.set(tab.id, { save: () => save(), reveal, focus: () => ed.current?.focus() });
  });

  // settings changes
  useEffect(() => {
    ed.current?.updateOptions({ fontSize: s['editor.fontSize'] || 14, wordWrap: s['editor.wordWrap'] || 'off', minimap: { enabled: s['editor.minimap'] !== false }, tabSize: s['editor.tabSize'] || 2 });
  }, [s['editor.fontSize'], s['editor.wordWrap'], s['editor.minimap'], s['editor.tabSize']]); // eslint-disable-line react-hooks/exhaustive-deps

  // auto save
  useEffect(() => {
    if (s['files.autoSave'] !== 'afterDelay' || !tab.dirty) return;
    const t = setTimeout(() => save(), 1000);
    return () => clearTimeout(t);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // changes on disk (AI editing the file, git pull)
  const ev = state.fsEvents[project.id];
  useEffect(() => {
    if (!ev || !ev.paths.includes(path)) return;
    if (isImage) {
      setInfo((i) => ({ ...i, v: Date.now() }));
      return;
    }
    if (!tab.dirty) loadText(true);
    else toast(`${path} changed on disk while you have unsaved changes. Save to overwrite, or close without saving to reload.`, 'warn');
  }, [ev?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (visible) {
      setTimeout(() => ed.current?.layout(), 0);
      wb.setCursor((c) => (c?.path === path ? c : { line: ed.current?.getPosition()?.lineNumber || 1, col: ed.current?.getPosition()?.column || 1, language: lang, path }));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="pad error-text">{err}</div>;
  if (isImage) {
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', background: 'repeating-conic-gradient(rgba(128,128,128,.12) 0 25%, transparent 0 50%) 0 0 / 16px 16px', overflow: 'auto' }}>
        <div style={{ display: 'grid', gap: 8, justifyItems: 'center', padding: 20 }}>
          <img src={`/raw/${project.id}/${encodeURI(path)}?v=${info?.v || info?.mtime || ''}`} alt={path} style={{ maxWidth: '100%', maxHeight: 'calc(100vh - 220px)', boxShadow: 'var(--shadow)' }} />
          {info && <span className="muted small-text">{(info.size / 1024).toFixed(1)} KB</span>}
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {selected && !info?.binary && (
        <div className="row" style={{ position: 'absolute', right: 24, bottom: 18, zIndex: 4 }}>
          <button className="btn small primary" onClick={() => ed.current.getAction('mb.askClaude').run()}>Ask AI</button>
          <button className="btn small" title="Send selection to AI for direct edits" onClick={() => ed.current.getAction('mb.fix').run()}>Fix with AI</button>
        </div>
      )}
      {info?.binary && (
        <div className="pad muted">
          {info.tooLarge ? 'The file is too large to open in the editor.' : 'The file is not displayed in the text editor because it is either binary or uses an unsupported text encoding.'}{' '}
          <button className="btn small" onClick={() => api.post('/api/open', { app: 'explorer', path: `${project.dir}\\${path.replace(/\//g, '\\')}` })}>
            Reveal in File Explorer
          </button>
        </div>
      )}
      {lang === 'markdown' && !info?.binary && (
        <div className="row" style={{ position: 'absolute', right: 18, top: 6, zIndex: 3 }}>
          <button className="icon-btn" title={preview ? 'Hide Preview' : 'Open Preview to the Side'} aria-pressed={preview} onClick={() => setPreview((v) => !v)}>
            <I name="open-preview" />
          </button>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: info?.binary ? 'none' : 'flex' }}>
        <div ref={host} style={{ flex: 1, minWidth: 0, height: '100%' }} />
        {preview && (
          <div className="selectable" style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: '16px 26px', borderLeft: '1px solid var(--wb-border)' }}>
            <Markdown text={previewText.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')} />
          </div>
        )}
      </div>
    </div>
  );
}
