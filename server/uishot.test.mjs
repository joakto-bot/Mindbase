import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveTarget, normalizeOptions } from './uishot.mjs';
import { validate } from './extensions.mjs';

const dir = mkdtempSync(join(tmpdir(), 'mb-shot-'));
mkdirSync(join(dir, 'dist'));
writeFileSync(join(dir, 'dist', 'index.html'), '<h1>x</h1>');
writeFileSync(join(dir, 'app.jsx'), 'x');
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('ui screenshots: only local dev servers and HTML files inside the project', () => {
  assert.equal(resolveTarget(dir, 'http://localhost:5173/pricing', 4317), 'http://localhost:5173/pricing');
  assert.equal(resolveTarget(dir, 'http://127.0.0.1:3000', 4317), 'http://127.0.0.1:3000');
  assert.equal(resolveTarget(dir, 'dist', 4317), pathToFileURL(join(dir, 'dist', 'index.html')).href);
  assert.equal(resolveTarget(dir, 'dist/index.html', 4317), pathToFileURL(join(dir, 'dist', 'index.html')).href);
  for (const bad of ['https://example.com', 'http://evil.localhost.com/', 'http://192.168.1.4:80/', 'javascript:alert(1)', 'file:///C:/Windows/win.ini', '../outside.html', 'app.jsx', 'missing.html', 'http://127.0.0.1:4317/api/projects', ''])
    assert.throws(() => resolveTarget(dir, bad, 4317), (e) => e.status >= 400, bad);
});

test('ui screenshots: widths are clamped, deduplicated and capped at four', () => {
  assert.deepEqual(normalizeOptions({}), { widths: [390, 1280], screen: 0, full: false });
  assert.deepEqual(normalizeOptions({ widths: [100, 390, 390, 9000, 768, 1024, 1440], screen: -3, full: 1 }), { widths: [320, 390, 2560, 768], screen: 0, full: true });
});

test('extension manifests: MCP servers need a script inside the extension and a free name', () => {
  const ext = mkdtempSync(join(tmpdir(), 'mb-ext-'));
  try {
    mkdirSync(join(ext, 'tools'));
    writeFileSync(join(ext, 'tools', 'srv.mjs'), '');
    const base = { id: 'my-ext', name: 'X' };
    assert.deepEqual(validate(ext, { ...base, mcpServers: { ui: { script: 'tools/srv.mjs' } } }), []);
    assert.equal(validate(ext, { ...base, mcpServers: { memory: { script: 'tools/srv.mjs' } } }).length, 1);
    assert.equal(validate(ext, { ...base, mcpServers: { ui: { script: '../srv.mjs' } } }).length, 1);
    assert.equal(validate(ext, { ...base, mcpServers: { ui: { script: 'tools/none.mjs' } } }).length, 1);
    assert.equal(validate(ext, { ...base, mcpServers: { 'Bad Name': { script: 'tools/srv.mjs' } } }).length, 1);
  } finally {
    rmSync(ext, { recursive: true, force: true });
  }
});
