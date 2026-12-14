import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { MemoryStore } from './store.mjs';
import { stem, normalize, parseFrontmatter, parseBody, stringifyNote, fold } from './text.mjs';

function fresh(clock) {
  const dir = mkdtempSync(join(tmpdir(), 'mindbase-test-'));
  const store = new MemoryStore({ projectDir: dir, clock });
  return { dir, store, done: () => { store.close(); rmSync(dir, { recursive: true, force: true }); } };
}

test('fold and stem: diacritics and inflected forms reach the same stem', () => {
  assert.equal(fold('Łódź Żółć'), 'lodz zolc');
  assert.equal(stem('płatności'), stem('płatność'));
  assert.equal(stem('decyzjami'), stem('decyzja'));
  assert.equal(stem('stronach'), stem('strona'));
  assert.equal(stem('kot'), 'kot');
  assert.equal(normalize('Płatności przez Stripe'), normalize('platnosc przez stripe'));
});

test('frontmatter: lists, numbers, booleans; written in a fixed key order', () => {
  const { data, body } = parseFrontmatter('---\ntitle: "A: b"\ntags: [x, y]\nimportance: 3\npinned: true\naliases:\n  - one\n  - two\n---\nBody');
  assert.deepEqual(data, { title: 'A: b', tags: ['x', 'y'], importance: 3, pinned: true, aliases: ['one', 'two'] });
  assert.equal(body, 'Body');
  const s = stringifyNote({ updated: '2026-01-01', title: 'T', tags: ['a'] }, 'B');
  assert.ok(s.indexOf('title') < s.indexOf('tags') && s.indexOf('tags') < s.indexOf('updated'));
  assert.deepEqual(parseFrontmatter(s).data.tags, ['a']);
});

test('body: observations, typed relations, links, tags; tasks and code skipped', () => {
  const p = parseBody(['- [decision] We use Stripe #payments', '- depends_on [[Company account]] since March', 'See [[Pricing|prices]].', '- [ ] a task', '```', '- [code] no', '```'].join('\n'));
  assert.deepEqual(p.observations, [{ category: 'decision', text: 'We use Stripe', tags: ['payments'] }]);
  assert.deepEqual(p.relations, [{ type: 'depends_on', target: 'Company account', context: 'since March' }]);
  assert.deepEqual(p.links, ['Pricing']);
  assert.ok(p.inlineTags.includes('payments'));
});

test('write, read by title and alias, backlinks', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'Payments', type: 'decision', space: 'business', body: 'We chose Stripe.', relations: [{ type: 'depends_on', target: 'Company account' }] });
    t.store.write({ title: 'Company account', type: 'resource', body: 'Bank account.' });
    const n = t.store.read('payments');
    assert.equal(n.space, 'business');
    assert.equal(n.links[0].rel, 'depends_on');
    assert.equal(n.links[0].target, 'company-account');
    const k = t.store.read('Company account');
    assert.equal(k.backlinks[0].src, n.id);
    assert.ok(existsSync(join(t.dir, 'memory', 'business', 'payments.md')));
  } finally {
    t.done();
  }
});

test('dedupe: a second write with the same title is rejected with a hint', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'Hosting', body: 'Netlify.' });
    const r = t.store.write({ title: 'hosting', body: 'Vercel.' });
    assert.equal(r.created, false);
    assert.equal(r.similar[0].title, 'Hosting');
  } finally {
    t.done();
  }
});

test('search: inflection, missing diacritics, outdated and private excluded', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'Płatności kartą', body: 'Stripe obsługuje płatności kartami.' });
    t.store.write({ title: 'Admin password', body: 'Płatności admin', private: true });
    t.store.write({ title: 'Logo', body: 'Purple colour.' });
    const hits = t.store.search('platnosc karta');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].title, 'Płatności kartą');
    assert.equal(t.store.search('płatności', { includePrivate: true }).length, 2);
    assert.deepEqual(t.store.search(''), []);
    assert.deepEqual(t.store.search('"; DROP TABLE notes; --'), []);
  } finally {
    t.done();
  }
});

