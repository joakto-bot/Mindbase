// Run with electron scripts/designer-site-smoke.cjs from the repository root.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync('extensions/designer/ui/' + file, 'utf8');

async function run() {
  const win = new BrowserWindow({ show: false, width: 1300, height: 900, webPreferences: { offscreen: true } });
  const wc = win.webContents;
  const js = code => wc.executeJavaScript(code);
  const errors = [];
  wc.on('console-message', ({ level, message }) => {
    if (level === 'error' && !message.startsWith('Failed to load resource')) errors.push(message);
  });
  wc.session.webRequest.onBeforeRequest({ urls: ['https://*/*'] }, (_, done) => done({ cancel: true }));
  async function load(doc) {
    await win.loadURL('data:text/html,' + encodeURIComponent('<body class="mb-editor"></body>'));
    for (const file of ['server/ext-api/webview.css', 'extensions/designer/ui/designer.css', 'extensions/designer/ui/picker.css'])
      await wc.insertCSS(fs.readFileSync(file, 'utf8'));
    await js(`window.saved = ${JSON.stringify(doc || null)};
      window.mindbase = {
        ready: Promise.resolve({project: {}, input: saved ? {path:'site.design.json'} : {}}),
        editor:{setTitle(){}, setDirty(){}, open(){}}, on(){},
        ui:{prompt:async()=>window.answer, confirm:async()=>true, notify:console.log},
        chat:{send:async text=>window.sent=text},
        fs:{files:async()=>[], url:async p=>p, read:async()=>JSON.stringify(saved), write:async(p,s)=>{saved=JSON.parse(s)}}
      }; void 0`);
    for (const [, file] of read('designer.html').matchAll(/<script src="([^/"][^"]+)"/g))
      await js(read(file));
    await js('window.q = s => document.querySelector(s); void 0');
  }
  await load();
  await js("q('#ask').value='Studio'; q('#site-pages').value='Shop, Contact'; q('#start-palette').children[5].click(); q('#create-ai').click()");
  assert.ok(await js("sent.includes('Studio') && sent.includes('all listed pages')"));
  const created = await js('saved');
  assert.equal(created.pages.length, 2);
  assert.equal(created.overrides.bg, '#161719');
  await load(created);
  await js("q('#site-palette').children[2].click(); q('#save').click()");
  assert.equal(await js('saved.overrides.bg'), '#f4f9ff');
  assert.equal(await js('saved.preset'), created.preset);
  await load({name:'Studio',layout:'classic',preset:'saas-clean',sections:[{id:'first',type:'text',props:{title:'Original'}}]});
  await js("answer='Pricing, Contact, About'; q('#add-page').click()");
  assert.equal(await js("document.querySelectorAll('.page-list button').length"), 4);
  win.setContentSize(360, 640);
  await js("answer='Contact and support for international customers'; q('#rename-page').click()");
  assert.ok(await js("q('.page-list').clientWidth >= 200"), 'Page tabs need a usable row on narrow screens');
  await js("q('.page-list').lastElementChild.click()");
  assert.ok(await js("q('.page-list').lastElementChild.getBoundingClientRect().right <= innerWidth"));
  await js("q('#dirs').click()");
  const heights = await js("Array.from(document.querySelectorAll('.dirs .dir'), card=>card.clientHeight)");
  assert.equal(heights.length, 4); // Current design plus three alternatives.
  assert.ok(heights.every(height => height >= 280));
  await js("q('#dirs-close').click()");
  win.setContentSize(1300, 900);
  await js("q('#overview').click()");
  assert.equal(await js("Array.from(document.querySelectorAll('.site-board .pv')).filter(p=>p.shadowRoot && p.clientWidth>0).length"), 4);
  await js("document.querySelectorAll('.site-board .dir')[2].click(); answer='Team contact'; q('#rename-page').click()");
  await js("q('#remove-page').click()");
  await js("q('#undo').click(); q('#save').click()");
  const doc = await js('saved');
  assert.equal(doc.pages[1].name, 'Team contact');
  assert.equal(doc.pages[1].sections[0].type, 'contact');
  assert.equal(doc.sections[0].props.title, 'Original');
  await load(doc);
  await js("q('.page-list').children[1].click(); answer='Redesign'; q('#ask').click()");
  assert.ok(await js("sent.includes(saved.pages[0].id) && sent.includes('structural changes')"));
  const demo = process.argv[2];
  if (demo) {
    await win.loadFile(require('node:path').resolve(demo));
    for (const width of [390, 768, 1280]) {
      win.setContentSize(width, 800);
      for (let i = 0; i < 3; i++) {
        await js(`document.querySelectorAll('#pages a')[${i}].click()`);
        await new Promise(resolve => setTimeout(resolve, 180));
        const metrics = await js(`({
          active: Array.from(document.querySelectorAll('body > main')).findIndex(p=>!p.hidden),
          width: innerWidth, overflow: document.documentElement.scrollWidth-innerWidth,
          height: document.querySelector('main:not([hidden])').offsetHeight
        })`);
        console.log(metrics);
        assert.equal(metrics.active, i);
        assert.equal(metrics.width, width);
        assert.ok(metrics.height > 100 && metrics.overflow <= 1);
        if (process.env.DESIGNER_SHOTS) {
          const frame = await wc.capturePage();
          fs.writeFileSync(require('node:path').join(process.env.DESIGNER_SHOTS, 'designer-' + width + '-' + i + '.png'), frame.resize({width:320}).toPNG());
        }
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log('Designer site smoke passed');
}
app.whenReady().then(run).then(() => app.exit(0), err => { console.error(err); app.exit(1); });
