// Puts the VSCodium web server that ships inside the installer into build/vscodium (electron-builder copies it to
// resources/vscodium). The version is pinned in build/vscodium.json, so every build bundles the same verified files.
//   npm run vscodium               download the pinned version (does nothing if it is already unpacked)
//   npm run vscodium -- --latest   pin the newest VSCodium release, then download it
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readJson, writeJson } from '../server/util.mjs';
import { releaseUrl, latestRelease, fetchSha256, downloadFile, sha256, untar, findRoot } from '../server/vscodium-fetch.mjs';
import { brandVSCodium } from '../server/vscodium-brand.mjs';
import { installMenus } from './vscodium-menus.mjs';
import { cpSync } from 'node:fs';

const BUILD = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'build');
const PIN = join(BUILD, 'vscodium.json');
const DIR = join(BUILD, 'vscodium');

// version.json is written last, so a folder left by a failed run never counts as unpacked.
export const isUnpacked = (dir, version) => existsSync(join(dir, 'out', 'server-main.js')) && readJson(join(dir, 'version.json'), {}).version === version;

export async function fetchPinned(pin, dir = DIR) {
  if (isUnpacked(dir, pin.version)) {
    console.log(`VSCodium ${pin.version} is already in ${dir}`);
    return;
  }
  const base = dirname(dir);
  const archive = join(base, `${pin.asset}.part`);
  const tmp = `${dir}.tmp`;
  const head = await fetch(releaseUrl(pin.version, pin.asset), { method: 'HEAD', headers: { 'user-agent': 'mindbase' } });
  const size = Number(head.headers.get('content-length'));
  if (!head.ok || !size) throw new Error(`Cannot find ${pin.asset} in VSCodium ${pin.version} (${head.status})`);
  console.log(`Downloading VSCodium ${pin.version} (${Math.round(size / 1048576)} MB)`);
  let shown = 0;
  await downloadFile(releaseUrl(pin.version, pin.asset), archive, size, (received) => {
    const tenth = Math.floor((received / size) * 10);
    if (tenth > shown) {
      shown = tenth;
      console.log(`  ${tenth * 10}%`);
    }
  });
  const got = await sha256(archive);
  if (got !== pin.sha256.toLowerCase()) {
    rmSync(archive, { force: true });
    throw new Error(`checksum mismatch for ${pin.asset}: expected ${pin.sha256}, got ${got}`);
  }
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  console.log('Unpacking…');
  await untar(archive, tmp);
  const root = findRoot(tmp);
  if (!root) throw new Error('The package does not contain the VSCodium server.');
  rmSync(dir, { recursive: true, force: true });
  renameSync(root, dir);
  writeJson(join(dir, 'version.json'), { version: pin.version });
  rmSync(tmp, { recursive: true, force: true });
  rmSync(archive, { force: true });
  console.log(`VSCodium ${pin.version} is ready in ${dir}`);
}

async function pinLatest() {
  const rel = await latestRelease();
  if (!rel.sha256Url) throw new Error(`VSCodium ${rel.version} publishes no checksum for ${rel.asset}; not pinning it.`);
  const pin = { version: rel.version, asset: rel.asset, sha256: await fetchSha256(rel.sha256Url) };
  const prev = readJson(PIN, null);
  writeJson(PIN, pin);
  console.log(prev?.version === pin.version ? `Already pinned to VSCodium ${pin.version}` : `Pinned VSCodium ${pin.version}${prev ? ` (was ${prev.version})` : ''}`);
  return pin;
}

async function main() {
  const pin = process.argv.includes('--latest') ? await pinLatest() : readJson(PIN, null);
  if (!pin) throw new Error('build/vscodium.json is missing: run npm run vscodium -- --latest first');
  await fetchPinned(pin);
  cpSync(join(BUILD, '..', 'electron', 'workbench'), join(DIR, 'extensions', 'mindbase'), { recursive: true });
  if (brandVSCodium(DIR)) console.log('Gave VSCodium the Mindbase name and logo (Mindbase Code)');
  installMenus(DIR);
  if (existsSync(DIR)) console.log(`Size on disk: ${Math.round(dirSize(DIR) / 1048576)} MB`);
}

function dirSize(p) {
  const st = statSync(p);
  return st.isDirectory() ? readdirSync(p).reduce((n, e) => n + dirSize(join(p, e)), 0) : st.size;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    console.error(`fetch-vscodium: ${e.message}`);
    process.exit(1);
  });
}