test('ranking: title, importance and recency raise the score', () => {
  let now = Date.parse('2026-06-01T00:00:00Z');
  const t = fresh(() => now);
  try {
    t.store.write({ title: 'Old entry about cache', body: 'cache cache cache' });
    now = Date.parse('2026-12-01T00:00:00Z');
    t.store.write({ title: 'Cache', body: 'Redis as a cache.', importance: 5 });
    const hits = t.store.search('cache', { explain: true });
    assert.equal(hits[0].title, 'Cache');
    assert.ok(hits[0].explain.recency > hits[1].explain.recency);
  } finally {
    t.done();
  }
});

test('supersede: old note closed, new one points to it, history kept', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'Hosting', type: 'decision', body: 'Netlify.' });
    const r = t.store.supersede('Hosting', { title: 'Hosting (Vercel)', body: 'Vercel.' }, 'better edge functions');
    const old = t.store.read('Hosting');
    assert.equal(old.status, 'outdated');
    assert.equal(old.superseded_by, 'Hosting (Vercel)');
    assert.ok(old.valid_to);
    const nw = t.store.read('Hosting (Vercel)');
    assert.equal(nw.type, 'decision');
    assert.ok(nw.links.some((l) => l.rel === 'supersedes' && l.target === old.id));
    assert.deepEqual(t.store.search('hosting').map((h) => h.title), ['Hosting (Vercel)']);
    assert.equal(t.store.history('Hosting').length, 1);
    assert.match(t.store.readVersion('Hosting', t.store.history('Hosting')[0].version), /status: active/);
    assert.equal(r.superseded, old.id);
  } finally {
    t.done();
  }
});

test('update: observations, tags, versioning', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'API', body: 'REST.' });
    t.store.update('API', { observations: [{ category: 'fact', text: 'limit 100 requests/min' }], addTags: ['backend'], importance: 4 });
    const n = t.store.read('API');
    assert.equal(n.importance, 4);
    assert.ok(n.tags.includes('backend'));
    assert.equal(n.observations[0].text, 'limit 100 requests/min');
    assert.equal(t.store.history('API').length, 1);
  } finally {
    t.done();
  }
});

test('sync: hand-written files are indexed, deleted ones vanish, unchanged ones skipped', () => {
  const t = fresh();
  try {
    const f = join(t.dir, 'memory', 'hand.md');
    writeFileSync(f, '---\ntitle: Hand written\ntags: [a]\n---\nWritten in Obsidian [[Other]].');
    assert.equal(t.store.sync().changed, 1);
    assert.equal(t.store.sync().changed, 0);
    assert.equal(t.store.read('Hand written').links[0].target_title, 'Other');
    rmSync(f);
    t.store.sync();
    assert.equal(t.store.read('Hand written'), null);
  } finally {
    t.done();
  }
});

test('notes without frontmatter: title from heading or file name, space from folder', () => {
  const t = fresh();
  try {
    mkdirSync(join(t.dir, 'memory', 'tech'), { recursive: true });
    writeFileSync(join(t.dir, 'memory', 'tech', 'db.md'), '# Database\nPostgres.');
    writeFileSync(join(t.dir, 'memory', 'loose.md'), 'No heading.');
    t.store.sync();
    assert.equal(t.store.read('Database').space, 'tech');
    assert.equal(t.store.read('loose').title, 'loose');
  } finally {
    t.done();
  }
});

