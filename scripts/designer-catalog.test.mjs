import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadDesigner, catalogMarkdown, manifestWithOptions, CATALOG_MD, MANIFEST } from './designer-catalog.mjs';

const W = loadDesigner();
const R = W.DesignerRender;
const CAT = W.DesignerCatalog;

test('catalogue size: at least 35 layouts and twice as many styles', () => {
  const nL = Object.keys(R.LAYOUTS).length;
  const nS = Object.keys(R.PRESETS).length;
  assert.ok(nL >= 35, `${nL} layouts`);
  assert.ok(nS >= 2 * nL, `${nS} styles for ${nL} layouts`);
  for (const n of [1, 2, 3, 4, 5]) assert.ok(Object.values(R.PRESETS).some((p) => p.level === n), `a style at level ${n}`);
});

test('styles reference known fonts and complete colours', () => {
  for (const [id, s] of Object.entries(CAT.STYLES)) {
    for (const f of s.font) assert.ok(CAT.FONTS[f], `${id}: unknown font ${f}`);
    for (const k of ['bg', 'surface', 'ink', 'muted', 'line', 'accent', 'accentInk']) assert.match(String(s.c[k]), /^(#[0-9a-f]{3,8}|rgba?\(|transparent)/i, `${id}: colour ${k}`);
    assert.ok(s.label && s.note && s.tags && s.fit, `${id}: label, note, tags and fit`);
  }
});

test('layouts use real frames, sections and styles', () => {
  for (const [id, l] of Object.entries(CAT.LAYOUTS)) {
    assert.ok(R.FRAMES.includes(l.frame), `${id}: frame ${l.frame}`);
    assert.ok(l.recipe && l.recipe.length >= 2, `${id}: recipe`);
    for (const [type] of l.recipe) assert.ok(R.SECTIONS[type], `${id}: section type ${type}`);
    for (const s of l.styles) assert.ok(CAT.STYLES[s], `${id}: recommended style ${s}`);
    assert.ok(l.styles.length >= 2, `${id}: at least two recommended styles`);
    assert.ok(/^[\d. ]+[aim]?(;[\d. ]+[aim]?)*$/.test(l.wire.replace(/\s*;\s*/g, ';').trim()), `${id}: wireframe`);
  }
  const frames = new Set(Object.values(CAT.LAYOUTS).map((l) => l.frame));
  assert.ok(frames.size >= 25, `${frames.size} distinct page frames`);
});

test('every layout renders with every style without undefined values', () => {
  const bad = /undefined|NaN|\[object Object\]/;
  for (const lid of Object.keys(R.LAYOUTS)) {
    for (const sid of Object.keys(R.PRESETS)) {
      const doc = R.newDocument('Test page', sid, lid);
      assert.equal(doc.layout, lid);
      assert.equal(doc.preset, sid);
      const html = R.html(doc, { editable: true });
      const css = R.css(doc);
      assert.ok(!bad.test(html), `${lid} + ${sid}: html contains ${html.match(bad)}`);
      assert.ok(!bad.test(css), `${lid} + ${sid}: css contains ${css.match(bad)}`);
      assert.ok(html.includes(`f-${R.LAYOUTS[lid].frame}`));
    }
  }
});

test('every section type renders from its defaults and the export page is complete', () => {
  const doc = R.newDocument('All sections', 'editorial', 'classic');
  doc.sections = Object.keys(R.SECTIONS).map((t) => R.newSection(t));
  const page = R.page(doc);
  assert.match(page, /^<!doctype html>/);
  for (const t of Object.keys(R.SECTIONS)) assert.ok(page.includes(`data-k="${t}"`), t);
  assert.ok(!/undefined|NaN/.test(page));
  // older documents without a layout still work
  const old = { name: 'Old', preset: 'swiss', sections: [R.newSection('hero')] };
  assert.ok(R.html(old).includes('f-stack'));
});

test('links are sanitised and text is escaped', () => {
  const doc = R.newDocument('x', 'editorial', 'link-in-bio');
  const links = doc.sections.find((s) => s.type === 'links');
  links.props.items = [{ label: '<b>hi</b>', url: 'javascript:alert(1)' }];
  const html = R.html(doc);
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('&lt;b&gt;hi'));
});

test('applyLayout keeps sections or swaps in starter sections with the brand', () => {
  const doc = R.newDocument('x', 'editorial', 'classic');
  doc.sections[0].props.brand = 'Acme';
  const n = doc.sections.length;
  R.applyLayout(doc, 'sidebar', false);
  assert.equal(doc.layout, 'sidebar');
  assert.equal(doc.sections.length, n);
  R.applyLayout(doc, 'menu', true);
  assert.equal(doc.layout, 'menu');
  assert.ok(doc.sections.some((s) => s.type === 'menu'));
  assert.ok(doc.sections.filter((s) => s.type === 'nav' || s.type === 'footer').every((s) => s.props.brand === 'Acme'));
});

test('picker search understands English and Polish', () => {
  const W2 = loadDesigner(['catalog-styles.js', 'catalog-layouts.js', 'render.js', 'picker.js']);
  const P = W2.DesignerPicker;
  const top = (kind, q, n = 5) => P.search(kind, q).items.slice(0, n).map((e) => e.id);
  assert.ok(top('style', 'ciemny').every((id) => W2.DesignerRender.PRESETS[id].dark), 'ciemny -> dark styles');
  assert.ok(top('style', 'bardzo prosty').some((id) => W2.DesignerRender.PRESETS[id].level <= 2), 'bardzo prosty -> simple');
  assert.ok(top('layout', 'kawiarnia menu').includes('menu'), 'kawiarnia menu -> menu layout');
  assert.ok(top('layout', 'prezentacja').includes('slides'), 'prezentacja -> slides');
  assert.ok(top('layout', 'dokumentacja').includes('docs'), 'dokumentacja -> docs');
  assert.ok(top('style', 'retro 90s').some((id) => ['retro-os', 'geocities', 'y2k', 'vaporwave'].includes(id)), 'retro 90s');
  assert.ok(top('style', 'prawnik', 8).includes('law-firm'), 'prawnik -> law firm');
  const pairs = P.recommend('sklep z ceramiką', 3);
  assert.equal(pairs.length, 3);
  assert.equal(new Set(pairs.map((p) => p.preset)).size, 3, 'three different styles');
  assert.equal(P.recommend('', 3).length, 0);
});

test('generated CATALOG.md and Design mode options are up to date (run node scripts/designer-catalog.mjs)', () => {
  assert.equal(fs.readFileSync(CATALOG_MD, 'utf8'), catalogMarkdown(R));
  const text = fs.readFileSync(MANIFEST, 'utf8');
  assert.equal(text, manifestWithOptions(text, R));
});

test('one brand everywhere: navigation, footer, {brand} text, chrome, title and favicon', () => {
  const doc = R.newDocument('Pricing page', 'editorial', 'browser', 'Acme Cloud');
  assert.equal(doc.brand.name, 'Acme Cloud');
  const html = R.html(doc);
  assert.ok(!html.includes('{brand}'), 'tokens are filled');
  assert.ok(!html.includes('Northwind<'), 'no sample brand left in brand slots');
  assert.match(html, /class="logo mono"[^>]*>AC</, 'monogram from the initials');
  assert.ok(html.includes('acme-cloud.com'), 'browser chrome uses the brand');
  assert.equal((html.match(/class="brand b-both"/g) || []).length, 2, 'brand in navigation and footer');
  const page = R.page(doc);
  assert.match(page, /<title>Acme Cloud<\/title>/);
  assert.match(page, /<link rel="icon" href="data:image\/svg\+xml,/);
  // a logo image replaces the monogram everywhere, also as favicon
  doc.brand.logo = 'assets/logo.svg';
  assert.ok(R.html(doc).includes('<img class="logo" src="assets/logo.svg"'));
  assert.match(R.page(doc), /<link rel="icon" href="assets\/logo.svg">/);
  // older documents keep their navigation brand
  const old = { name: 'x', preset: 'swiss', sections: [{ id: 'a', type: 'nav', props: { brand: 'Legacy Co', links: [] } }] };
  assert.equal(R.brandOf(old).name, 'Legacy Co');
  assert.equal(R.initialsOf('Mindbase'), 'M');
  assert.equal(R.initialsOf('café lumen'), 'CL');
});

test('every layout uses the page brand instead of sample names', () => {
  for (const lid of Object.keys(R.LAYOUTS)) {
    const html = R.html(R.newDocument('x', 'swiss', lid, 'Zebra Labs'));
    for (const sample of ['Northwind', 'Lumen', 'Oaken', 'North Build']) assert.ok(!new RegExp(`class="bn"[^>]*>[^<]*${sample}`).test(html), `${lid}: ${sample} in a brand slot`);
    assert.ok(html.includes('Zebra Labs'), `${lid} shows the brand`);
  }
});
