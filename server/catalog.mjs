// Plugins and skills: what is installed, what the marketplaces offer, what each item contains.
import { readdirSync, existsSync, statSync, cpSync, renameSync, rmSync, mkdirSync, symlinkSync, writeFileSync, lstatSync, unlinkSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { scanSkillDir } from './skillscan.mjs';
import { join, resolve, basename, sep } from 'node:path';
import { PLUGINS_DIR, GLOBAL_SKILLS_DIR, LIBRARY_DIR, CACHE_DIR, readJson, readText, parseFrontmatter, runClaude, slugify } from './util.mjs';
import { httpError } from './projects.mjs';

const MARKET_DIR = join(PLUGINS_DIR, 'marketplaces');
const GIT_IMPORT_DIR = join(CACHE_DIR, 'skill-imports');
const BUNDLED_SKILLS = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills-library');
const est = (s) => Math.ceil(String(s || '').length / 4);

function safeDirs(d) {
  try {
    return readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => e.name);
  } catch {
    return [];
  }
}
function files(d, ext) {
  try {
    return readdirSync(d).filter((f) => f.endsWith(ext));
  } catch {
    return [];
  }
}

export function readSkill(dir) {
  const text = readText(join(dir, 'SKILL.md'));
  if (!text) return null;
  const { data } = parseFrontmatter(text);
  return { name: data.name || basename(dir), description: data.description || '', dir };
}

function readMdItems(dir) {
  return files(dir, '.md').map((f) => {
    const { data } = parseFrontmatter(readText(join(dir, f)));
    return { name: data.name || f.replace(/\.md$/, ''), description: data.description || '' };
  });
}

// Inspect a plugin folder: skills, commands, agents, hooks, MCP and LSP servers, and an always-on token estimate.
export function inspectPluginDir(root, entry = {}) {
  if (!root || !existsSync(root)) return null;
  const manifest = readJson(join(root, '.claude-plugin', 'plugin.json'), {});
  const skillDirs = [];
  const listed = entry.skills || manifest.skills;
  if (Array.isArray(listed)) {
    for (const s of listed) {
      const p = resolve(root, s);
      if (existsSync(join(p, 'SKILL.md'))) skillDirs.push(p);
      else for (const c of safeDirs(p)) skillDirs.push(join(p, c));
    }
  } else {
    const base = typeof listed === 'string' ? resolve(root, listed) : join(root, 'skills');
    for (const c of safeDirs(base)) skillDirs.push(join(base, c));
  }
  const skills = skillDirs.map(readSkill).filter(Boolean);
  const commands = readMdItems(join(root, 'commands'));
  const agents = readMdItems(join(root, 'agents'));

  let hooksDef = manifest.hooks;
  if (typeof hooksDef === 'string') hooksDef = readJson(resolve(root, hooksDef), {});
  if (!hooksDef) hooksDef = readJson(join(root, 'hooks', 'hooks.json'), {});
  const hooks = Object.keys(hooksDef?.hooks || hooksDef || {}).filter((k) => /^[A-Z]/.test(k));

  let mcp = manifest.mcpServers;
  if (typeof mcp === 'string') mcp = readJson(resolve(root, mcp), {}).mcpServers || {};
  if (!mcp) mcp = readJson(join(root, '.mcp.json'), {}).mcpServers || readJson(join(root, '.mcp.json'), {});
  let lsp = manifest.lspServers;
  if (typeof lsp === 'string') lsp = readJson(resolve(root, lsp), {});
  if (!lsp) lsp = readJson(join(root, '.lsp.json'), {});

  const alwaysOn =
    skills.reduce((n, s) => n + est(s.name + s.description) + 8, 0) +
    agents.reduce((n, a) => n + est(a.name + a.description) + 8, 0) +
    commands.reduce((n, c) => n + est(c.name + c.description) + 6, 0);

  return {
    name: manifest.name,
    description: manifest.description,
    version: manifest.version,
    license: manifest.license,
    skills: skills.map(({ name, description }) => ({ name, description })),
    commands,
    agents,
    hooks,
    mcp: Object.keys(mcp || {}),
    lsp: Object.keys(lsp || {}),
    tokens: alwaysOn,
  };
}