test('legacy Polish values from Pracownia are mapped on read and write', () => {
  const t = fresh();
  try {
    mkdirSync(join(t.dir, 'memory', 'technika'), { recursive: true });
    writeFileSync(join(t.dir, 'memory', 'technika', 'stary.md'), '---\ntitle: Stary hosting\ntype: decyzja\nstatus: przestarzała\n---\nNetlify.\n\n- zastępuje [[Bardzo stary]]');
    writeFileSync(join(t.dir, 'memory', 'nowy.md'), '---\ntitle: Nowy hosting\ntype: decyzja\nspace: technika\n---\nCloudflare.\n\n- zależy_od [[Konto]]');
    t.store.sync();
    const old = t.store.read('Stary hosting');
    assert.deepEqual([old.type, old.space, old.status], ['decision', 'tech', 'outdated']);
    assert.equal(old.links[0].rel, 'supersedes');
    assert.equal(t.store.read('Nowy hosting').links[0].rel, 'depends_on');
    assert.deepEqual(t.store.search('hosting').map((h) => h.title), ['Nowy hosting']);
    const w = t.store.write({ title: 'Paleta', type: 'wiedza', space: 'wygląd', body: 'Fiolet.' });
    assert.deepEqual([w.note.type, w.note.space], ['knowledge', 'design']);
  } finally {
    t.done();
  }
});

test('brief: fits the budget, pinned first, no private notes', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'Working rules', body: 'Always tests.', pinned: true });
    t.store.write({ title: 'Secret', body: 'hidden', private: true, pinned: true });
    for (let i = 0; i < 40; i++) t.store.write({ title: `Decision ${i}`, type: 'decision', body: 'x '.repeat(200) });
    const b = t.store.brief({ query: 'tests', budget: 400 });
    assert.ok(b.tokens <= 400, `brief ${b.tokens} tokens`);
    assert.ok(b.text.indexOf('Working rules') > 0);
    assert.ok(!b.text.includes('Secret'));
  } finally {
    t.done();
  }
});

test('index: generated with spaces, types and the outdated list', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'A', type: 'decision', space: 'tech', body: 'a' });
    t.store.write({ title: 'B', body: 'b' });
    t.store.supersede('B', { title: 'B2', body: 'b2' });
    t.store.regenerateIndex();
    const idx = readFileSync(join(t.dir, 'memory', 'INDEX.md'), 'utf8');
    assert.match(idx, /## Tech[\s\S]*### Decision[\s\S]*\[\[A\]\]/);
    assert.match(idx, /Outdated and archived \(1\)[\s\S]*B: superseded by \[\[B2\]\]/);
    t.store.sync();
    assert.equal(t.store.read('INDEX'), null, 'the index is not indexed as a note');
  } finally {
    t.done();
  }
});

test('graph and stats', () => {
  const t = fresh();
  try {
    t.store.write({ title: 'X', body: 'See [[Y]] and [[Missing]].' });
    t.store.write({ title: 'Y', body: 'y' });
    const g = t.store.graph();
    assert.equal(g.nodes.length, 2);
    assert.deepEqual(g.links.map((l) => [l.target, l.title]).sort(), [[null, 'Missing'], ['y', 'Y']].sort());
    assert.equal(t.store.stats().total, 2);
  } finally {
    t.done();
  }
});

test('resilience: the index rebuilds from files after the database is deleted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mindbase-test-'));
  try {
    let s = new MemoryStore({ projectDir: dir });
    s.write({ title: 'Durable', body: 'stays' });
    s.close();
    rmSync(join(dir, '.mindbase', 'memory.db'));
    rmSync(join(dir, '.mindbase', 'memory.db-wal'), { force: true });
    rmSync(join(dir, '.mindbase', 'memory.db-shm'), { force: true });
    s = new MemoryStore({ projectDir: dir });
    s.sync();
    assert.equal(s.search('durable')[0].title, 'Durable');
    s.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compact brief matches Polish context and respects Windows note metadata', () => {
  const t = fresh();
  try {
    writeFileSync(join(t.store.memoryDir, 'hidden.md'), '\uFEFF---\ntitle: Hidden context\nprivate: true\n---\nsecret');
    t.store.write({ title: 'Context usage', body: 'Token counts' });
    t.store.sync();
    const b = t.store.brief({ query: 'ile kontekstu', compact: true });
    assert.match(b.text, /Related to the task\n- \[\[Context usage\]\]/);
    assert.doesNotMatch(b.text, /secret|Hidden|memory_read/);
    assert.equal(t.store.brief({ budget: 1 }).tokens, 0);
  } finally {
    t.done();
  }
});
