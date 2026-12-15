import { mergeTranscript } from '../chat/drafts.mjs';
// App-wide state fed by the server WebSocket: projects, AI sessions with live transcripts and streaming
// drafts, memory and file change counters, settings, extensions and notifications.
import { createContext, useContext, useEffect, useReducer, useCallback, useRef } from 'react';
import { api, connect, onServerEvent } from './api.js';

const Ctx = createContext(null);

const initial = {
  connected: false,
  connectionVersion: 0,
  loaded: false,
  projects: [],
  apps: {},
  limits: null,
  settings: { theme: document.documentElement.dataset.style || document.documentElement.dataset.theme || 'dark' },
  desktop: !!window.mbDesktop,
  version: '',
  sessions: {}, // projectId -> meta[]
  transcripts: {}, // key -> items[]
  drafts: {}, // key -> { msgId, text, thinking }
  early: {}, // key -> items received before the transcript was loaded
  memoryVersion: {}, // projectId -> counter
  fsEvents: {}, // projectId -> { n, paths }
  projectVersion: {}, // projectId -> counter (config changed)
  extVersion: 0,
  providersVersion: 0,
  gitVersion: {},
  explanations: {},
  toasts: [],
  transient: {}, // key -> text (API retries)
};

function upsertSession(list = [], meta) {
  const i = list.findIndex((s) => s.key === meta.key);
  if (i < 0) return [meta, ...list];
  const next = list.slice();
  next[i] = { ...next[i], ...meta };
  return next;
}
const bump = (obj, k) => ({ ...obj, [k]: (obj[k] || 0) + 1 });

