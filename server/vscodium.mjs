// Desktop VSCodium workbench served locally by its own "reh-web" server.
// Extensions come from Open VSX, the open registry VSCodium uses
// (the Microsoft Marketplace may only be used by Microsoft's VS Code). The installer ships it in resources/vscodium
// (see scripts/fetch-vscodium.mjs); in development it is downloaded on first use into ~/.mindbase/vscodium, verified
// with the release's SHA-256. Started on demand on 127.0.0.1 with a random connection token, so other local
// programs cannot open it. Settings and extensions always live in ~/.mindbase/vscodium.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, renameSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, readJson, writeJson } from './util.mjs';
import { latestRelease, fetchSha256, downloadFile, sha256, untar, findRoot } from './vscodium-fetch.mjs';
import { brandVSCodium } from './vscodium-brand.mjs';

const ROOT = join(DATA_DIR, 'vscodium');
const CURRENT = join(ROOT, 'current.json');
const DATA = join(ROOT, 'data'); // user settings, state, logs of the embedded editor
const EXTENSIONS = join(ROOT, 'extensions');

let broadcast = () => {};
let proc = null;
let server = null; // { port, token }
let download = null; // { received, total, version, error }

export function setBroadcaster(fn) {
  broadcast = fn;
}

const hasServer = (dir) => existsSync(join(dir, 'out', 'server-main.js'));

// The installer ships VSCodium in <resources>/vscodium. In development the copy `npm run vscodium` put in
// build/vscodium is used, and without it the one install() downloaded into <root>.
export function resolveServer(resourcesDir, root, devDir = DEV_DIR) {
  if (resourcesDir) {
    const dir = join(resourcesDir, 'vscodium');
    if (hasServer(dir)) return { version: readJson(join(dir, 'version.json'), {}).version || 'bundled', dir, bundled: true };
  }
  if (devDir && hasServer(devDir)) return { version: readJson(join(devDir, 'version.json'), {}).version || 'dev', dir: devDir, bundled: false };
  const c = readJson(join(root, 'current.json'), null);
  return c && hasServer(c.dir) ? { version: c.version, dir: c.dir, bundled: false } : null;
}
const DEV_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'vscodium');

const current = () => resolveServer(process.resourcesPath, ROOT);

export function webviewAsset(pathname) {
  if (!['/index.html', '/service-worker.js', '/fake.html'].includes(pathname)) return;
  const dir = current()?.dir;
  if (dir) return join(dir, 'out/vs/workbench/contrib/webview/browser/pre', pathname.slice(1));
}

// Once the bundled copy is in use, earlier downloads only take space. Settings and extensions stay. Best effort:
// a locked file (a dev instance still running its copy, antivirus) must not stop VSCodium from starting.
export function cleanupDownloads(root, remove = rmSync) {
  if (!existsSync(root)) return;
  for (const name of readdirSync(root)) {
    if (name === 'data' || name === 'extensions') continue;
    try {
      remove(join(root, name), { recursive: true, force: true, maxRetries: 2 });
    } catch {
      // left for the next start
    }
  }
}
let cleaned = false;

export function status() {
  const c = current();
  return {
    supported: process.platform === 'win32' && process.arch === 'x64',
    installed: !!c,
    bundled: !!c?.bundled,
    version: c?.version || null,
    running: !!server,
    download,
  };
}

const emit = () => broadcast({ t: 'vscodium', status: status() });

// Download and unpack the latest VSCodium web server. Progress is broadcast as { t: 'vscodium' }.
export async function install() {
  if (!status().supported) throw new Error('Mindbase Code is available for Windows x64.');
  if (current()?.bundled) return status();
  if (download && !download.error && !download.done) return status();
  download = { received: 0, total: 0, version: null };
  emit();
  (async () => {
    mkdirSync(ROOT, { recursive: true });
    const rel = await latestRelease();
    download.version = rel.version;
    download.total = rel.size;
    const tgz = join(ROOT, `${rel.version}.tar.gz.part`);
    let lastEmit = 0;
    await downloadFile(rel.url, tgz, rel.size, (received, attempt) => {
      download.received = received;
      if (attempt > 1) download.retry = attempt - 1;
      if (Date.now() - lastEmit > 500) {
        lastEmit = Date.now();
        emit();
      }
    });
    if (rel.sha256Url) {
      const want = await fetchSha256(rel.sha256Url);
      const got = await sha256(tgz);
      if (want && want !== got) throw new Error('The download is damaged (checksum mismatch). Try again.');
    }
    download.extracting = true;
    emit();
    const dest = join(ROOT, rel.version);
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    const final = tgz.replace(/\.part$/, '');
    renameSync(tgz, final);
    await untar(final, dest);
    rmSync(final, { force: true });
    const dir = findRoot(dest);
    if (!dir) throw new Error('The package does not contain the VSCodium server.');
    brandVSCodium(dir);
    const prev = current();
    writeJson(CURRENT, { version: rel.version, dir });
    if (prev && prev.dir !== dir) {
      await stop();
      rmSync(join(ROOT, prev.version), { recursive: true, force: true });
    }
    download = { ...download, done: true, extracting: false };
    emit();
    download = null;
    emit();
  })().catch((e) => {
    download = { ...(download || {}), error: e.message };
    emit();
  });
  return status();
}

