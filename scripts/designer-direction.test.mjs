import test from 'node:test';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { loadDesigner } from './designer-catalog.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const W = loadDesigner(['catalog-styles.js', 'catalog-layouts.js', 'render.js', 'review.js', 'direction.js']);
const R = W.DesignerRender;
const D = W.DesignerDirection;

test('empty pages preserve single-page HTML exactly', () => {
  const doc = R.newDocument('Studio', 'swiss', 'classic');
  doc.pages = [];
  assert.equal(D.exportHtml(doc, 'index.html', 'studio.json'), R.page(doc, { source: 'studio.json' }));
});

test('multi-page export shares theme, escapes labels and routes section hashes', () => {
  const doc = R.newDocument('Studio', 'swiss', 'classic', 'Studio');
  doc.overrides = { accent: '#0047ff' };
  const unsafe = '"><script>alert(1)</script>';
  const hero = doc.sections.find(s => s.type === 'hero');
  doc.pages = [{ id: unsafe, name: unsafe, layout: 'docs', preset: 'editorial', sections: [
    { ...hero, props: { ...hero.props, image: 'assets/two.jpg' } },
    { id: unsafe, type: 'cta', props: { title: 'Book now' } }
  ] }];
  const html = D.exportHtml(doc, 'site/index.html');
  assert.match(html, /aria-current="page">Home<\/a>/);
  assert.ok(html.includes('&lt;script&gt;') && !html.includes(unsafe));
  assert.ok(html.includes('../assets/two.jpg') && html.includes('--accent:#0047ff'));
  assert.equal(html.match(/class="mbp s-swiss /g).length, 2);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  assert.ok(ids.includes('s-' + hero.id));
  assert.ok(html.includes('.mbp .f-docs{display:grid') && html.includes('class="toc"'));
  for (const [, hash] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(hash), hash);
  const second = html.match(/<main id="([^"]+)"[^>]* hidden>/)[1];
  const section = 's-' + second + '-1';
  assert.ok(html.includes('href="#' + section + '"'));
  const pages = [0, 1].map(() => ({ contains: () => true }));
  const links = pages.map(() => ({
    setAttribute(k, v) { this[k] = v; }, removeAttribute(k) { delete this[k]; }
  }));
  const location = { hash: '#' + section };
  let change, scrolled;
  const document = {
    querySelectorAll: selector => selector === 'body > main' ? pages : links,
    getElementById: id => id === section ? {
      closest: () => pages[1], focus() {}, scrollIntoView() { scrolled = true; }
    } : null
  };
  const window = { addEventListener(event, fn) { assert.equal(event, 'hashchange'); change = fn; } };
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { document, window, location });
  assert.ok(scrolled && pages[0].hidden && !pages[1].hidden);
  assert.equal(links[1]['aria-current'], 'page');
  location.hash = '';
  change();
  assert.ok(!pages[0].hidden && pages[1].hidden);
  assert.equal(links[1]['aria-current'], undefined);
  assert.equal(links[0]['aria-current'], 'page');
});

test('three directions: distinct, contrasting, never the current style or an AI look', () => {
  for (const lid of Object.keys(R.LAYOUTS)) {
    const doc = R.newDocument('Ramen bar in Kraków', R.LAYOUTS[lid].styles[0], lid);
    const ids = Array.from(D.directions(doc));
    assert.equal(ids.length, 3, lid);
    assert.equal(new Set(ids).size, 3, lid);
    for (const id of ids) {
      assert.ok(R.PRESETS[id], `${lid}: ${id}`);
      assert.notEqual(id, doc.preset, lid);
      assert.ok(!R.PRESETS[id].ai, `${lid}: ${id} is marked as an AI look`);
    }
    // not three of the same kind: light/dark or the display type family differs
    const sig = (id) => `${R.PRESETS[id].dark}-${/serif\s*$/i.test(R.PRESETS[id].fonts.display) && !/sans-serif\s*$/i.test(R.PRESETS[id].fonts.display)}`;
    assert.ok(new Set(ids.map(sig)).size >= 2, `${lid}: ${ids.join(', ')}`);
  }
});

test('Shuffle shows styles not shown before', () => {
  const doc = R.newDocument('Photographer', 'gallery-white', 'portfolio');
  const a = Array.from(D.directions(doc));
  const b = Array.from(D.directions(doc, { exclude: a }));
  assert.equal(b.length, 3);
  for (const id of b) assert.ok(!a.includes(id), id);
});

