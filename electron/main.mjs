// Mindbase desktop app: starts the local server in this process and opens the workbench window.
import { app, BrowserWindow, dialog, ipcMain, shell, Menu, Tray, Notification, screen, nativeTheme } from 'electron';
import { themeById } from '../src/lib/themes.js';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { DATA_DIR } from '../server/util.mjs';
import { capture } from './capture.mjs';
import { openUrl } from '../server/vscodium.mjs';
import { listProjects } from '../server/projects.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(DATA_DIR, 'window.json');

// must equal the appId in package.json: the installer's Start menu shortcut carries it, and Windows takes the
// name and logo of notifications from that shortcut
app.setAppUserModelId('app.mindbase.desktop');
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const windows = new Set();
const requests = new WeakMap();
const currentWindow = () => [...windows].at(-1);
const senderWindow = (event) => BrowserWindow.fromWebContents(event.sender);
let serverMod = null;
let tray = null;
let hiddenWindow = null;
let quitting = false;
let settingsMod = null;
const startHidden = process.argv.includes('--hidden');
const ICON = join(here, '..', 'public', 'mindbase.ico');

// Background mode: closing the window keeps Mindbase in the tray, so automations, the heartbeat and the
// Telegram/Discord gateway keep running. Quit from the tray menu.
const setting = (k, def) => {
  const v = settingsMod?.getSettings()?.[k];
  return v === undefined ? def : v;
};

function showWindow() {
  const win = currentWindow();
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function ensureTray() {
  if (tray) return;
  tray = new Tray(ICON);
  tray.setToolTip('Mindbase');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Mindbase', click: showWindow },
      { label: 'New Window', click: () => createWindow(null) },
      { type: 'separator' },
      { label: 'Quit Mindbase', click: () => ((quitting = true), app.quit()) },
    ]),
  );
  tray.on('click', showWindow);
}

function desktopNotify(n) {
  if (!Notification.isSupported()) return;
  const note = new Notification({ title: n.title || 'Mindbase', body: String(n.body || '').slice(0, 240), icon: ICON, silent: false });
  note.on('click', () => {
    if (!n.projectId) return showWindow();
    const req = { projectId: n.projectId, sessionKey: n.sessionKey || null };
    const win = [...windows].find(w => projectOf(w) === n.projectId);
    if (!win) return createWindow(n.projectId, req);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.webContents.send('mb:open-request', req);
  });
  note.show();
}

function applyLoginItem() {
  try {
    app.setLoginItemSettings({ openAtLogin: !!setting('app.startAtLogin', false), args: ['--hidden'] });
  } catch {
    // not available in every environment
  }
}

// A folder or file given on the command line, like `code <path>`: from the Explorer
// "Open with Mindbase" menu, the `mindbase` command or a drop on the shortcut.
function openRequestFrom(argv, cwd = process.cwd()) {
  const args = argv.slice(app.isPackaged ? 1 : 2).filter((a) => a && !a.startsWith('-'));
  for (const a of args.reverse()) {
    const path = resolve(cwd, a);
    try {
      return { path, isDir: statSync(path).isDirectory() };
    } catch {
      // not a path: ignore it
    }
  }
  return null;
}
const projectIds = new WeakMap();
const projectOf = win => projectIds.get(win);
const projectPath = id => id && listProjects().find(p => p.id === id)?.dir;
function projectAt(path, exact = false) {
  const target = resolve(path).toLowerCase();
  return listProjects().filter(p => {
    const root = resolve(p.dir).toLowerCase();
    return target === root || (!exact && target.startsWith(root + '\\'));
  }).sort((a, b) => b.dir.length - a.dir.length)[0];
}

function readState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return { width: 1480, height: 940, maximized: false };
  }
}
function saveState(win) {
  if (!win) return;
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    const b = win.getNormalBounds();
    writeFileSync(STATE_FILE, JSON.stringify({ ...b, maximized: win.isMaximized(), projectId: projectOf(win) ?? null }));
  } catch {
    // window state is a convenience only
  }
}

async function pickFolder(win = currentWindow()) {
  const r = await dialog.showOpenDialog(win, { title: 'Choose or create the project folder', properties: ['openDirectory', 'createDirectory', 'promptToCreate'] });
  return r.canceled ? null : r.filePaths[0] || null;
}

