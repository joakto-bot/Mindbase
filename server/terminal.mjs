// Integrated terminal: real shells through node-pty, one per terminal tab, streamed over a WebSocket.
// The shell keeps running when the window reloads; a reconnect replays the recent output.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';

let pty = null;
async function loadPty() {
  if (!pty) pty = await import('@lydell/node-pty');
  return pty;
}

const terms = new Map(); // id -> { proc, buffer, sockets:Set, title, cwd, projectId }
const MAX_BUFFER = 200_000;

export function listTerminals(projectId) {
  return [...terms.entries()].filter(([, t]) => !t.privateJob && (!projectId || t.projectId === projectId)).map(([id, t]) => ({ id, title: t.title, cwd: t.cwd, projectId: t.projectId, exited: t.exited }));
}

export async function createTerminal({ cwd, projectId, shell, job, cols = 100, rows = 30 }) {
  const { spawn } = await loadPty();
  const sh = shell || 'powershell.exe';
  const dir = cwd && existsSync(cwd) ? cwd : process.env.USERPROFILE || process.cwd();
  const env = { ...process.env, ...job?.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const proc = spawn(sh, job ? ['/d', '/c', job.command] : sh.toLowerCase().includes('powershell') || sh.toLowerCase().includes('pwsh') ? ['-NoLogo'] : [], { name: 'xterm-256color', cols, rows, cwd: dir, env, useConpty: true });
  const id = randomUUID();
  const t = { proc, privateJob: !!job, buffer: '', sockets: new Set(), title: sh.replace(/\.exe$/i, '').split(/[\\/]/).pop(), cwd: dir, projectId: projectId || null, exited: false };
  if (job) t.timer = setTimeout(() => killTerminal(id), 15 * 60_000).unref();
  proc.onData((d) => {
    t.buffer = (t.buffer + d).slice(-MAX_BUFFER);
    for (const ws of t.sockets) if (ws.readyState === 1) ws.send(d);
  });
  proc.onExit(({ exitCode }) => {
    t.exited = true;
    if (job) {
      clearTimeout(t.timer);
      t.timer = setTimeout(() => killTerminal(id), 60_000).unref();
    }
    const msg = `\r\n\x1b[90m[process exited with code ${exitCode}]\x1b[0m\r\n`;
    for (const ws of t.sockets) if (ws.readyState === 1) ws.send(msg);
  });
  terms.set(id, t);
  return { id, title: t.title, cwd: dir };
}

export function attach(id, ws) {
  const t = terms.get(id);
  if (!t) {
    ws.send('\r\n\x1b[90m[terminal not found]\x1b[0m\r\n');
    ws.close();
    return;
  }
  t.sockets.add(ws);
  if (t.buffer) ws.send(t.buffer);
  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (t.exited) return;
    if (m.t === 'input' && typeof m.data === 'string') t.proc.write(m.data);
    else if (m.t === 'resize' && m.cols > 0 && m.rows > 0) {
      try {
        t.proc.resize(Math.min(m.cols, 500), Math.min(m.rows, 200));
      } catch {
        // resizing an exited pty throws; ignore
      }
    }
  });
  ws.on('close', () => t.sockets.delete(ws));
}

export function killTerminal(id) {
  const t = terms.get(id);
  if (!t) return;
  try {
    clearTimeout(t.timer);
    if (!t.exited) t.proc.kill();
  } catch {
    // already gone
  }
  for (const ws of t.sockets) ws.close();
  terms.delete(id);
}

export function killAll() {
  for (const id of [...terms.keys()]) killTerminal(id);
}