function reducer(state, a) {
  switch (a.type) {
    case 'connected':
      if (!a.value) return { ...state, connected: false };
      // After a gap, fetch durable history again and discard partial streams.
      return { ...state, connected: true, connectionVersion: state.connectionVersion + 1,
        ...(state.connectionVersion ? { transcripts: {}, early: {}, drafts: {}, transient: {} } : {}) };
    case 'state':
      return { ...state, loaded: true, projects: a.projects, limits: a.limits ?? state.limits, accountLimits: a.accountLimits ?? state.accountLimits, apps: a.apps || state.apps, home: a.home || state.home, settings: a.settings || state.settings, version: a.version || state.version };
    case 'settings':
      return { ...state, settings: a.settings };
    case 'sessions':
      return { ...state, sessions: { ...state.sessions, [a.projectId]: a.list } };
    case 'session': {
      const pid = a.session.projectId;
      return { ...state, sessions: { ...state.sessions, [pid]: upsertSession(state.sessions[pid], a.session) } };
    }
    case 'transcript': {
      // Merge items that arrived over the socket while the transcript was loading.
      if (state.transcripts[a.key]) return state;
      const early = state.early[a.key] || [];
      const early2 = { ...state.early };
      delete early2[a.key];
      return { ...state, early: early2, transcripts: { ...state.transcripts, [a.key]: mergeTranscript(a.items, early) } };
    }
    case 'item': {
      const cur = state.transcripts[a.key];
      const drafts = { ...state.drafts };
      if (a.item.kind === 'assistant' && !a.item.parent) delete drafts[a.key];
      const transient = { ...state.transient };
      delete transient[a.key];
      if (!cur) return { ...state, drafts, transient, early: { ...state.early, [a.key]: [...(state.early[a.key] || []), a.item] } };
      // the same id again is an update of that item (a Multi plan that was started or cancelled)
      if (cur.some((x) => x.id === a.item.id)) return a.update ? { ...state, transcripts: { ...state.transcripts, [a.key]: cur.map((x) => (x.id === a.item.id ? a.item : x)) } } : state;
      return { ...state, drafts, transient, transcripts: { ...state.transcripts, [a.key]: [...cur, a.item] } };
    }
    case 'delta': {
      const d = state.drafts[a.key];
      const base = d && d.msgId === a.msgId ? d : { msgId: a.msgId, text: '', thinking: '' };
      const next = a.kind === 'text' ? { ...base, text: base.text + a.text } : { ...base, thinking: base.thinking + a.text };
      return { ...state, drafts: { ...state.drafts, [a.key]: next } };
    }
    case 'transient':
      return { ...state, transient: { ...state.transient, [a.key]: a.text } };
    case 'limits':
      return { ...state, limits: a.limits };
    case 'accountLimits':
      return { ...state, accountLimits: a.accountLimits };
    case 'memory':
      return { ...state, memoryVersion: bump(state.memoryVersion, a.projectId) };
    case 'fs':
      return { ...state, fsEvents: { ...state.fsEvents, [a.projectId]: { n: (state.fsEvents[a.projectId]?.n || 0) + 1, paths: a.paths } } };
    case 'project':
      return { ...state, projectVersion: bump(state.projectVersion, a.projectId) };
    case 'git':
      return { ...state, gitVersion: bump(state.gitVersion, a.projectId) };
    case 'extensions':
      return { ...state, extVersion: state.extVersion + 1 };
    case 'providers':
      return { ...state, providersVersion: state.providersVersion + 1 };
    case 'explanations':
      return { ...state, explanations: { ...state.explanations, ...a.map } };
    case 'toast':
      return { ...state, toasts: [...state.toasts.filter((t) => t.text !== a.toast.text), a.toast].slice(-4) };
    case 'untoast':
      return { ...state, toasts: state.toasts.filter((t) => t.id !== a.id) };
    default:
      return state;
  }
}

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const stateRef = useRef(state);
  stateRef.current = state;

  const refresh = useCallback(async () => {
    const s = await api.get('/api/state');
    dispatch({ type: 'state', ...s });
    return s;
  }, []);

  const toast = useCallback((text, tone = 'info', opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    dispatch({ type: 'toast', toast: { id, text: String(text), tone, actions: opts.actions } });
    setTimeout(() => dispatch({ type: 'untoast', id }), opts.sticky ? 60000 : tone === 'error' ? 8000 : 4000);
  }, []);

  const saveSettings = useCallback(async (patch) => {
    dispatch({ type: 'settings', settings: { ...stateRef.current.settings, ...patch } });
    const s = await api.put('/api/settings', patch);
    dispatch({ type: 'settings', settings: s });
    return s;
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
    api.get('/api/explanations').then((map) => dispatch({ type: 'explanations', map })).catch(() => {});
    const disconnect = connect((v) => {
      dispatch({ type: 'connected', value: v });
      if (v) refresh().catch(() => {});
    });
    const unsubscribe = onServerEvent((m) => {
      if (m.t === 'session') dispatch({ type: 'session', session: m.session });
      else if (m.t === 'item') dispatch({ type: 'item', key: m.key, item: m.item, update: !!m.update });
      else if (m.t === 'delta') dispatch({ type: 'delta', ...m });
      else if (m.t === 'transient') dispatch({ type: 'transient', key: m.key, text: m.text });
      else if (m.t === 'limits') dispatch({ type: 'limits', limits: m.limits });
      else if (m.t === 'accountLimits') dispatch({ type: 'accountLimits', accountLimits: m.accountLimits });
      else if (m.t === 'openChat') window.dispatchEvent(new CustomEvent('mb-open-chat', { detail: { projectId: m.projectId, key: m.key } }));
      else if (m.t === 'memory') dispatch({ type: 'memory', projectId: m.projectId });
      else if (m.t === 'fs') dispatch({ type: 'fs', projectId: m.projectId, paths: m.paths });
      else if (m.t === 'projects') refresh().catch(() => {});
      else if (m.t === 'project') dispatch({ type: 'project', projectId: m.projectId });
      else if (m.t === 'git') dispatch({ type: 'git', projectId: m.projectId });
      else if (m.t === 'extensions') dispatch({ type: 'extensions' });
      else if (m.t === 'providers') dispatch({ type: 'providers' });
      else if (m.t === 'settings') dispatch({ type: 'settings', settings: m.settings });
      else if (m.t === 'vscodium') window.dispatchEvent(new CustomEvent('mb-vscodium', { detail: m.status }));
      else if (m.t === 'notify') toast(`${m.title}${m.body ? `: ${m.body.slice(0, 160)}` : ''}`, 'info', { sticky: true });
    });
    return () => { unsubscribe(); disconnect(); };
  }, [refresh, toast]);

  return <Ctx.Provider value={{ state, dispatch, refresh, toast, saveSettings }}>{children}</Ctx.Provider>;
}

export function useStore() {
  return useContext(Ctx);
}