test('DESIGN.md carries the tokens, contrast and rules of the design', () => {
  const doc = R.newDocument('Ziarno', 'dither', 'classic', 'Ziarno');
  doc.overrides = { accent: '#0047ff' };
  const md = D.markdown(doc, { source: 'designs/ziarno.design.json' });
  assert.match(md, /^# DESIGN\.md: Ziarno/);
  assert.ok(md.includes(D.MARK) && md.includes('designs/ziarno.design.json'));
  assert.ok(md.includes('`#0047ff`'), 'overrides win over the style');
  for (const h of ['## Colour', '## Type', '## Space and shape', '## Effects and motion', '## Rules']) assert.ok(md.includes(h), h);
  assert.match(md, /h1 \d+px/);
  assert.match(md, /21\.0:1 on bg/);
  assert.ok(md.includes('prefers-reduced-motion'));
  assert.ok(!/undefined|NaN|\[object Object\]/.test(md));
  // a style marked as an AI look says so, so later builds keep the brand-specific parts strong
  assert.ok(D.markdown(R.newDocument('x', 'saas-clean', 'saas')).includes('Note on this style'));
  for (const id of Object.keys(R.PRESETS)) assert.ok(!/undefined|NaN/.test(D.markdown(R.newDocument('x', id, 'classic'))), id);
});

test('Make it ideal: steps follow the design, DESIGN.md, the export and UI Quality', () => {
  const doc = R.newDocument('Ziarno', 'editorial', 'classic', 'Ziarno');
  const f = 'designs/ziarno.design.json';
  const by = (ctx) => Object.fromEntries(Array.from(D.steps(doc, ctx)).map((x) => [x.id, x.state]));
  let s = by({ designPath: f });
  assert.equal(s.content, 'todo', 'sample copy is not real content');
  assert.equal(s.direction, 'warn', 'an AI-look style is flagged');
  assert.equal(s.browser, 'off', 'screenshots need UI Quality');
  assert.equal(s.designmd, 'todo');
  assert.equal(s.export, 'todo');
  s = by({ designPath: f, uiQuality: true, exported: true, designMd: D.markdown(doc, { source: f }) });
  assert.equal(s.browser, 'todo');
  assert.equal(s.designmd, 'done');
  assert.equal(s.export, 'done');
  assert.equal(by({ designPath: f, designMd: '# Our own rules' }).designmd, 'done', 'a hand-written DESIGN.md counts');
  assert.equal(by({ designPath: f, designMd: D.markdown(doc, { source: 'designs/other.design.json' }) }).designmd, 'warn');
  doc.overrides = { accent: '#0047ff' };
  assert.equal(by({ designPath: f }).direction, 'done', 'own colours on an AI-look style');
  doc.reviewed = { browser: '2026-12-12' };
  assert.equal(by({ designPath: f, uiQuality: true }).browser, 'done');
});

test('Make it ideal: requests to the AI name the file, the export and the screenshot loop', () => {
  const doc = R.newDocument('Ziarno', 'swiss', 'classic', 'Ziarno');
  const f = 'designs/ziarno.design.json';
  const all = D.prompt('all', { doc, designPath: f, uiQuality: true });
  assert.ok(all.includes(f) && all.includes('export.mjs') && all.includes('ui_screenshot') && all.includes('site/ziarno.html'));
  assert.ok(!D.prompt('all', { doc, designPath: f, uiQuality: false }).includes('ui_screenshot'));
  for (const k of ['content', 'check', 'browser', 'direction']) assert.ok(D.prompt(k, { doc, designPath: f }).includes(f), k);
  assert.match(D.prompt('browser', { doc, designPath: f }), /"reviewed"/);
});

test('export.mjs writes the same HTML as the Designer, with image paths relative to it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-export-'));
  const doc = R.newDocument('Ziarno', 'swiss', 'classic', 'Ziarno');
  doc.sections.find((s) => s.type === 'hero').props.image = 'assets/hero.jpg';
  mkdirSync(join(dir, 'designs'));
  writeFileSync(join(dir, 'designs/z.design.json'), JSON.stringify(doc));
  const msg = execFileSync(process.execPath, [join(process.cwd(), 'extensions/designer/skills/designer/export.mjs'), 'designs/z.design.json'], { cwd: dir, encoding: 'utf8' });
  assert.match(msg, /Exported designs\/z\.design\.json to site\/ziarno\.html\. Design check: \d+ to fix/);
  const html = readFileSync(join(dir, 'site/ziarno.html'), 'utf8');
  assert.equal(html, D.exportHtml(doc, 'site/ziarno.html', 'designs/z.design.json'));
  assert.ok(html.includes('../assets/hero.jpg'));
});
