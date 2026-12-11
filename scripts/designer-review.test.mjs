import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDesigner } from './designer-catalog.mjs';

const W = loadDesigner(['catalog-styles.js', 'catalog-layouts.js', 'render.js', 'review.js']);
const R = W.DesignerRender;
const V = W.DesignerReview;
// the scripts run in a vm context: copy results into this realm so deepEqual compares plain arrays
const check = (doc) => JSON.parse(JSON.stringify(V.check(doc)));
const rules = (doc) => check(doc).map((f) => f.rule);

// a page with real, specific copy: nothing should need fixing or checking
function cleanDoc(style = 'swiss') {
  const doc = R.newDocument('Ziarno', style, 'classic', 'Ziarno');
  doc.sections = [
    { id: 'nav0001', type: 'nav', props: { brand: '', links: ['Kawa', 'Kawiarnia', 'Kontakt'], cta: 'Zarezerwuj stolik' } },
    { id: 'hero001', type: 'hero', props: { variant: 'poster', eyebrow: '', title: 'Kawa palona na Kazimierzu', text: 'Palimy dwa razy w tygodniu w piwnicy przy ulicy Józefa 12. Codziennie od 7:00.', primary: 'Zobacz kartę na grudzień', secondary: '', image: '', note: '' } },
    { id: 'text001', type: 'text', props: { eyebrow: '', title: 'Trzy ziarna na stałe', body: 'Etiopia Guji, Kolumbia Huila i Brazylia Cerrado, każda palona pod espresso i przelew.' } },
    { id: 'foot001', type: 'footer', props: { brand: '', note: 'Józefa 12, Kraków', columns: [{ title: 'Godziny', links: 'Pn–Pt 7:00–18:00\nSb–Nd 9:00–17:00' }] } },
  ];
  return doc;
}

test('a fresh design flags the sample brand, sample copy and the empty hero image', () => {
  const doc = R.newDocument('x', 'swiss', 'classic');
  const r = rules(doc);
  assert.ok(r.includes('sample-brand'));
  assert.ok(r.includes('sample-copy'));
  assert.ok(r.includes('empty-hero-image'));
  const hero = doc.sections.find((s) => s.type === 'hero');
  const f = check(doc).find((x) => x.rule === 'empty-hero-image');
  assert.equal(f.section, hero.id);
  assert.equal(f.path, 'image');
});

test('a page with real copy has nothing to fix or check', () => {
  const found = check(cleanDoc()).filter((f) => f.severity !== 'idea');
  assert.deepEqual(found, []);
});

test('stock phrases, emoji, invented numbers and generic buttons point at their field', () => {
  const doc = cleanDoc();
  const hero = doc.sections[1].props;
  hero.title = 'Unlock seamless mornings 🚀';
  hero.text = 'Ponad 10,000+ klientów. Rewolucyjne espresso, bezproblemowo.';
  hero.primary = 'Get started';
  hero.eyebrow = 'Kawa · Ciasta · Śniadania';
  const by = (rule) => check(doc).filter((f) => f.rule === rule).map((f) => f.path);
  assert.deepEqual(by('cliche').sort(), ['text', 'title']);
  assert.deepEqual(by('emoji'), ['title']);
  assert.deepEqual(by('round-number'), ['text']);
  assert.deepEqual(by('generic-button'), ['primary']);
  assert.deepEqual(by('dot-chrome'), ['eyebrow']);
  assert.match(check(doc).find((f) => f.rule === 'cliche' && f.path === 'text').message, /rewolucyjne/);
});

test('table check marks are not emoji, and real numbers are not flagged', () => {
  const doc = cleanDoc();
  doc.sections.splice(2, 0, { id: 'tab0001', type: 'table', props: { title: 'Porównanie', columns: ['Ziarno', 'Sieciówka'], rows: [{ label: 'Palone na miejscu', values: '✓\n—' }] } });
  doc.sections[2 + 1].props.body = 'Palimy 12 kg tygodniowo, espresso kosztuje 9 zł.';
  assert.deepEqual(check(doc).filter((f) => f.severity !== 'idea'), []);
});

test('template chrome and stock structure are reported as ideas', () => {
  const doc = R.newDocument('x', 'swiss', 'classic', 'Acme');
  for (const s of doc.sections) if (['hero', 'features', 'text', 'statement'].includes(s.type)) s.props.eyebrow = 'Label';
  const f = doc.sections.find((s) => s.type === 'features');
  f.props.variant = 'cards';
  f.props.items = f.props.items.slice(0, 3);
  const r = rules(doc);
  assert.ok(r.includes('stock-skeleton'));
  assert.ok(r.includes('three-cards'));
  assert.ok(check(doc).every((x) => ['fix', 'check', 'idea'].includes(x.severity)));
});

test('style looks: warm editorial and violet gradients are flagged, Swiss is not', () => {
  assert.ok(rules(cleanDoc('editorial')).includes('warm-editorial'));
  assert.ok(rules(cleanDoc('gradient-mesh')).includes('violet-gradient'));
  const swiss = rules(cleanDoc('swiss'));
  for (const r of ['warm-editorial', 'dark-signal', 'violet-gradient', 'inter-only']) assert.ok(!swiss.includes(r), r);
  // the terminal style is green on black on purpose
  assert.ok(!rules(cleanDoc('terminal')).includes('dark-signal'));
});

test('new classic designs no longer start in the warm editorial look', () => {
  assert.equal(R.LAYOUTS.classic.styles[0], 'swiss');
});

test('comments stay out of the exported page, and images are commentable on the canvas', () => {
  const doc = cleanDoc();
  doc.sections[1].props.image = 'assets/hero.jpg';
  doc.sections[1].props.variant = 'split';
  doc.comments = [{ id: 'c1', section: 'hero001', path: 'title', quote: 'x', text: 'Secret review note', status: 'open' }];
  const page = R.page(doc);
  assert.ok(!page.includes('Secret review note'));
  assert.ok(!page.includes('data-img="hero001:image"'));
  assert.ok(R.html(doc, { editable: true }).includes('data-img="hero001:image"'));
});
