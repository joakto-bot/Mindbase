// Bottom panel: integrated terminals (real shells via node-pty + xterm.js), Problems-style Claude activity,
// and panels contributed by extensions.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from './wb.jsx';
import { I, IconBtn } from './parts.jsx';
import WebviewHost from './Webview.jsx';
import { statusText } from '../views/ChatsView.jsx';

export default function BottomPanel() {
  const wb = useWB();
  const tab = wb.layout.panelTab || 'terminal';
  const tabs = [
    { id: 'terminal', title: 'Terminal' },
    { id: 'claude', title: 'Claude Activity' },
    ...wb.contrib.panels.map((p) => ({ id: p.key, title: p.title.toUpperCase(), ext: p })),
  ];
  const cur = tabs.find((t) => t.id === tab) || tabs[0];
  return (
    <>
      <div className="bpanel-head">
        {tabs.map((t) => (
          <button key={t.id} className="ptab" aria-selected={t.id === cur.id} onClick={() => wb.setLayout({ panelTab: t.id })}>
            {t.title.toUpperCase()}
          </button>
        ))}
        <span className="actions">
          {cur.id === 'terminal' && <IconBtn icon="add" title="New Terminal (Ctrl+Shift+`)" onClick={() => window.dispatchEvent(new CustomEvent('mb:new-terminal'))} />}
          <IconBtn icon="chevron-up" title="Maximize Panel Size" onClick={() => wb.setLayout((l) => ({ panelHeight: l.panelHeight > window.innerHeight * 0.6 ? 260 : Math.round(window.innerHeight * 0.7) }))} />
          <IconBtn icon="close" title="Hide Panel (Ctrl+J)" onClick={() => wb.setLayout({ panel: false })} />
        </span>
      </div>
      <div className="bpanel-body">
        <div style={{ display: cur.id === 'terminal' ? 'flex' : 'none', flex: 1, minWidth: 0, position: 'relative' }}>
          <Terminals visible={cur.id === 'terminal'} />
        </div>
        {cur.id === 'claude' && <ClaudeActivity />}
        {cur.ext && <WebviewHost key={cur.ext.key} kind="panel" ext={cur.ext.ext} viewId={cur.ext.id} url={cur.ext.url} />}
      </div>
    </>
  );
}

