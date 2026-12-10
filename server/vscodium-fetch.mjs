// Download, verify and unpack the VSCodium web server ("reh-web"). Shared by server/vscodium.mjs (download on first
// use in development) and scripts/fetch-vscodium.mjs (the copy bundled into the installer).
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const ASSET = /^vscodium-reh-web-win32-x64-[\d.]+\.tar\.gz$/;
const API = 'https://api.github.com/repos/VSCodium/vscodium/releases/latest';
const UA = { 'user-agent': 'mindbase' };

export const releaseUrl = (version, asset) => `https://github.com/VSCodium/vscodium/releases/download/${version}/${asset}`;

export async function latestRelease() {
  const r = await fetch(API, { headers: { accept: 'application/vnd.github+json', ...UA } });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const rel = await r.json();
  const asset = rel.assets.find((a) => ASSET.test(a.name));
  if (!asset) throw new Error('This VSCodium release has no Windows web server package.');
  const sum = rel.assets.find((a) => a.name === `${asset.name}.sha256`);
  return { version: rel.tag_name, asset: asset.name, size: asset.size, url: asset.browser_download_url, sha256Url: sum?.browser_download_url || null };
}

// Reads the expected hash from a release's ".sha256" file ("<hex>  <name>").
export async function fetchSha256(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`Checksum download failed (${r.status})`);
  return (await r.text()).trim().split(/\s+/)[0].toLowerCase();
}

// GitHub downloads drop on slow links: resume with a Range request instead of starting over.
export async function downloadFile(url, dest, size, onProgress = () => {}) {
  const partSize = () => (existsSync(dest) ? statSync(dest).size : 0);
  for (let attempt = 1; partSize() < size; attempt++) {
    const from = partSize();
    try {
      const res = await fetch(url, { headers: { ...UA, ...(from ? { range: `bytes=${from}-` } : {}) } });
      if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
      const resumed = res.status === 206;
      const out = createWriteStream(dest, { flags: resumed ? 'a' : 'w' });
      let received = resumed ? from : 0;
      try {
        for await (const chunk of res.body) {
          if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
          received += chunk.length;
          onProgress(received, attempt);
        }
      } finally {
        await new Promise((r) => out.end(r));
      }
    } catch (e) {
      if (attempt >= 8) throw new Error(`The download keeps failing (${e.message}). Try again later.`);
      onProgress(partSize(), attempt + 1);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

export function sha256(file) {
  return new Promise((res, rej) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('end', () => res(h.digest('hex')))
      .on('error', rej);
  });
}

export function untar(file, dest) {
  // Windows 10+ ships bsdtar as tar.exe; Git for Windows' tar also works
  const tar = process.platform === 'win32' && existsSync('C:\\Windows\\System32\\tar.exe') ? 'C:\\Windows\\System32\\tar.exe' : 'tar';
  return new Promise((res, rej) => execFile(tar, ['-xzf', file, '-C', dest], { windowsHide: true, timeout: 600000 }, (e, _o, err) => (e ? rej(new Error(String(err || e.message).slice(0, 300))) : res())));
}

// Finds the folder that holds out/server-main.js inside the extracted archive.
export function findRoot(dir, depth = 0) {
  if (existsSync(join(dir, 'out', 'server-main.js'))) return dir;
  if (depth > 2) return null;
  for (const d of readdirSync(dir)) {
    const p = join(dir, d);
    if (statSync(p).isDirectory()) {
      const r = findRoot(p, depth + 1);
      if (r) return r;
    }
  }
  return null;
}
