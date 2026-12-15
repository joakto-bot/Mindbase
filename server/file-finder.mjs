import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

const skip = new Set(['node_modules', 'dist', 'build', 'coverage', 'out', 'target', 'venv', '__pycache__', 'graphify-out']);
const cache = new Map();

async function scan(root) {
  const paths = [], dirs = [''];
  for (let i = 0; i < dirs.length;) {
    const batch = dirs.slice(i, i + 12);
    i += batch.length;
    await Promise.all(batch.map(async dir => {
      const entries = await readdir(join(root, dir), { withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        if (paths.length >= 25000) return;
        if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
        const path = dir + e.name;
        if (e.isDirectory() && !skip.has(e.name) && dirs.length < 5000) dirs.push(path + '/');
        if (e.isFile()) paths.push(path);
      }
    }));
    if (paths.length >= 25000) break;
  }
  return paths.map(path => {
    const name = path.split('/').pop();
    return { path, name: name.toLowerCase(), lower: path.toLowerCase(),
      base: new Set(words(name.replace(/\.[^.]+$/, ''))) };
  });
}

function words(text) {
  return text.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[\p{L}\d]+/gu) || [];
}

const aliases = { czat: 'chat', czatu: 'chat', czacie: 'chat', ustawienia: 'settings',
  ustawieniach: 'settings', ustawień: 'settings', pamięć: 'memory', pamięci: 'memory',
  wtyczki: 'plugins', wtyczek: 'plugins', logowanie: 'login', powitanie: 'welcome',
  pliki: 'files', plików: 'files', projekty: 'projects', motyw: 'theme' };

export async function findFiles(root, query, auto = false) {
  const raw = query.slice(0, 1000).toLowerCase().replaceAll('\\', '/');
  const terms = new Set(words(query.slice(0, 1000)).map(w => Object.hasOwn(aliases, w) ? aliases[w] : w)
    .filter(w => !auto || (w.length >= 4 && !/^(?:test|tests|file|code|this|from|with|page|index|main|make|change|update|mindbase)$/.test(w))));
  if (!terms.size && !raw.includes('.')) return [];
  let item = cache.get(root);
  if (!item || Date.now() >= item.until) {
    if (cache.size >= 6) cache.delete(cache.keys().next().value);
    item = { paths: scan(root), until: Date.now() + 15000 };
    cache.set(root, item);
  }
  const matches = [];
  for (const { path, lower, name, base } of await item.paths) {
    let score = raw.includes(lower) && path.includes('/') ? 100 : 0;
    if (name.includes('.') && raw.includes(name)) score += 50;
    if (!auto && lower.includes(raw)) score += 20;
    for (const term of terms) {
      if (base.has(term)) score += 5;
      else if (!auto && lower.includes(term)) score++;
    }
    if (!score) continue;
    if (lower.startsWith('src/')) score++;
    if (/^(memory|research|bench)\//.test(lower) || name.includes('.test.')) score -= 3;
    if (auto && score < 5) continue;
    matches.push({ path, score });
  }
  return matches.sort((a,b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path))
    .slice(0, auto ? 5 : 20).map(m => m.path);
}
