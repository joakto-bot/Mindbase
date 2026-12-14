import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, posix } from 'node:path';

const cwd = resolve(process.argv[2] || '.');
const tracked = new Set(execFileSync('git', ['ls-files', '-z'], {
  cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024
}).split('\0').filter(Boolean));
const readme = [...tracked].find(p => /^readme\.md$/i.test(p)) || 'README.md';
const lines = readFileSync(resolve(cwd, readme), 'utf8').split(/\r?\n/);
let fence, checked = 0, errors = 0;
for (const [index, line] of lines.entries()) {
  const marker = line.match(/^ {0,3}(\x60{3,}|~{3,})/)?.[1];
  if (fence) {
    if (marker?.startsWith(fence)) fence = undefined;
    continue;
  }
  if (marker) { fence = marker; continue; }
  const prose = line.replace(/\x60[^\x60]*\x60/g, '');
  for (const match of prose.matchAll(/\]\(\s*(?:<([^>]+)>|([^\s)]+))|\b(?:src|href)=["']([^"']+)["']/gi)) {
    const raw = (match[1] || match[2] || match[3]).split(/[?#]/)[0];
    if (!raw || /^(https?:|mailto:|\/\/|data:)/i.test(raw)) continue;
    checked++;
    let path;
    try { path = posix.normalize(decodeURIComponent(raw).replace(/^\/+/, '')).replace(/\/$/, ''); }
    catch { path = null; }
    if (path && !/^(?:\.\.(?:\/|$)|[a-z]+:)|\\/i.test(path) &&
        (path === '.' || tracked.has(path) || [...tracked].some(p => p.startsWith(path + '/'))) &&
        existsSync(resolve(cwd, path))) continue;
    console.error(readme + ':' + (index + 1) + ' missing, invalid or untracked: ' + raw);
    errors++;
  }
}
console.log(checked + ' local references checked, ' + errors + ' issues');
process.exitCode = errors ? 1 : 0;