let serverUrl = null;
const configuredSessions = new WeakSet();
function configureWebviews(session, origin) {
  if (configuredSessions.has(session)) return;
  configuredSessions.add(session);
  session.webRequest.onHeadersReceived({ urls: [origin + '/*'] }, (details, done) => {
    const headers = details.responseHeaders;
    if (details.resourceType === 'mainFrame') {
      const key = Object.keys(headers).find(k => k.toLowerCase() === 'content-security-policy');
      if (key) headers[key] = headers[key].map(policy => policy.replace(
        /frame-src ([^;]*)https:\/\/\*\.vscode-cdn\.net/,
        'frame-src $1http://*.localhost:' + new URL(serverUrl).port,
      ));
    }
    done({ responseHeaders: headers });
  });
}
async function startDesktop() {
  serverMod = await import('../server/index.mjs');
  settingsMod = await import('../server/settings.mjs');
  serverUrl = (await serverMod.startServer({ pickFolder: () => pickFolder(), capture })).url;
  process.env.MINDBASE_WORKBENCH_URL = serverUrl;
  serverMod.setDesktopNotifier((n) => {
    const focused = [...windows].find(w => w.isFocused());
    if (!focused || (n.projectId && projectOf(focused) !== n.projectId)) desktopNotify(n);
  });
  ensureTray();
  applyLoginItem();
  const req = openRequestFrom(process.argv);
  if (!req && startHidden && setting('app.runInBackground', true)) return;
  await createWindow(req ? null : undefined, req);
}

async function createWindow(projectId, request) {
  const st = readState();
  if (projectId === undefined) {
    const saved = 'projectId' in st ? st.projectId : setting('recentProjects', [])?.[0];
    projectId = projectPath(saved) ? saved : null;
  }
  if (request?.path) projectId = projectAt(request.path)?.id ?? null;
  const scheme = themeById(setting('theme', 'dark')).scheme;
  nativeTheme.themeSource = scheme;
  const { url } = await openUrl(projectPath(projectId), scheme);
  const origin = new URL(url).origin;
  // A saved position on a monitor that is no longer connected would open the window off-screen.
  if (Number.isFinite(st.x) && Number.isFinite(st.y)) {
    const w = st.width || 1480;
    const h = st.height || 940;
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      st.x < a.x + a.width - 100 && st.x + w > a.x + 100 && st.y >= a.y - 10 && st.y < a.y + a.height - 50);
    if (!visible) {
      delete st.x;
      delete st.y;
    }
  }
  const win = new BrowserWindow({
    x: st.x,
    y: st.y,
    width: st.width || 1480,
    height: st.height || 940,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'Mindbase',
    ...(process.platform === 'win32' && {
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: '#00000000',
        symbolColor: scheme === 'light' ? '#333333' : '#cccccc',
        height: 35,
      },
    }),
    icon: join(here, '..', 'public', 'mindbase.ico'),
    backgroundColor: scheme === 'light' ? '#ffffff' : '#1f1f1f',
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      additionalArguments: ['--mindbase-origin=' + serverUrl],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  windows.add(win);
  if (process.platform === 'win32') {
    // Exclude the Windows caption area from the entire toolbar, even during
    // startup or resize when Electron can report an empty overlay rectangle.
    win.webContents.on('dom-ready', () => {
      void win.webContents.insertCSS(`
        .monaco-workbench .part.titlebar > .titlebar-container {
          box-sizing: border-box !important;
          max-width: calc(100% - max(156px, 100vw - env(titlebar-area-width, 100vw) + 16px)) !important;
          margin-right: auto !important;
          overflow: hidden;
        }
        .monaco-workbench .part.titlebar .titlebar-right {
          flex-shrink: 0 !important;
        }
        .monaco-workbench .part.titlebar .titlebar-left::before {
          content: "";
          flex: 0 0 20px;
          height: 20px;
          align-self: center;
          margin: 0 6px 0 9px;
          background: center / contain no-repeat url("data:image/svg+xml;base64,${readFileSync(join(here, '..', 'dist', 'favicon.svg')).toString('base64')}");
        }
        .monaco-workbench .part.titlebar .window-appicon {
          display: none !important;
        }
        .monaco-workbench .part.titlebar .titlebar-right > .window-controls-container {
          display: none !important;
        }
      `);
    });
  }
  configureWebviews(win.webContents.session, origin);
  projectIds.set(win, projectId);
  if (request) requests.set(win, request);
  win.on('show', () => { if (hiddenWindow === win) hiddenWindow = null; });
  win.on('focus', () => {
    windows.delete(win);
    windows.add(win);
  });
  // On Windows maximize() can reveal a hidden window before the first paint.
  const reveal = () => {
    clearTimeout(fallback);
    win.removeListener('mindbase-ready', reveal);
    if (win.isDestroyed() || win.isVisible() || hiddenWindow === win) return;
    if (st.maximized) win.maximize();
    win.show();
  };
  const fallback = setTimeout(reveal, 45000);
  win.once('mindbase-ready', reveal);
  win.once('closed', () => clearTimeout(fallback));
  win.on('close', (e) => {
    if (windows.size > 1 || quitting || !setting('app.runInBackground', true)) return;
    e.preventDefault();
    hiddenWindow = win;
    win.hide();
    if (!setting('app.backgroundHintShown', false)) {
      settingsMod?.saveSettings({ 'app.backgroundHintShown': true });
      desktopNotify({ title: 'Mindbase is still running', body: 'Automations, the heartbeat and the chat gateway keep working in the background. Quit from the tray icon.' });
    }
  });
  for (const ev of ['resize', 'move', 'close']) win.on(ev, () => saveState(win));
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    // VSCodium requests an empty workspace via window.open. Keep Electron's
    // popup blocked and create a managed Mindbase window with its own preload.
    if (target === origin + '/?ew=true') {
      void createWindow(null).catch(error => dialog.showErrorBox('New Window', error.message));
    }
    if (/^https?:\/\//.test(target) && new URL(target).origin !== origin) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, target) => {
    if (new URL(target).origin !== origin) {
      e.preventDefault();
      if (/^https?:\/\//.test(target)) shell.openExternal(target);
    }
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      win.webContents.toggleDevTools();
      e.preventDefault();
    }
  });
  win.on('closed', () => windows.delete(win));
  await win.loadURL(url);
}