function Terminals({ visible }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const [list, setList] = useState([]);
  const [active, setActive] = useState(null);
  const pid = wb.projectId;

  const refresh = useCallback(async () => {
    const r = await api.get(`/api/terminals${pid ? `?project=${pid}` : ''}`).catch(() => []);
    setList(r);
    return r;
  }, [pid]);
  const create = useCallback(async () => {
    try {
      const t = await api.post('/api/terminals', { projectId: pid, shell: state.settings['terminal.shell'] });
      await refresh();
      setActive(t.id);
    } catch (e) {
      toast(`Could not start the terminal: ${e.message}`, 'error');
    }
  }, [pid, refresh, state.settings, toast]);

  useEffect(() => {
    refresh().then((r) => {
      if (r.length) setActive((a) => (r.some((t) => t.id === a) ? a : r[0].id));
      else if (visible) create();
    });
  }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (visible && list.length === 0) create();
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => create();
    window.addEventListener('mb:new-terminal', on);
    return () => window.removeEventListener('mb:new-terminal', on);
  }, [create]);

  const kill = async (id) => {
    await api.del(`/api/terminals/${id}`).catch(() => {});
    const r = await refresh();
    setActive(r[0]?.id || null);
  };

  return (
    <>
      <div style={{ flex: 1, minWidth: 0, position: 'relative', display: 'flex' }}>
        {list.map((t) => (
          <XTerm key={t.id} id={t.id} visible={visible && t.id === active} />
        ))}
        {list.length === 0 && <div className="pad muted">No terminal. Press + to start one.</div>}
      </div>
      {list.length > 1 && (
        <div className="term-list">
          {list.map((t, i) => (
            <div key={t.id} className="trow" aria-selected={t.id === active} onClick={() => setActive(t.id)} style={{ paddingLeft: 8 }}>
              <I name="terminal" className="fi" />
              <span className="label">
                {i + 1}: {t.title}
              </span>
              <span className="end">
                <button className="icon-btn" title="Kill Terminal" onClick={(e) => (e.stopPropagation(), kill(t.id))}>
                  <I name="trash" />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      {list.length === 1 && (
        <div style={{ position: 'absolute', right: 70, top: 4 }}>
          <IconBtn icon="trash" title="Kill Terminal" onClick={() => kill(list[0].id)} />
        </div>
      )}
    </>
  );
}

function XTerm({ id, visible }) {
  const { state } = useStore();
  const host = useRef(null);
  const term = useRef(null);
  const fit = useRef(null);
  const ws = useRef(null);

  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    const light = document.documentElement.dataset.theme === 'light';
    const t = new Terminal({
      fontFamily: "'Cascadia Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: state.settings['terminal.fontSize'] || 13,
      cursorBlink: true,
      allowProposedApi: true,
      scrollback: 5000,
      theme: {
        background: cs.getPropertyValue('--wb-panel').trim() || (light ? '#f8f8f8' : '#181818'),
        foreground: light ? '#3b3b3b' : '#cccccc',
        cursor: light ? '#005fb8' : '#cccccc',
        selectionBackground: light ? '#add6ff' : '#264f78',
      },
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current);
    term.current = t;
    fit.current = f;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/pty?id=${encodeURIComponent(id)}`);
    ws.current = sock;
    sock.onmessage = (e) => t.write(typeof e.data === 'string' ? e.data : '');
    sock.onopen = () => {
      try {
        f.fit();
      } catch {}
      sock.send(JSON.stringify({ t: 'resize', cols: t.cols, rows: t.rows }));
    };
    const d1 = t.onData((data) => sock.readyState === 1 && sock.send(JSON.stringify({ t: 'input', data })));
    const d2 = t.onResize(({ cols, rows }) => sock.readyState === 1 && sock.send(JSON.stringify({ t: 'resize', cols, rows })));
    // Ctrl+C copies when there is a selection, Ctrl+V pastes (like the VS Code terminal on Windows)
    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true;
      if (e.ctrlKey && e.key === 'c' && t.hasSelection()) {
        navigator.clipboard.writeText(t.getSelection());
        t.clearSelection();
        return false;
      }
      if (e.ctrlKey && e.key === 'v') {
        navigator.clipboard.readText().then((x) => sock.readyState === 1 && sock.send(JSON.stringify({ t: 'input', data: x })));
        return false;
      }
      // let workbench shortcuts through
      if (e.ctrlKey && (e.key === '`' || e.key === 'j' || e.key === 'b' || e.key === 'p' || (e.shiftKey && e.key.toLowerCase() === 'p'))) return false;
      return true;
    });
    const ro = new ResizeObserver(() => {
      if (host.current?.offsetParent) {
        try {
          f.fit();
        } catch {}
      }
    });
    ro.observe(host.current);
    return () => {
      ro.disconnect();
      d1.dispose();
      d2.dispose();
      sock.close();
      t.dispose();
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (visible) {
      setTimeout(() => {
        try {
          fit.current?.fit();
        } catch {}
        term.current?.focus();
      }, 30);
    }
  }, [visible]);
  useEffect(() => {
    if (term.current) term.current.options.fontSize = state.settings['terminal.fontSize'] || 13;
  }, [state.settings['terminal.fontSize']]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="term-host" style={{ display: visible ? 'block' : 'none' }} />;
}

function ClaudeActivity() {
  const { state } = useStore();
  const wb = useWB();
  const list = (state.sessions[wb.projectId] || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!wb.projectId) return <div className="pad muted">Open a project to see Claude sessions.</div>;
  return (
    <div className="output-log">
      {list.length === 0 && <div className="muted">No Claude sessions in this project yet.</div>}
      {list.map((s) => (
        <div key={s.key} className="row" style={{ gap: 8, cursor: 'pointer', padding: '2px 0' }} onClick={() => (wb.setChatKey(s.key), wb.setLayout({ aux: true }))}>
          <span className={`dot ${s.status === 'running' ? 'running' : s.status === 'permission' ? 'permission' : ''}`} />
          <span style={{ color: 'var(--wb-fg-strong)' }}>{s.title}</span>
          <span className="muted">{statusText(s)}</span>
          {s.model && <span className="muted">· {s.model}</span>}
          {s.usage?.costUsd > 0 && <span className="muted">· ${s.usage.costUsd.toFixed(3)} API-equivalent</span>}
          {s.lastError && <span className="error-text">· {s.lastError}</span>}
        </div>
      ))}
    </div>
  );
}