function marketplaces() {
  return safeDirs(MARKET_DIR)
    .map((dirName) => {
      const root = join(MARKET_DIR, dirName);
      const m = readJson(join(root, '.claude-plugin', 'marketplace.json'), null);
      return m ? { dirName, root, name: m.name || dirName, owner: m.owner?.name, plugins: m.plugins || [] } : null;
    })
    .filter(Boolean);
}

function installedMap() {
  const data = readJson(join(PLUGINS_DIR, 'installed_plugins.json'), { plugins: {} });
  const map = {};
  for (const [id, entries] of Object.entries(data.plugins || {})) {
    const e = entries.find((x) => x.scope === 'user') || entries[0];
    if (e) map[id] = e;
  }
  return map;
}

const detailCache = new Map();

// Everything the UI needs for the plugin screens. Installed plugins get full details; catalog entries get
// details when their source sits inside the marketplace clone.
export function listPlugins({ installedOnly = false } = {}) {
  const installed = installedMap();
  const out = [];
  const seen = new Set();
  for (const mk of marketplaces()) {
    for (const entry of mk.plugins) {
      const id = `${entry.name}@${mk.name}`;
      seen.add(id);
      const inst = installed[id];
      if (installedOnly && !inst) continue;
      let details = null;
      const key = inst ? inst.installPath : `${mk.root}:${entry.name}`;
      if (detailCache.has(key)) details = detailCache.get(key);
      else {
        if (inst) details = inspectPluginDir(inst.installPath, entry);
        else if (typeof entry.source === 'string') details = inspectPluginDir(resolve(mk.root, entry.source), entry);
        detailCache.set(key, details);
      }
      out.push({
        id,
        name: entry.name,
        marketplace: mk.name,
        description: entry.description || details?.description || '',
        category: entry.category || entry.tags?.[0] || entry.keywords?.[0] || '',
        author: entry.author?.name || mk.owner || '',
        homepage: entry.homepage || entry.repository || '',
        installed: !!inst,
        version: inst?.version || entry.version || details?.version,
        details,
      });
    }
  }
  for (const [id, inst] of Object.entries(installed)) {
    if (seen.has(id)) continue;
    const details = inspectPluginDir(inst.installPath);
    out.push({ id, name: id.split('@')[0], marketplace: id.split('@')[1], description: details?.description || '', installed: true, version: inst.version, details });
  }
  return out;
}

export function invalidatePluginCache() {
  detailCache.clear();
}

// Installed for the user but switched off there: Mindbase sessions turn each plugin on per project through
// `--settings enabledPlugins`, so it does not also load in every plain `claude` CLI session.
export async function installPlugin(id, run = runClaude) {
  if (!/^[\w.-]+@[\w.-]+$/.test(id)) throw httpError(400, 'Invalid plugin id');
  await run(['plugin', 'install', id, '--scope', 'user', '-y'], { timeoutMs: 600000 });
  await run(['plugin', 'disable', id, '--scope', 'user'], { timeoutMs: 120000 });
  invalidatePluginCache();
}

export async function uninstallPlugin(id) {
  if (!/^[\w.-]+@[\w.-]+$/.test(id)) throw httpError(400, 'Invalid plugin id');
  await runClaude(['plugin', 'uninstall', id, '--scope', 'user'], { timeoutMs: 300000 });
  invalidatePluginCache();
}

export async function addMarketplace(source) {
  if (!/^[\w.-]+\/[\w.-]+$|^https:\/\/\S+$/.test(source)) throw httpError(400, 'Enter owner/repo or an https URL');
  await runClaude(['plugin', 'marketplace', 'add', source], { timeoutMs: 600000 });
  invalidatePluginCache();
}

export async function updateMarketplaces() {
  await runClaude(['plugin', 'marketplace', 'update'], { timeoutMs: 600000 });
  invalidatePluginCache();
}

// ---- Skills ----

