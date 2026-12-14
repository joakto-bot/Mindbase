// Offscreen page capture for the UI Quality extension (server/uishot.mjs validates the target first).
// Renders the page in a sandboxed offscreen window with its own in-memory session, at each width: turns animations
// off (so reveals show their final state), scrolls through once to trigger lazy content, runs an audit in the page
// and captures one screenful (or the whole page, scaled down).
import { BrowserWindow, session } from 'electron';
import { fileURLToPath } from 'node:url';
import { relative, isAbsolute, extname } from 'node:path';
import { readFile } from 'node:fs/promises';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const heightFor = (w) => (w <= 480 ? 844 : w <= 1024 ? 1024 : 800);
const LOCAL = /^(https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#]|$)|file:)/i;
const MAX_FULL = 5000;
const MAX_EDGE = 1800; // long edge of a returned image; larger ones are scaled down
const PARTITION = 'mindbase-ui-shots'; // no "persist:" prefix: in memory only

// Sessions other than the default one have no file: handler. Ours serves files from the project folder of the
// current capture and nothing else, so a captured page cannot read the rest of the disk.
let fileRoot = null;
const MIME = { '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm' };
function shotSession() {
  const ses = session.fromPartition(PARTITION);
  // registered again for every capture: the in-memory session drops it once its last window is gone
  // (isProtocolHandled('file') cannot tell, it is true for the built-in handler that fails here)
  try {
    ses.protocol.unhandle('file');
  } catch {
    // nothing registered yet
  }
  {
    ses.protocol.handle('file', (req) => {
      let p = '';
      try {
        p = fileURLToPath(req.url);
      } catch {
        return new Response('Bad file URL', { status: 400 });
      }
      const r = fileRoot ? relative(fileRoot, p) : '..';
      if (r.startsWith('..') || isAbsolute(r)) return new Response('Outside the project folder', { status: 403 });
      return readFile(p).then(
        (buf) => new Response(buf, { headers: { 'content-type': MIME[extname(p).toLowerCase()] || 'application/octet-stream' } }),
        () => new Response('Not found', { status: 404 }),
      );
    });
  }
  return ses;
}

const NO_MOTION = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;animation-timeline:auto!important;transition:none!important;scroll-behavior:auto!important;caret-color:transparent!important}';

// Runs in the page. Returns plain JSON.
const AUDIT = `(() => {
  const W = innerWidth;
  const de = document.documentElement;
  const body = document.body || de;
  const sw = Math.max(de.scrollWidth, body.scrollWidth);
  const sel = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) return s + '#' + el.id;
    const c = [...el.classList].filter((x) => x.length < 30).slice(0, 2);
    return c.length ? s + '.' + c.join('.') : s;
  };
  const wide = [];
  if (sw > W + 1)
    for (const el of body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > W + 1 && getComputedStyle(el).position !== 'fixed' && !wide.includes(sel(el))) wide.push(sel(el));
      if (wide.length >= 4) break;
    }
  // any CSS colour -> rgba, via a canvas (handles rgb, hsl, oklch, color())
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (c) => {
    if (cache.has(c)) return cache.get(c);
    let v = null;
    if (c && c !== 'transparent') {
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = '#000';
      cx.fillStyle = c;
      cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      v = [d[0], d[1], d[2], d[3] / 255];
    }
    cache.set(c, v);
    return v;
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
  // the solid colour behind an element; null when an image or gradient is behind it (contrast unknown)
  const behind = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      const c = rgba(cs.backgroundColor);
      if (c && c[3] > 0) {
        layers.push(c);
        if (c[3] >= 0.99) break;
      }
    }
    let base = [255, 255, 255];
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const lum = (c) => {
    const [r, g, b] = c.map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const low = [];
  const fonts = new Map();
  const seen = new Set();
  const tw = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  let n = 0;
  while (tw.nextNode() && n < 2500) {
    const t = tw.currentNode;
    const text = t.textContent.replace(/\\s+/g, ' ').trim();
    const el = t.parentElement;
    if (!el || text.length < 2 || seen.has(el)) continue;
    seen.add(el);
    n++;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.1) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    fonts.set(fam, (fonts.get(fam) || 0) + text.length);
    if (low.length >= 8 || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName)) continue;
    const fg = rgba(cs.color);
    const bg = behind(el);
    if (!fg || !bg) continue;
    const f = over(fg, bg);
    const a = lum(f);
    const b = lum(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) low.push({ text: text.slice(0, 40), ratio: Math.floor(ratio * 10) / 10, fg: hex(f), bg: hex(bg), need: need + ':1' });
  }
  const total = [...fonts.values()].reduce((x, y) => x + y, 0) || 1;
  const fontList = [...fonts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => k + ' ' + Math.round((v / total) * 100) + '%');
  const small = [];
  if (W <= 480)
    for (const el of body.querySelectorAll('a[href],button,[role=button],input[type=checkbox],input[type=radio],select')) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (el.tagName === 'A' && el.closest('p,li,td,blockquote')) continue; // links inside running text
      if (r.width < 44 || r.height < 44) small.push(sel(el) + (el.textContent.trim() ? ' “' + el.textContent.trim().slice(0, 20) + '”' : '') + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
      if (small.length >= 6) break;
    }
  const anims = new Map();
  for (const el of body.querySelectorAll('*')) {
    const a = getComputedStyle(el).animationName;
    if (a && a !== 'none') anims.set(a, (anims.get(a) || 0) + 1);
  }
  const top = [...anims.entries()].sort((x, y) => y[1] - x[1])[0];
  return {
    width: W,
    scrollWidth: sw,
    overflowX: sw > W + 1,
    wide,
    lowContrast: low,
    fonts: fontList,
    smallTargets: small,
    imgNoAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).length,
    sameReveal: top && top[1] >= 4 ? { name: top[0], count: top[1] } : null,
    scrollHeight: Math.max(de.scrollHeight, body.scrollHeight),
    title: document.title,
  };
})()`;

