// UI screenshots for the UI Quality extension. A chat's ui_screenshot tool posts here; the desktop app renders the
// page in an offscreen Chromium window (electron/capture.mjs) and returns the images and an in-page audit.
// Only local pages are allowed: a dev server on localhost / 127.0.0.1 / [::1] (not Mindbase itself) or an HTML file
// inside a registered project folder.
import { existsSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute, join, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { listProjects, httpError } from './projects.mjs';

const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?(?:[/?#]\S*)?$/i;
let captureFn = null;
let selfPort = 0;
let queue = Promise.resolve();

export function setCapture(fn) {
  captureFn = fn;
}
export function setSelfPort(port) {
  selfPort = Number(port) || 0;
}

const inside = (dir, p) => {
  const r = relative(dir, p);
  return r === '' || (!r.startsWith('..') && !isAbsolute(r));
};

// The URL to render for a target: a local http(s) URL as is, or a file inside the project (a folder means its
// index.html). Throws a 400 for anything else.
export function resolveTarget(dir, target, ownPort = selfPort) {
  const t = String(target || '').trim();
  if (!t) throw httpError(400, 'Give a target: http://localhost:PORT/… or an HTML file in the project.');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) {
    const m = LOCAL_URL.exec(t);
    if (!m) throw httpError(400, 'Only local pages can be captured: http://localhost:PORT/…, http://127.0.0.1:PORT/… or a project file.');
    const port = Number(m[2] || (t.toLowerCase().startsWith('https') ? 443 : 80));
    if (ownPort && port === ownPort) throw httpError(400, 'That is Mindbase itself. Give the URL of the project’s dev server.');
    return t;
  }
  let file = resolve(dir, t.replace(/^file:\/*/i, ''));
  if (!inside(dir, file)) throw httpError(400, 'The file must be inside the project folder.');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) throw httpError(404, `No such file: ${relative(dir, file) || t}`);
  if (!['.html', '.htm', '.svg'].includes(extname(file).toLowerCase())) throw httpError(400, 'Give an .html file, or the dev server URL for app source files.');
  return pathToFileURL(file).href;
}

export function normalizeOptions({ widths, screen, full } = {}) {
  let w = (Array.isArray(widths) ? widths : [390, 1280]).map(Number).filter((x) => Number.isFinite(x));
  w = [...new Set(w.map((x) => Math.round(Math.min(2560, Math.max(320, x)))))].slice(0, 4);
  if (!w.length) w = [390, 1280];
  return { widths: w, screen: Math.max(0, Math.min(20, Math.floor(Number(screen) || 0))), full: !!full };
}

const sameDir = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

export async function shoot(body = {}) {
  if (!captureFn) throw httpError(501, 'Screenshots need the Mindbase desktop app (the server runs without it).');
  const dir = resolve(String(body.dir || ''));
  if (!listProjects().some((p) => sameDir(resolve(p.dir), dir))) throw httpError(403, 'Not a Mindbase project folder.');
  const url = resolveTarget(dir, body.target);
  const opts = normalizeOptions(body);
  // one capture at a time: each opens its own offscreen window
  const run = queue.then(() => captureFn({ url, root: dir, ...opts }));
  queue = run.catch(() => {});
  return run;
}
