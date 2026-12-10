// REST + WebSocket client for the Mindbase server.
async function req(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `${r.status} ${r.statusText}`);
  return data;
}

export const api = {
  get: (u) => req('GET', u),
  post: (u, b = {}) => req('POST', u, b),
  put: (u, b = {}) => req('PUT', u, b),
  del: (u) => req('DELETE', u),
};

const listeners = new Set();
let socket = null;
let retry = 0;

export function onServerEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function connect(onStatus) {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  socket = new WebSocket(url);
  socket.onopen = () => {
    retry = 0;
    onStatus?.(true);
  };
  socket.onmessage = (e) => {
    let msg;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    for (const fn of listeners) fn(msg);
  };
  socket.onclose = () => {
    onStatus?.(false);
    retry = Math.min(retry + 1, 6);
    setTimeout(() => connect(onStatus), 500 * retry);
  };
}
