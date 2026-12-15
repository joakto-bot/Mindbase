import { app, dialog, nativeTheme } from 'electron';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const profile = mkdtempSync(join(tmpdir(), 'mindbase-startup-'));
const dir = join(profile, 'project');
mkdirSync(dir);
app.setPath('userData', profile);
app.setLoginItemSettings = () => {};
process.env.MINDBASE_DATA_DIR = profile;
process.env.MINDBASE_PORT = '0';
nativeTheme.themeSource = 'light';
writeFileSync(join(profile, 'projects.json'), JSON.stringify([{ id: 'test', name: 'Test', dir }]));
writeFileSync(join(profile, 'window.json'), JSON.stringify({ projectId: 'test', maximized: true }));
function fail(error) { console.error(error); app.exit(1); }
dialog.showErrorBox = (_, message) => fail(message);
setTimeout(() => fail('Startup timed out'), 60000).unref();
let windows = 0;
app.on('browser-window-created', (_, win) => {
  if (++windows > 1) return fail('Duplicate window');
  const wc = win.webContents;
  wc.setBackgroundThrottling(false);
  let loads = 0, ready = false;
  wc.on('did-navigate', () => loads++);
  win.once('mindbase-ready', () => { ready = true; });
  win.maximize = () => { if (!ready) fail('Early maximize'); };
  win.show = async () => {
    try {
      assert.ok(ready);
      assert.ok(nativeTheme.shouldUseDarkColors);
      assert.equal(new URL(wc.getURL()).searchParams.get('folder'), '/' + dir.replaceAll('\\', '/'));
      assert.ok(await wc.executeJavaScript("!!document.querySelector('.monaco-workbench.vs-dark')"));
      const frame = wc.mainFrame.framesInSubtree.find(f => f.url.includes('?workbench'));
      assert.equal(await frame.executeJavaScript('document.documentElement.dataset.theme'), 'dark');
      win.isVisible = () => true;
      win.focus = () => {};
      win.show = () => {};
      app.emit('second-instance', {}, [], profile);
      await new Promise(resolve => setTimeout(resolve, 1000));
      assert.equal(loads, 1);
      assert.equal(windows, 1);
      console.log('Single dark startup with saved project passed');
      app.quit();
    } catch (error) { fail(error); }
  };
});
await import('../electron/main.mjs');
