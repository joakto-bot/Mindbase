// Run with electron scripts/smoke-new-window.mjs after building.
import { app, dialog } from 'electron';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const profile = mkdtempSync(join(tmpdir(), 'mindbase-smoke-'));
app.setPath('userData', profile);
app.setLoginItemSettings = () => {};
process.env.MINDBASE_DATA_DIR = join(profile, 'data');
process.env.MINDBASE_PORT = '0';
dialog.showErrorBox = (_, message) => { console.error(message); app.exit(1); };
let count = 0;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
app.on('browser-window-created', async (_, win) => {
  win.show = () => {};
  const index = ++count;
  const wc = win.webContents;
  wc.setBackgroundThrottling(false);
  await new Promise(resolve => wc.once('did-finish-load', resolve));
  while (!await wc.executeJavaScript("!!document.querySelector('.titlebar .menubar-menu-title')")) await delay(250);
  if (index === 2) {
    console.log('Second workbench loaded');
    app.quit();
    return;
  }
  await delay(1500);
  const point = await wc.executeJavaScript(`(async () => {
    const file = [...document.querySelectorAll('.titlebar .menubar-menu-title')].find(el => el.textContent.trim() === 'File');
    file.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    await new Promise(resolve => setTimeout(resolve, 350));
    const items = [...document.querySelectorAll('.monaco-menu .action-label')];
    const item = items.find(el => el.textContent.trim() === 'New Window');
    if (!item) throw Error(items.map(i => i.textContent).join(', '));
    const rect = item.getBoundingClientRect();
    return { x: Math.round(rect.left + 12), y: Math.round(rect.top + rect.height / 2) };
  })()`);
  console.log('Clicking File > New Window');
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 });
});
setTimeout(() => app.exit(1), 45000).unref();
await import('../electron/main.mjs');
