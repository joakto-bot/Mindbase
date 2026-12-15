// Run with electron scripts/smoke-desktop.mjs after building.
import { app, dialog } from 'electron';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const profile = mkdtempSync(join(tmpdir(), 'mindbase-smoke-'));
app.setPath('userData', profile);
app.setLoginItemSettings = () => {};
process.env.MINDBASE_DATA_DIR = join(profile, 'data');
process.env.MINDBASE_PORT = '0';
const gridTest = process.argv.includes('--grid-only');
if (gridTest) {
  const dir = join(process.env.MINDBASE_DATA_DIR, 'chat', '.mindbase', 'sessions');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.json'), JSON.stringify([
    { key: 'lead', title: 'Sample lead', projectId: 'quick' },
    { key: 'review', title: 'Review', projectId: 'quick', parent: 'lead' }
  ]));
}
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
  let project, opening = false, busy = false, pickerOpened = false, menuChecked = false, chatsChecked = false;
  let rustSearch = process.env.MINDBASE_RUST === '1' ? 'start' : 'off';
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      if (rustSearch === 'pending') {
        const found = await contents.executeJavaScript(`(() => {
          const row = [...document.querySelectorAll('.quick-input-widget .monaco-list-row')].find(el => el.innerText.includes('native-check.txt:1'));
          if (!row) return false;
          row.click();
          return true;
        })()`);
        if (found) {
          console.log('Selected Rust workspace search match');
          rustSearch = 'selected';
          opening = true;
        }
        return;
      }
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
          const clean = await frame.executeJavaScript(`!!document.querySelector('.wb.embedded > .wb-main') &&
            document.querySelector('.auxbar textarea')?.offsetHeight > 0 &&
            !document.querySelector('.tabsbar') &&
            !document.querySelector('.wb > .titlebar, .wb > .statusbar, .wb-main > .activitybar, .wb-main > .sidebar') &&
            document.querySelector('.wb-main').clientHeight >= innerHeight - 1`);
          if (!clean) continue;
          if (gridTest) {
            const result = await frame.executeJavaScript(`(async () => {
              const delay = () => new Promise(resolve => setTimeout(resolve, 400));
              document.querySelector('[title="Show All Chats in Grid"]').click();
              await delay();
              const tiles = document.querySelectorAll('.chat-tile');
              if (tiles.length !== 2 || !document.querySelector('.chat-grid').innerText.includes('Agent of Sample lead')) return false;
              tiles[1].scrollIntoView();
              await delay();
              if (!tiles[1].querySelector('textarea')?.offsetHeight) return false;
              tiles[1].querySelector('.tile-title').click();
              await delay();
              return document.querySelector('.auxbar .title')?.innerText.includes('Review');
            })()`);
            console.log('Grid and agent navigation', result);
            return app.exit(result ? 0 : 1);
          }
          if (await contents.executeJavaScript("document.querySelector('.part.auxiliarybar')?.getBoundingClientRect().width > 0")) continue;
          if (!pickerOpened) {
            const visible = await contents.executeJavaScript(`document.querySelector('.sidebar')?.innerText.includes('Designer')`);
            if (!visible) continue;
            const titles = await contents.executeJavaScript(`[...document.querySelectorAll('.titlebar .menubar-menu-title')].map(el => el.textContent.trim())`);
            console.log('Top menus', titles.join(', '));
            if (titles.includes('Mindbase') || !['File', 'Edit', 'Project', 'AI'].every(name => titles.includes(name))) continue;
            if (process.platform === 'win32' && !menuChecked) {
              const [w, h] = win.getSize();
              for (const width of [720, 1280, 1872, w]) {
                win.setSize(width, h);
                const target = win.getContentSize()[0];
                let metrics;
                for (let attempt = 0; attempt < 30; attempt++) {
                  await new Promise(resolve => setTimeout(resolve, 150));
                  metrics = await contents.executeJavaScript(`(() => {
                  const area = navigator.windowControlsOverlay.getTitlebarAreaRect();
                  const bar = document.querySelector('.part.titlebar');
                  const logo = getComputedStyle(bar.querySelector('.titlebar-left'), '::before');
                  const branded = logo.backgroundImage.includes('data:image/svg+xml') && logo.width === '20px';
                  const row = bar.querySelector('.titlebar-container').getBoundingClientRect();
                  const icons = [...bar.querySelectorAll('.action-item, .menubar-menu-button')].map(el => el.getBoundingClientRect()).filter(r => r.width);
                  return { branded, width: innerWidth, reserved: innerWidth - row.right, height: area.height,
                    gap: area.right - Math.max(...icons.map(r => r.right)), barHeight: bar.offsetHeight };
                  })()`);
                  if (metrics.width === target && metrics.reserved <= 170 && metrics.gap >= 8) break;
                }
                console.log('Caption clearance', metrics);
                if (!metrics.branded || metrics.width !== target || metrics.reserved < 149 || !Number.isFinite(metrics.gap) || metrics.gap < 8 ||
                    !metrics.height || metrics.height > metrics.barHeight + 1) {
                  console.error('Caption clearance failed', metrics);
                  app.exit(1);
                  return;
                }
              }
            }
            if (!menuChecked) {
              const point = await contents.executeJavaScript(`(async () => {
                const ai = [...document.querySelectorAll('.titlebar .menubar-menu-title')].find(el => el.textContent.trim() === 'AI');
                ai.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
                await new Promise(resolve => setTimeout(resolve, 350));
                const item = [...document.querySelectorAll('.monaco-menu .action-label')].find(el => el.textContent.includes('Accounts and Models'));
                if (!item) return;
                const rect = item.getBoundingClientRect();
                return { x: Math.round(rect.left + 12), y: Math.round(rect.top + rect.height / 2) };
              })()`);
              if (!point) continue;
              for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) contents.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 });
              menuChecked = true;
              if (process.argv.includes('--titlebar-only')) return app.exit(0);
              continue;
            }
            const section = await frame.executeJavaScript(`document.querySelector('.settings-nav [aria-current=true]')?.textContent`);
            console.log('Opened settings section', section);
            if (!section?.includes('Models')) continue;
            if (await frame.executeJavaScript("!!document.querySelector('.tabsbar')")) throw new Error('Duplicate editor tabs');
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
          if (!sidebar || !await frame.executeJavaScript("document.querySelector('.auxbar textarea')?.offsetHeight > 0")) continue;
          if (!chatsChecked) {
            chatsChecked = await contents.executeJavaScript(`(() => {
              const text = document.querySelector('.sidebar')?.innerText || '';
              if (text.includes('New Project Chat') && text.includes('New Quick Chat')) return true;
              const icon = document.querySelector('.activitybar [aria-label*="Chats"]');
              if (icon && icon.getAttribute('aria-selected') !== 'true') icon.click();
              return false;
            })()`);
            if (!chatsChecked) continue;
            console.log('Verified Chats with project and quick conversations');
          }
          const library = await contents.executeJavaScript(`(() => {
            const sidebar = document.querySelector('.sidebar')?.innerText || '';
            if (sidebar.includes('Import Skills') && sidebar.includes('Sample project')) return true;
            const icon = document.querySelector('.activitybar [aria-label*="AI Plugins"]');
            if (icon && icon.getAttribute('aria-selected') !== 'true') icon.click();
            return false;
          })()`);
          if (!library) continue;
          if (rustSearch === 'start') {
            rustSearch = 'pending';
            await frame.executeJavaScript('window.mbDesktop.native({type:"rustSearch",query:"editor smoke test"})');
            continue;
          }
          console.log('Verified native AI Plugins sidebar with project controls. Opening file from the project panel');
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