// Scroll through the page once so lazy images and scroll-triggered reveals run, then back to the top.
const SCROLL_THROUGH = `(async () => {
  const h = Math.min(document.documentElement.scrollHeight, ${MAX_FULL * 2});
  for (let y = 0; y < h; y += Math.max(200, innerHeight * 0.8)) {
    scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 50));
  }
  scrollTo(0, 0);
  if (document.fonts) await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 200));
  return 1;
})()`;

function timeout(p, ms, msg) {
  let t;
  return Promise.race([p, new Promise((_, rej) => (t = setTimeout(() => rej(new Error(msg)), ms)))]).finally(() => clearTimeout(t));
}

export async function capture({ url, root = null, widths, screen = 0, full = false }) {
  fileRoot = root;
  const ses = shotSession();
  const errors = [];
  const note = (s) => errors.length < 30 && !errors.includes(s) && errors.push(s);
  ses.webRequest.onCompleted((d) => d.statusCode >= 400 && note(`HTTP ${d.statusCode} ${d.url.slice(0, 200)}`));
  ses.webRequest.onErrorOccurred((d) => !/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/.test(d.error) && note(`${d.error} ${d.url.slice(0, 200)}`));
  const win = new BrowserWindow({
    show: false,
    width: widths[0],
    height: heightFor(widths[0]),
    useContentSize: true,
    webPreferences: { offscreen: true, session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e, u) => {
    if (!LOCAL.test(u)) e.preventDefault();
  });
  // one parameter: Electron 35+ passes the level and message on the event (the old extra arguments are deprecated)
  wc.on('console-message', (e) => e.level === 'error' && note(`console: ${String(e.message).slice(0, 300)}`));
  const shots = [];
  const audits = [];
  try {
    await timeout(wc.loadURL(url), 25000, 'The page did not finish loading in 25 s. Is the dev server running?');
    await wc.insertCSS(NO_MOTION);
    for (const w of widths) {
      const h = heightFor(w);
      win.setContentSize(w, h);
      await wait(400);
      await timeout(wc.executeJavaScript(SCROLL_THROUGH), 20000, 'The page did not settle in 20 s.');
      audits.push({ ...(await wc.executeJavaScript(AUDIT)), width: w }); // innerWidth can be off by one at some scales
      let img;
      if (full) {
        const H = Math.min(audits[audits.length - 1].scrollHeight || h, MAX_FULL);
        win.setContentSize(w, Math.max(h, H));
        await wait(500);
        img = await wc.capturePage();
        win.setContentSize(w, h);
      } else {
        await wc.executeJavaScript(`scrollTo(0, ${screen} * innerHeight); new Promise((r) => setTimeout(r, 250))`);
        img = await wc.capturePage();
        await wc.executeJavaScript('scrollTo(0, 0); 1');
      }
      const size = img.getSize();
      if (Math.max(size.width, size.height) > MAX_EDGE) img = size.height >= size.width ? img.resize({ height: MAX_EDGE }) : img.resize({ width: MAX_EDGE });
      shots.push({ width: w, screen, full, png: img.toPNG().toString('base64') });
    }
  } finally {
    ses.webRequest.onCompleted(null);
    ses.webRequest.onErrorOccurred(null);
    if (!win.isDestroyed()) win.destroy();
  }
  return { url, shots, audits, errors };
}
