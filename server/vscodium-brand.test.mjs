import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brandVSCodium, isBranded, BRAND } from './vscodium-brand.mjs';

function fakeVSCodium() {
  const dir = mkdtempSync(join(tmpdir(), 'mb-vsc-'));
  for (const d of ['resources/server', 'out/media', 'out/vs/workbench/browser/media', 'out/vs/workbench/browser/parts/editor/media']) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, 'product.json'), JSON.stringify({ nameShort: 'VSCodium', nameLong: 'VSCodium', applicationName: 'codium', dataFolderName: '.vscode-oss', serverApplicationName: 'codium-server', licenseUrl: 'https://github.com/VSCodium/vscodium/blob/master/LICENSE' }));
  writeFileSync(join(dir, 'resources/server/manifest.json'), JSON.stringify({ name: 'VSCodium', short_name: 'VSCodium', icons: [{ src: 'code-192.png' }] }));
  mkdirSync(join(dir, 'out/vs/code/browser/workbench'), { recursive: true });
  writeFileSync(join(dir, 'out/vs/code/browser/workbench/workbench.js'), 'else r_={nameShort:"VSCodium",nameLong:"VSCodium",applicationName:"codium",dataFolderName:".vscode-oss"}');
  writeFileSync(join(dir, 'out/server-main.js'), 'fo={nameShort:"VSCodium",nameLong:"VSCodium",applicationName:"codium"}');
  writeFileSync(join(dir, 'out/nls.messages.json'), JSON.stringify(['Please reload VSCodium.', 'See https://github.com/VSCodium/vscodium', "VSCodium's opener", 'id vscodium.VSCodium']));
  for (const f of ['resources/server/favicon.ico', 'resources/server/code-192.png', 'resources/server/code-512.png', 'out/media/code-icon.svg', 'out/media/letterpress-dark.svg', 'out/vs/workbench/browser/parts/editor/media/letterpress-light.svg']) writeFileSync(join(dir, f), 'vscodium');
  return dir;
}

test('VSCodium gets the Mindbase name and logo, and keeps its working names', () => {
  const dir = fakeVSCodium();
  try {
    assert.equal(brandVSCodium(dir), true);
    const p = JSON.parse(readFileSync(join(dir, 'product.json'), 'utf8'));
    assert.equal(p.nameShort, 'Mindbase');
    assert.equal(p.nameLong, BRAND.nameLong);
    assert.equal(p.applicationName, 'codium', 'application name unchanged');
    assert.equal(p.dataFolderName, '.vscode-oss', 'data folder unchanged');
    assert.equal(p.serverApplicationName, 'codium-server');
    assert.match(p.licenseUrl, /VSCodium/, 'license reference stays');
    const m = JSON.parse(readFileSync(join(dir, 'resources/server/manifest.json'), 'utf8'));
    assert.equal(m.short_name, 'Mindbase');
    assert.deepEqual(m.icons, [{ src: 'code-192.png' }]);
    const ico = readFileSync(join(dir, 'resources/server/favicon.ico'));
    assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], 'favicon is an icon file');
    assert.deepEqual([...readFileSync(join(dir, 'resources/server/code-512.png')).subarray(1, 4)], [0x50, 0x4e, 0x47], 'PNG');
    assert.match(readFileSync(join(dir, 'out/media/code-icon.svg'), 'utf8'), /M7 23 V9 L16 18 L25 9 V23/);
    assert.match(readFileSync(join(dir, 'out/media/letterpress-dark.svg'), 'utf8'), /opacity="0.3"/);
    assert.match(readFileSync(join(dir, 'out/vs/workbench/browser/parts/editor/media/letterpress-light.svg'), 'utf8'), /M7 23/);
    const wb = readFileSync(join(dir, 'out/vs/code/browser/workbench/workbench.js'), 'utf8');
    assert.equal(wb, 'else r_={nameShort:"Mindbase",nameLong:"Mindbase Code",applicationName:"codium",dataFolderName:".vscode-oss"}', 'bundled product names');
    assert.match(readFileSync(join(dir, 'out/server-main.js'), 'utf8'), /nameShort:"Mindbase",nameLong:"Mindbase Code",applicationName:"codium"/);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'out/nls.messages.json'), 'utf8')), ['Please reload Mindbase Code.', 'See https://github.com/VSCodium/vscodium', "Mindbase Code's opener", 'id vscodium.VSCodium'], 'messages renamed, links and ids kept');
    assert.ok(isBranded(dir));
    assert.equal(brandVSCodium(dir), false, 'second run changes nothing');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a folder without VSCodium is left alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-vsc-'));
  try {
    assert.equal(brandVSCodium(dir), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a copy branded by the first version also gets the names in its bundles', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-vsc-'));
  try {
    mkdirSync(join(dir, 'out'), { recursive: true });
    writeFileSync(join(dir, 'product.json'), JSON.stringify({ nameShort: 'Mindbase', nameLong: 'Mindbase Code', mindbaseBranding: 1 }));
    writeFileSync(join(dir, 'out/server-main.js'), 'x={nameShort:"VSCodium",nameLong:"VSCodium",applicationName:"codium"}');
    assert.equal(brandVSCodium(dir), true);
    assert.match(readFileSync(join(dir, 'out/server-main.js'), 'utf8'), /nameShort:"Mindbase",nameLong:"Mindbase Code"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
