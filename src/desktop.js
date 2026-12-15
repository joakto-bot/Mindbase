import { applyThemeAttrs } from './lib/themes.js';

export async function connectDesktop() {
  if (window === top || !new URLSearchParams(location.search).has('workbench')) return;
  const { port1, port2 } = new MessageChannel();
  const pending = new Map(), listeners = new Set();
  let seq = 0;
  port1.onmessage = ({ data }) => {
    if (data.request) return listeners.forEach(fn => fn(data.request));
    const call = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) call.reject(new Error(data.error));
    else call.resolve(data.result);
  };
  top.postMessage('mindbase-connect', '*', [port2]);
  const invoke = (method, arg) => new Promise((resolve, reject) => {
    pending.set(++seq, { resolve, reject });
    port1.postMessage({ id: seq, method, arg });
  });
  const { projectId, theme } = await invoke('init');
  applyThemeAttrs(theme);
  if (projectId !== undefined) history.replaceState(null, '', '#p=' + encodeURIComponent(projectId || ''));
  window.mbDesktop = {
    isDesktop: true,
    ready: () => port1.postMessage({ method: 'ready' }),
    native: message => parent.postMessage(message, '*'),
    setProject: id => invoke('project', id),
    newWindow: id => invoke('new-window', id),
    setTitleBar() {},
    pickFolder: () => invoke('pick-folder'),
    reload: () => invoke('reload'),
    devtools: () => invoke('devtools'),
    quit: () => invoke('quit'),
    zoom: delta => invoke('zoom', delta),
    takeOpenRequest: () => invoke('take-open-request'),
    applyLoginItem: () => invoke('login-item'),
    onOpenRequest(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