function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
    s.on('error', rej);
  });
}

async function waitUp(port, ms = 30000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/version`, { signal: AbortSignal.timeout(1500) });
      if (r.status < 500) return true;
    } catch {
      // not yet listening
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

let starting;
export function start() {
  return starting ??= launch().finally(() => { starting = null; });
}

async function launch() {
  if (server) return server;
  const c = current();
  if (!c) throw new Error('Mindbase Code is not downloaded yet.');
  if (c.bundled && !cleaned) {
    cleaned = true;
    cleanupDownloads(ROOT);
  }
  mkdirSync(DATA, { recursive: true });
  mkdirSync(EXTENSIONS, { recursive: true });
  try {
    brandVSCodium(c.dir); // copies downloaded before branding existed
  } catch {
    // a read-only install keeps the VSCodium name; the editor works the same
  }
  const port = await freePort();
  const token = randomBytes(18).toString('hex');
  const node = existsSync(join(c.dir, 'node.exe')) ? join(c.dir, 'node.exe') : process.execPath;
  const env = { ...process.env, ...(node === process.execPath && process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) };
  delete env.NODE_OPTIONS;
  const rust = process.env.MINDBASE_RUST === '1' && c.dir === DEV_DIR;
  const host = join(DEV_DIR, '..', '..', '..', 'mindbase-rust', 'target', 'debug', 'mindbase-host.exe');
  if (rust && !existsSync(host)) throw new Error('Build mindbase-engine before starting Rust mode.');
  delete env.MINDBASE_SEARCH_HOST;
  if (rust) env.MINDBASE_SEARCH_HOST = host;
  proc = rust ? spawn(host,
    ['serve', node, join(c.dir, 'out', 'server-main.js'), String(port), token, DATA, EXTENSIONS],
    { cwd: c.dir, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
  ) : spawn(
    node,
    [join(c.dir, 'out', 'server-main.js'), '--host', '127.0.0.1', '--port', String(port), '--connection-token', token, '--accept-server-license-terms', '--server-data-dir', DATA, '--extensions-dir', EXTENSIONS, '--disable-telemetry', '--disable-workspace-trust'],
    { cwd: c.dir, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let log = '';
  proc.stdout.on('data', (d) => (log = (log + d).slice(-4000)));
  proc.stderr.on('data', (d) => (log = (log + d).slice(-4000)));
  const child = proc;
  child.on('error', e => { log = e.message; });
  child.on('exit', () => {
    if (proc !== child) return;
    proc = null;
    server = null;
    emit();
  });
  if (!(await waitUp(port))) {
    terminate(child);
    throw new Error(`Mindbase Code did not start.\n${log.slice(-800)}`);
  }
  server = { port, token };
  emit();
  return server;
}

function terminate(child) {
  if (child?.stdin) child.stdin.end();
  else child?.kill();
}

export async function stop() {
  if (!proc) return;
  const p = proc;
  proc = null;
  server = null;
  terminate(p);
  emit();
}

// Machine-level defaults the user can still override in VSCodium's own settings: follow Mindbase's light or
// dark scheme, no telemetry, no update checks (Mindbase updates it).
function writeMachineSettings(scheme) {
  const dir = join(DATA, 'data', 'Machine');
  mkdirSync(dir, { recursive: true });
  const dark = scheme !== 'light';
  const s = readJson(join(dir, 'settings.json'), {});
  writeJson(join(dir, 'settings.json'), {
    ...s,
    'workbench.colorTheme': dark ? 'Default Dark Modern' : 'Default Light Modern',
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'workbench.startupEditor': 'none',
  });
}

// URL that opens a folder in the embedded workbench. The token is passed once and kept as a cookie.
export async function openUrl(folder, scheme = 'dark') {
  // Windows can lock this file while the running workbench reads it.
  if (!server && !starting) writeMachineSettings(scheme);
  const s = await start();
  const q = new URLSearchParams({ tkn: s.token });
  if (folder) q.set('folder', `/${folder.replace(/\\/g, '/').replace(/^\/+/, '')}`);
  return { url: `http://127.0.0.1:${s.port}/?${q}` };
}

export function shutdown() {
  terminate(proc);
}
