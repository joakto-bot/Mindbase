// Mindbase desktop app: starts the local server in this process and opens the workbench window.
import { app, BrowserWindow, dialog, ipcMain, shell, Menu, Tray, Notification, screen } from 'electron';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { capture } from './capture.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(homedir(), '.mindbase', 'window.json');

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
function projectOf(win) {
  return new URLSearchParams(win.webContents.getURL().split('#')[1]).get('p');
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
    writeFileSync(STATE_FILE, JSON.stringify({ ...b, maximized: win.isMaximized() }));
  } catch {
    // window state is a convenience only
  }
}

async function pickFolder(win = currentWindow()) {
  const r = await dialog.showOpenDialog(win, { title: 'Choose or create the project folder', properties: ['openDirectory', 'createDirectory', 'promptToCreate'] });
  return r.canceled ? null : r.filePaths[0] || null;
}

let serverUrl = null;
async function startDesktop() {
  serverMod = await import('../server/index.mjs');
  settingsMod = await import('../server/settings.mjs');
  serverUrl = (await serverMod.startServer({ pickFolder: () => pickFolder(), capture })).url;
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
  if (hiddenWindow) showWindow();
  const url = serverUrl;
  const st = readState();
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
    icon: join(here, '..', 'public', 'mindbase.ico'),
    backgroundColor: '#1f1f1f',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#181818', symbolColor: '#cccccc', height: 35 },
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  windows.add(win);
  if (request) requests.set(win, request);
  win.on('show', () => { if (hiddenWindow === win) hiddenWindow = null; });
  win.on('focus', () => {
    windows.delete(win);
    windows.add(win);
  });
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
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
    if (/^https?:\/\//.test(target) && !target.startsWith(url)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, target) => {
    if (!target.startsWith(url)) {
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
  await win.loadURL(projectId === undefined ? url : url + '#p=' + encodeURIComponent(projectId || ''));
}

Menu.setApplicationMenu(null);

ipcMain.handle('mb:titlebar', (event, { color, symbolColor }) => {
  try {
    senderWindow(event)?.setTitleBarOverlay({ color, symbolColor, height: 35 });
  } catch {
    // older platforms without overlay support
  }
});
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
    if (!req && !currentWindow()?.isVisible()) return showWindow();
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