export function listSkills() {
  const global = safeDirs(GLOBAL_SKILLS_DIR)
    .filter((d) => !d.startsWith('.') && d !== 'synced')
    .map((d) => readSkill(join(GLOBAL_SKILLS_DIR, d)))
    .filter(Boolean)
    .map((s) => ({ ...s, where: 'global', tokens: est(s.name + s.description) + 8 }));
  const library = safeDirs(LIBRARY_DIR)
    .map((d) => readSkill(join(LIBRARY_DIR, d)))
    .filter(Boolean)
    .map((s) => ({ ...s, folder: basename(s.dir), where: 'library', tokens: est(s.name + s.description) + 8 }));
  return { global, library };
}

let importableCache = null;

// Skills found inside marketplace clones (skill repos and plugin repos) that can be copied into the library.
export function listImportableSkills() {
  if (importableCache) return importableCache;
  const found = [];
  const walk = (dir, depth, market) => {
    if (depth > 5) return;
    if (existsSync(join(dir, 'SKILL.md'))) {
      const s = readSkill(dir);
      if (s) found.push({ ...s, marketplace: market, tokens: est(s.name + s.description) + 8 });
      return;
    }
    for (const c of safeDirs(dir)) {
      if (c.startsWith('.') || c === 'node_modules') continue;
      walk(join(dir, c), depth + 1, market);
    }
  };
  for (const mk of marketplaces()) walk(mk.root, 0, mk.name);
  const inLibrary = new Set(safeDirs(LIBRARY_DIR));
  importableCache = found.map((s) => ({ ...s, imported: inLibrary.has(basename(s.dir)) }));
  return importableCache;
}

function assertInside(base, p) {
  const r = resolve(p);
  if (!r.toLowerCase().startsWith(resolve(base).toLowerCase() + sep)) throw httpError(400, 'Path outside the allowed folder');
  return r;
}

function importSource(dir) {
  for (const base of [MARKET_DIR, GIT_IMPORT_DIR]) {
    try {
      return assertInside(base, dir);
    } catch {
      // try the next allowed base
    }
  }
  throw httpError(400, 'Skills can be imported only from a marketplace or a fetched repository');
}

export function scanSkill(dir) {
  return scanSkillDir(importSource(dir));
}

// Every import is scanned. A high-risk skill needs an explicit confirmation after the user read the findings.
export function importSkill(dir, { acceptRisk = false } = {}) {
  const src = importSource(dir);
  if (!existsSync(join(src, 'SKILL.md'))) throw httpError(400, 'This is not a skill folder (no SKILL.md)');
  const scan = scanSkillDir(src);
  if (scan.level === 'high' && !acceptRisk) {
    const e = httpError(409, `The security scan flagged this skill: ${scan.findings.filter((f) => f.severity === 'high').map((f) => f.why).join('; ')}. Read it before importing.`);
    e.scan = scan;
    throw e;
  }
  const dest = join(LIBRARY_DIR, basename(src));
  if (existsSync(dest)) throw httpError(409, `Skill "${basename(src)}" is already in the library`);
  cpSync(src, dest, { recursive: true });
  importableCache = null;
  return { ...readSkill(dest), scan };
}

// Fetch a public Git repository (GitHub, GitLab, Codeberg…) and list the skills in it, each with a security scan.
export async function fetchSkillRepo(url) {
  const m = /^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([\w.\/-]+))?\/?$/.exec(String(url || '').trim());
  if (!m) throw httpError(400, 'Enter a repository URL like https://github.com/owner/repo');
  const [, host, owner, repo] = m;
  const dest = join(GIT_IMPORT_DIR, slugify(`${host}-${owner}-${repo}`));
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(GIT_IMPORT_DIR, { recursive: true });
  await new Promise((res, rej) =>
    execFile('git', ['clone', '--depth', '1', `https://${host}/${owner}/${repo}.git`, dest], { windowsHide: true, timeout: 300000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, _o, er) =>
      e ? rej(httpError(400, String(er || e.message).trim().slice(0, 400))) : res(),
    ),
  );
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 6 || found.length > 300) return;
    if (existsSync(join(dir, 'SKILL.md'))) {
      const s = readSkill(dir);
      if (s) found.push({ ...s, tokens: est(s.name + s.description) + 8, imported: existsSync(join(LIBRARY_DIR, basename(dir))), scan: scanSkillDir(dir) });
      return;
    }
    for (const c of safeDirs(dir)) if (!c.startsWith('.') && c !== 'node_modules') walk(join(dir, c), depth + 1);
  };
  walk(dest, 0);
  return { source: `${owner}/${repo}`, skills: found };
}

