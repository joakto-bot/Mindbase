// Run with electron scripts/smoke-desktop.mjs after building.
import { app, dialog } from 'electron';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const profile = mkdtempSync(join(tmpdir(), 'mindbase-smoke-'));
app.setPath('userData', profile);
app.setLoginItemSettings = () => {};
process.env.MINDBASE_DATA_DIR = join(profile, 'data');
process.env.MINDBASE_PORT = '0';
dialog.showErrorBox = (_, message) => { console.error(message); app.exit(1); };
app.on('browser-window-created', (_, win) => {
  win.show = () => {};
  const contents = win.webContents;
  contents.setBackgroundThrottling(false);
  contents.on('did-frame-navigate', (_, url) => console.log(url.split('?')[0]));
  contents.on('did-fail-load', (_, code, message, url) => console.error(code, message, url.split('?')[0]));
  contents.on('console-message', details => {
    if (details.level === 'error' || /mindbase/i.test(details.message)) console.error(details.message.slice(0,350));
  });
  let project, opening = false, busy = false, pickerOpened = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      if (opening && await contents.executeJavaScript('[...document.querySelectorAll(".monaco-editor .view-line")].some(t => t.textContent.replace(/\\s/g," ").includes("Native editor smoke test"))')) {
        clearInterval(timer);
        console.log('Project and native file opened');
        app.quit();
        return;
      }
      for (const frame of contents.mainFrame.framesInSubtree) {
        if (!frame.url.includes('?workbench')) continue;
        const ok = await frame.executeJavaScript('!!window.mbDesktop && document.querySelector("#root")?.innerText.length > 10').catch(() => false);
        if (ok && !project) {
          const clean = await frame.executeJavaScript(`!!document.querySelector('.wb.embedded > .wb-main > .auxbar') &&
            !document.querySelector('.wb > .titlebar, .wb > .statusbar, .wb-main > .activitybar, .wb-main > .sidebar') &&
            document.querySelector('.wb-main').clientHeight >= innerHeight - 1`);
          if (!clean) continue;
          if (!pickerOpened) {
            const visible = await contents.executeJavaScript(`document.querySelector('.sidebar')?.innerText.includes('Designer')`);
            if (!visible) continue;
            await contents.executeJavaScript(`[...document.querySelectorAll('.statusbar-item a')].find(a => a.innerText.includes('Mindbase'))?.click()`);
            pickerOpened = true;
            continue;
          }
          if (pickerOpened === true) {
            const filtered = await contents.executeJavaScript(`(() => {
              const box = document.querySelector('.quick-input-widget input:not([type=checkbox])');
              if (!box) return false;
              box.value = 'Token Usage and Limits';
              box.dispatchEvent(new Event('input', { bubbles: true }));
              return true;
            })()`);
            if (filtered) pickerOpened = 'filtered';
            continue;
          }
          if (pickerOpened === 'filtered') {
            const found = await contents.executeJavaScript(`document.querySelector('.quick-input-widget')?.innerText.includes('Token Usage and Limits')`);
            if (!found) continue;
            await contents.executeJavaScript(`document.querySelector('.quick-input-widget .monaco-list-row').click()`);
            pickerOpened = 'selected';
            continue;
          }
          if (!await frame.executeJavaScript(`document.querySelector('.settings-nav [aria-current=true]')?.innerText === 'Token Usage'`)) continue;
          console.log('Verified visible Mindbase tools and opened Token Usage from native picker');
          console.log('Mindbase loaded inside VSCodium');
          const dir = join(profile, 'Sample project');
          const origin = new URL(frame.url).origin;
          const response = await fetch(origin + '/api/projects', { method: 'POST',
            headers: { origin, 'content-type': 'application/json' },
            body: JSON.stringify({ dir, name: 'Sample project' }) });
          if (!response.ok) throw new Error(await response.text());
          project = await response.json();
          writeFileSync(join(dir, 'native-check.txt'), 'Native editor smoke test');
          await frame.executeJavaScript('void window.mbDesktop.setProject(' + JSON.stringify(project.id) + ')');
        } else if (ok && !opening && await frame.executeJavaScript('location.hash') === '#p=' + project.id &&
          new URL(contents.getURL()).searchParams.get('folder')?.endsWith('/Sample project')) {
          const sidebar = await contents.executeJavaScript(`[...document.querySelectorAll('.activitybar [aria-label]')].some(el => el.getAttribute('aria-label').includes('Mindbase'))`);
          if (!sidebar) continue;
          console.log('Verified native Mindbase activity bar. Opening file from the project panel');
          opening = true;
          await frame.executeJavaScript('window.mbDesktop.native({type:"file",path:"native-check.txt"})');
        }
      }
    } catch (error) {
      console.error(error);
    } finally { busy = false; }
  }, 500);
  setTimeout(async () => {
    clearInterval(timer);
    console.error(await contents.executeJavaScript('document.body.innerText.slice(0,500)'));
    console.error(contents.mainFrame.framesInSubtree.map(f => f.url.split('?')[0]));
    app.once('will-quit', () => app.exit(1));
    app.quit();
  }, 240000).unref();
});
if (process.env.MINDBASE_TEST_STAGING === '1') {
  Object.defineProperty(process, 'resourcesPath', { value: join(process.cwd(), 'release', '.staging', 'win-unpacked', 'resources') });
  await import('../release/.staging/win-unpacked/resources/app/electron/main.mjs');
} else await import('../electron/main.mjs');