ipcMain.handle('mb:init', e => {
  const win = senderWindow(e);
  const folder = new URL(e.sender.getURL()).searchParams.get('folder');
  if (folder) {
    const path = folder.replace(/^\/(?=[a-z]:)/i, '');
    const owner = projectAt(path, true);
    projectIds.set(win, owner?.id ?? null);
    if (!owner && !requests.has(win)) requests.set(win, { path, isDir: true });
  } else if (projectOf(win)) projectIds.set(win, null);
  return { projectId: projectOf(win), theme: setting('theme', 'dark') };
});
ipcMain.on('mb:ready', e => senderWindow(e)?.emit('mindbase-ready'));
ipcMain.handle('mb:project', async (e, id) => {
  const win = senderWindow(e);
  if (!win || projectOf(win) === id) return;
  const folder = projectPath(id);
  if (id && !folder) return;
  const { url } = await openUrl(folder, setting('theme', 'dark'));
  projectIds.set(win, id);
  saveState(win);
  if (new URL(url).searchParams.get('folder') !== new URL(win.webContents.getURL()).searchParams.get('folder'))
    await win.loadURL(url);
});

Menu.setApplicationMenu(null);

ipcMain.handle('mb:pick-folder', e => pickFolder(senderWindow(e)));
ipcMain.handle('mb:take-open-request', e => {
  const win = senderWindow(e);
  const r = requests.get(win);
  requests.delete(win);
  return r;
});
ipcMain.handle('mb:reload', e => senderWindow(e)?.webContents.reloadIgnoringCache());
ipcMain.handle('mb:devtools', e => senderWindow(e)?.webContents.toggleDevTools());
ipcMain.handle('mb:quit', () => ((quitting = true), app.quit()));
ipcMain.handle('mb:login-item', () => applyLoginItem());
ipcMain.handle('mb:new-window', (_, projectId) => createWindow(typeof projectId === 'string' ? projectId : null));
ipcMain.handle('mb:zoom', (e, delta) => {
  const win = senderWindow(e);
  if (!win) return;
  const z = delta === 0 ? 0 : win.webContents.getZoomLevel() + delta;
  win.webContents.setZoomLevel(Math.max(-3, Math.min(4, z)));
});

app.on('second-instance', (_e, argv, workingDirectory) => {
  const req = openRequestFrom(argv, workingDirectory);
  desktopReady.then(() => {
    if (!req) {
      if (argv.includes('--hidden')) return;
      if (!currentWindow() || hiddenWindow || currentWindow().isVisible() || currentWindow().isMinimized()) return showWindow();
      return;
    }
    return createWindow(null, req);
  });
});
app.on('window-all-closed', () => {
  if (!quitting && setting('app.runInBackground', true)) return;
  serverMod?.shutdown();
  app.quit();
});
app.on('before-quit', () => {
  quitting = true;
  serverMod?.shutdown();
});

const desktopReady = app.whenReady().then(startDesktop).catch((e) => {
  dialog.showErrorBox('Mindbase could not start', String(e?.stack || e));
  app.quit();
});