// Bundled skill packs (skills-library/) go into the library on start, and again when their version goes up.
export function seedBundledSkills() {
  const ver = (dir) => Number(/^\s+version:\s*(\d+)/m.exec(readText(join(dir, 'SKILL.md')))?.[1] || 0);
  let added = 0;
  for (const name of safeDirs(BUNDLED_SKILLS)) {
    const src = join(BUNDLED_SKILLS, name);
    if (!existsSync(join(src, 'SKILL.md'))) continue;
    const dest = join(LIBRARY_DIR, name);
    if (existsSync(dest) && ver(dest) >= ver(src)) continue;
    cpSync(src, dest, { recursive: true, force: true });
    added += 1;
  }
  if (added) importableCache = null;
  return added;
}

// Global skills load in every Claude session; library skills load only in projects that enable them.
export function moveSkill(folder, to) {
  if (!/^[\w.-]+$/.test(folder)) throw httpError(400, 'Invalid name');
  const [from, dest] = to === 'library' ? [GLOBAL_SKILLS_DIR, LIBRARY_DIR] : [LIBRARY_DIR, GLOBAL_SKILLS_DIR];
  const src = join(from, folder);
  if (!existsSync(src)) throw httpError(404, 'No such skill');
  if (existsSync(join(dest, folder))) throw httpError(409, 'A skill with this name already exists there');
  renameSync(src, join(dest, folder));
  importableCache = null;
}

export function deleteLibrarySkill(folder) {
  if (!/^[\w.-]+$/.test(folder)) throw httpError(400, 'Invalid name');
  rmSync(join(LIBRARY_DIR, folder), { recursive: true, force: true });
  importableCache = null;
}

// Build <project>/.mindbase/skillpack as a plugin whose skills are junctions to the chosen library skills.
// extraDirs: absolute skill folders contributed by enabled Mindbase extensions.
export function buildSkillPack(projectDir, folders, extraDirs = []) {
  const pack = join(projectDir, '.mindbase', 'skillpack');
  // Unlink the junctions first: on Windows, rmSync({ recursive }) of the Node inside Electron follows a junction and
  // deletes the skill folder it points to (library skills and extension skills lost their SKILL.md this way).
  for (const n of safeDirs(join(pack, 'skills'))) {
    const link = join(pack, 'skills', n);
    try {
      if (lstatSync(link).isSymbolicLink()) unlinkSync(link);
    } catch {}
  }
  rmSync(pack, { recursive: true, force: true });
  const chosen = (folders || []).filter((f) => existsSync(join(LIBRARY_DIR, f, 'SKILL.md')));
  const extra = extraDirs.filter((d) => existsSync(join(d, 'SKILL.md')));
  if (!chosen.length && !extra.length) return null;
  mkdirSync(join(pack, '.claude-plugin'), { recursive: true });
  mkdirSync(join(pack, 'skills'), { recursive: true });
  writeFileSync(
    join(pack, '.claude-plugin', 'plugin.json'),
    JSON.stringify({ name: 'mindbase', version: '1.0.0', description: 'Skills chosen for this project in Mindbase' }),
  );
  for (const f of chosen) symlinkSync(join(LIBRARY_DIR, f), join(pack, 'skills', f), 'junction');
  for (const d of extra) {
    const name = basename(d);
    if (!existsSync(join(pack, 'skills', name))) symlinkSync(d, join(pack, 'skills', name), 'junction');
  }
  return pack;
}

export function pluginIdsForToggles() {
  return Object.keys(installedMap());
}
