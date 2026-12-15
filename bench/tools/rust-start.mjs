import { app, dialog } from 'electron';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const profile = process.env.BENCH_PROFILE;
if (!profile) throw Error('Run via rust-compare.py');
const data = join(profile, 'data');
mkdirSync(data);
const project = { id: 'fixture', name: 'Benchmark', slug: 'benchmark', dir: process.argv.at(-1) };
writeFileSync(join(data, 'projects.json'), JSON.stringify([project]));
app.setPath('userData', profile);
app.setLoginItemSettings = () => {};
process.env.MINDBASE_DATA_DIR = data;
process.env.MINDBASE_PORT = '0';
dialog.showErrorBox = (_, message) => { console.error(message); app.exit(1); };
app.on('browser-window-created', (_, win) => {
  win.show = () => {};
  const contents = win.webContents;
  contents.setBackgroundThrottling(false);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const f of contents.mainFrame.framesInSubtree) {
        if (!f.url.includes('?workbench')) continue;
        const ready = await f.executeJavaScript(`location.hash === '#p=fixture' && !!window.mbDesktop &&
          document.querySelector('.auxbar textarea')?.offsetHeight > 0`).catch(() => false);
        if (ready) {
          clearInterval(timer);
          console.log('BENCH_READY');
          setTimeout(() => app.quit(), 4200);
          break;
        }
      }
    } finally { busy = false; }
  }, 50);
});
setTimeout(() => app.exit(2), 65000).unref();
await import('../../electron/main.mjs');
