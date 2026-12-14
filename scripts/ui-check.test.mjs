import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSources } from '../extensions/ui-quality/skills/ui-quality/ui-check.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'extensions', 'ui-quality', 'skills', 'ui-quality', 'ui-check.mjs');
const MCP = join(ROOT, 'extensions', 'ui-quality', 'tools', 'ui-mcp.mjs');
const rules = (files) => checkSources(files).findings.map((f) => f.rule);

const SLOP = `export default function Hero() {
  return (
    <section className="bg-gradient-to-r from-indigo-500 to-purple-600">
      <p className="text-xs uppercase tracking-widest">AI · Speed · Scale</p>
      <h1 className="bg-clip-text text-transparent">Unlock seamless workflows 🚀</h1>
      <p>Trusted by 10,000+ teams worldwide.</p>
      <button className="outline-none">Get started</button>
      <img src="https://via.placeholder.com/600" />
      <div onClick={go}>Open</div>
    </section>
  );
}
`;
const CLEAN = `export default function Hero() {
  return (
    <section className="hero">
      <h1>Coffee roasted on Józefa Street</h1>
      <p>We roast twice a week in a cellar in Kazimierz. Open daily from 7:00.</p>
      <a className="btn" href="/menu">See the December menu</a>
      <img src="/img/roastery.jpg" alt="The roaster in the cellar" />
    </section>
  );
}
`;

test('ui check: a page full of AI-look patterns is reported with the right rules and lines', () => {
  const r = checkSources([{ path: 'src/Hero.jsx', text: SLOP }]);
  const got = new Set(r.findings.map((f) => f.rule));
  for (const rule of ['violet-gradient', 'dot-chrome', 'gradient-text', 'cliche', 'emoji', 'round-number', 'logo-strip', 'generic-button', 'focus-hidden', 'img-alt', 'placeholder-image', 'div-button']) assert.ok(got.has(rule), rule);
  const cl = r.findings.find((f) => f.rule === 'cliche');
  assert.equal(cl.line, 5);
  assert.equal(cl.severity, 'fix');
});

test('ui check: real, specific copy and accessible markup has nothing to fix or check', () => {
  const r = checkSources([{ path: 'src/Hero.jsx', text: CLEAN }, { path: 'src/app.css', text: ':root{--bg:#ffffff;--ink:#111111;--accent:#e10600}\na:focus-visible{outline:2px solid var(--ink)}\nbutton{outline:none}' }]);
  assert.deepEqual(r.findings.filter((f) => f.severity !== 'idea'), []);
});

test('ui check: project-wide patterns need repetition, palettes need both colours in one file', () => {
  const card = '<div className="rounded-2xl shadow-lg p-6">x</div>';
  assert.ok(!rules([{ path: 'a.jsx', text: card }]).includes('card-kit'));
  assert.ok(rules([{ path: 'a.jsx', text: Array(4).fill(card).join('\n') }]).includes('card-kit'));
  // a theme file with a cream background and a terracotta accent
  assert.ok(rules([{ path: 'theme.css', text: ':root{--bg:#f4f1ea;--accent:#d97757}' }]).includes('warm-editorial'));
  // the same colours in two unrelated theme files are not one palette
  assert.ok(!rules([{ path: 'light.css', text: ':root{--bg:#f4f1ea}' }, { path: 'brand.css', text: ':root{--accent:#d97757}' }]).includes('warm-editorial'));
  assert.ok(rules([{ path: 'dark.css', text: ':root{--bg:#0a0a0a;--accent:#c6ff00}' }]).includes('dark-signal'));
  // Inter as the only typeface
  assert.ok(rules([{ path: 'index.html', text: '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap" rel="stylesheet">' }]).includes('inter-only'));
  assert.ok(!rules([{ path: 'index.html', text: '<link href="https://fonts.googleapis.com/css2?family=Inter&family=Fraunces&display=swap" rel="stylesheet">' }]).includes('inter-only'));
  // Tailwind class lists and code strings are not copy
  assert.deepEqual(rules([{ path: 'a.tsx', text: 'const cls = "flex items-center justify-between gap-4 px-6 py-4";\nimport x from "./unlock-seamless.js";' }]), []);
});

test('ui check CLI: exit code follows --fail-on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-uicheck-'));
  try {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'Hero.jsx'), SLOP);
    assert.equal(spawnSync(process.execPath, [CLI, dir]).status, 1);
    assert.equal(spawnSync(process.execPath, [CLI, dir, '--fail-on', 'never']).status, 0);
    writeFileSync(join(dir, 'src', 'Hero.jsx'), CLEAN);
    const ok = spawnSync(process.execPath, [CLI, dir, '--json'], { encoding: 'utf8' });
    assert.equal(ok.status, 0);
    assert.equal(JSON.parse(ok.stdout).files, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ui-quality MCP server: lists its tools, checks files, explains a missing DESIGN.md', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-uimcp-'));
  writeFileSync(join(dir, 'Hero.jsx'), SLOP);
  const env = { ...process.env };
  delete env.MINDBASE_URL;
  const p = spawn(process.execPath, [MCP, '--project', dir], { env });
  const replies = new Map();
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      replies.set(m.id, m);
    }
  });
  const call = (id, method, params) => {
    p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((res) => {
      const t = setInterval(() => replies.has(id) && (clearInterval(t), res(replies.get(id))), 10);
    });
  };
  try {
    assert.equal((await call(1, 'initialize', {})).result.serverInfo.name, 'mindbase-ui-quality');
    const names = (await call(2, 'tools/list', {})).result.tools.map((t) => t.name);
    assert.deepEqual(names, ['ui_direction', 'ui_check', 'ui_screenshot']);
    const dirText = (await call(3, 'tools/call', { name: 'ui_direction', arguments: {} })).result.content[0].text;
    assert.match(dirText, /no DESIGN\.md yet/);
    assert.match(dirText, /## Colour/);
    const check = (await call(4, 'tools/call', { name: 'ui_check', arguments: {} })).result.content[0].text;
    assert.match(check, /Hero\.jsx:5 cliche/);
    const outside = (await call(5, 'tools/call', { name: 'ui_check', arguments: { path: '..' } })).result;
    assert.ok(outside.isError);
    const shot = (await call(6, 'tools/call', { name: 'ui_screenshot', arguments: { target: 'http://localhost:5173' } })).result;
    assert.ok(shot.isError);
    assert.match(shot.content[0].text, /desktop app/);
    writeFileSync(join(dir, 'DESIGN.md'), '# DESIGN.md: Test\n');
    assert.match((await call(7, 'tools/call', { name: 'ui_direction', arguments: {} })).result.content[0].text, /^DESIGN\.md \(follow/);
  } finally {
    p.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
