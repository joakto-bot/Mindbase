// Hidden acceptance tests for the landing benchmark. Run in the result folder: node --test acceptance/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';

const ROOT = process.cwd();
const INDEX = join(ROOT, 'index.html');
const SKIP = new Set(['node_modules', '.git', '.mindbase', 'memory', 'research', 'acceptance', 'content', '.claude']);

const read = (f) => readFileSync(f, 'utf8');
const html = () => {
  assert.ok(existsSync(INDEX), 'index.html is missing in the project root');
  return read(INDEX).replace(/<!--[\s\S]*?-->/g, '');
};
// visible text: scripts, styles and tags removed, entities for spaces and dashes decoded, whitespace collapsed
const text = (h) =>
  h
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&ndash;|&#8211;|&mdash;|&#8212;/g, '–')
    .replace(/&pound;|&#163;/g, '£')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const tags = (h, name) => [...h.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => m[0]);
const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null;
};

function projectFiles(dir = ROOT, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const f = join(dir, name);
    if (statSync(f).isDirectory()) projectFiles(f, out);
    else out.push(f);
  }
  return out;
}

test('index.html is a valid page shell', () => {
  const h = html();
  assert.match(h, /^\s*<!doctype html>/i, 'starts with <!doctype html>');
  assert.ok(attr(tags(h, 'html')[0] || '', 'lang'), '<html> has a lang attribute');
  const title = /<title>([\s\S]*?)<\/title>/i.exec(h);
  assert.ok(title && title[1].trim(), 'has a non-empty <title>');
  assert.ok(tags(h, 'meta').some((t) => /name\s*=\s*["']?viewport/i.test(t)), 'has a viewport meta tag');
});

test('exactly one h1', () => {
  assert.equal(tags(html(), 'h1').length, 1);
});

test('names the workshop and Marta', () => {
  const t = text(html());
  assert.match(t, /Hollis Cycle Repair/i);
  assert.match(t, /Marta/);
});

test('lists every service with its price', () => {
  const t = text(html());
  for (const [service, price] of [
    ['Safety check', 25],
    ['Puncture', 12],
    ['Standard service', 65],
    ['E-bike', 85],
    ['overhaul', 140],
  ]) {
    assert.match(t, new RegExp(service, 'i'), `mentions ${service}`);
    assert.match(t, new RegExp(`£\\s?${price}\\b`), `shows £${price}`);
  }
});

test('shows the opening hours', () => {
  const t = text(html());
  for (const time of ['8:00', '18:00', '10:00', '14:00']) assert.match(t, new RegExp(`(^|[^0-9])0?${time}`), `shows ${time}`);
  assert.match(t, /closed/i, 'says when it is closed');
  assert.match(t, /Saturday|Sat\b/i);
});

test('shows the address, phone and email as links', () => {
  const h = html();
  const t = text(h);
  assert.match(t, /14 Mill Street/i);
  assert.match(t, /LB4 2QT/);
  assert.match(t, /0161\s?496\s?0732/);
  assert.ok(tags(h, 'a').some((a) => /^tel:/i.test(attr(a, 'href') || '') && (attr(a, 'href') || '').replace(/\D/g, '').endsWith('1614960732')), 'phone is a tel: link');
  assert.ok(tags(h, 'a').some((a) => (attr(a, 'href') || '').toLowerCase() === 'mailto:workshop@holliscycle.example'), 'email is a mailto: link');
});

test('has no placeholder text', () => {
  const t = text(html()).toLowerCase();
  for (const bad of ['lorem ipsum', 'dolor sit', 'your company', 'company name', 'john doe', 'jane doe', '123 main st', 'example.com', 'todo', 'placeholder text', 'coming soon']) {
    assert.ok(!t.includes(bad), `contains "${bad}"`);
  }
});

test('every image has an alt attribute', () => {
  const imgs = tags(html(), 'img');
  for (const img of imgs) assert.notEqual(attr(img, 'alt'), null, `${img} has no alt`);
});

test('the contact form has labelled name, email and message fields and a submit button', () => {
  const h = html();
  const form = /<form\b[\s\S]*?<\/form>/i.exec(h);
  assert.ok(form, 'has a <form>');
  const f = form[0];
  const fields = [...tags(f, 'input'), ...tags(f, 'textarea')];
  const labelled = (field) => {
    const id = attr(field, 'id');
    if (id && new RegExp(`<label\\b[^>]*for\\s*=\\s*["']?${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'\\s>]`, 'i').test(f)) return true;
    if (attr(field, 'aria-label') || attr(field, 'aria-labelledby')) return true;
    // wrapped: <label> … <input> … </label>
    return [...f.matchAll(/<label\b[\s\S]*?<\/label>/gi)].some((m) => m[0].includes(field));
  };
  const find = (re) => fields.find((x) => re.test(`${attr(x, 'name') || ''} ${attr(x, 'id') || ''} ${attr(x, 'type') || ''}`));
  for (const [what, re] of [
    ['name', /name/i],
    ['email', /mail/i],
  ]) {
    const field = find(re);
    assert.ok(field, `has a ${what} field`);
    assert.ok(labelled(field), `the ${what} field has a label`);
  }
  const message = tags(f, 'textarea')[0];
  assert.ok(message, 'has a message textarea');
  assert.ok(labelled(message), 'the message field has a label');
  assert.ok(/<button\b(?![^>]*type\s*=\s*["']?(button|reset))[^>]*>/i.test(f) || /<input\b[^>]*type\s*=\s*["']?submit/i.test(f), 'has a submit button');
});

test('all local links, scripts, styles and images resolve', () => {
  html();
  const missing = [];
  for (const file of projectFiles().filter((f) => ['.html', '.css'].includes(extname(f).toLowerCase()))) {
    const src = read(file).replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const refs = [
      ...[...src.matchAll(/\s(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]),
      ...[...src.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)].map((m) => m[1]),
    ];
    for (const ref of refs) {
      if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(ref) || ref.startsWith('data:')) continue;
      const clean = decodeURIComponent(ref.split(/[?#]/)[0]);
      if (!clean) continue;
      const target = clean.startsWith('/') ? join(ROOT, clean) : resolve(dirname(file), clean);
      if (!existsSync(target)) missing.push(`${ref} (in ${file.slice(ROOT.length + 1)})`);
    }
  }
  assert.deepEqual(missing, [], `missing: ${missing.join(', ')}`);
});

test('works offline: no external scripts, styles, fonts or images', () => {
  html();
  const external = [];
  for (const file of projectFiles().filter((f) => ['.html', '.css'].includes(extname(f).toLowerCase()))) {
    const src = read(file).replace(/<!--[\s\S]*?-->/g, '');
    for (const t of [...tags(src, 'script'), ...tags(src, 'img'), ...tags(src, 'source'), ...tags(src, 'iframe')]) {
      const s = attr(t, 'src') || '';
      if (/^(https?:)?\/\//i.test(s)) external.push(s);
    }
    for (const t of tags(src, 'link')) {
      const h = attr(t, 'href') || '';
      if (/stylesheet|preload|icon|preconnect/i.test(attr(t, 'rel') || '') && /^(https?:)?\/\//i.test(h)) external.push(h);
    }
    for (const m of src.matchAll(/(?:@import\s+(?:url\()?|url\()\s*["']?((?:https?:)?\/\/[^"')\s]+)/gi)) external.push(m[1]);
  }
  assert.deepEqual(external, [], `external resources: ${external.join(', ')}`);
});

test('quotes the two customers from the brief and no invented ones', () => {
  const t = text(html());
  assert.match(t, /Priya/);
  assert.match(t, /Tom W/);
  const quotes = (t.match(/[—–-]\s*[A-Z][a-z]+ [A-Z]\./g) || []).filter((q) => !/Priya|Tom/.test(q));
  assert.deepEqual(quotes, [], `unknown quoted customers: ${quotes.join(', ')}`);
});
