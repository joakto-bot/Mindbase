// Mindbase server: REST API + WebSockets on 127.0.0.1, serves the built UI from dist/.
// The desktop app (electron/main.mjs) starts it in-process with startServer(); `node server/index.mjs` runs it alone.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, createReadStream } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { HOME, DATA_DIR, writeJson } from './util.mjs';
import * as projects from './projects.mjs';
import * as catalog from './catalog.mjs';
import * as memory from './memory.mjs';
import * as sessions from './sessions.mjs';
import * as providers from './providers.mjs';
import * as bridge from './openai-bridge.mjs';
import * as accounts from './accounts.mjs';
import * as extensions from './extensions.mjs';
import * as gitsync from './gitsync.mjs';
import * as files from './files.mjs';
import * as terminal from './terminal.mjs';
import * as checkpoints from './checkpoints.mjs';
import * as skilllearn from './skilllearn.mjs';
import * as scheduler from './scheduler.mjs';
import * as gateway from './gateway.mjs';
import * as vscodium from './vscodium.mjs';
import * as usage from './usage.mjs';
import * as uishot from './uishot.mjs';
import { getSettings, saveSettings } from './settings.mjs';
import { allExplanations, explain } from './explain.mjs';
import { MemoryStore } from '../memory-engine/store.mjs';
import { readProfile, PROFILE_FILE } from '../memory-engine/profile.mjs';
import { status as embedStatus } from '../memory-engine/embed.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const EXT_API = join(ROOT, 'server', 'ext-api');

const APPS = {
  filamental: join(HOME, 'AppData', 'Local', 'Filamental', 'filamental.exe'),
  nimbalyst: join(HOME, 'AppData', 'Local', 'Programs', 'Nimbalyst', 'Nimbalyst.exe'),
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm' };

let PORT = 0;
let URL_BASE = '';
let ALLOWED_HOSTS = new Set();
let ALLOWED_ORIGINS = new Set();
let pickFolderHook = null; // the desktop app swaps in its native dialog

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body ?? {}));
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 20_000_000) throw projects.httpError(413, 'Request too large');
  }
  return raw ? JSON.parse(raw) : {};
}

function serveFile(res, file, { cache = 'no-cache', cors = false } = {}) {
  const headers = { 'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': cache };
  if (cors) headers['access-control-allow-origin'] = '*';
  res.writeHead(200, headers);
  res.end(readFileSync(file));
}

function serveStatic(req, res) {
  const url = new URL(req.url, URL_BASE);
  let file = resolve(DIST, `.${decodeURIComponent(url.pathname)}`);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('The UI is not built yet. Run: npm run build');
  }
  serveFile(res, file, { cache: file.endsWith('index.html') ? 'no-store' : 'max-age=31536000, immutable' });
}

function pickFolderFallback() {
  const script = `Add-Type -AssemblyName System.Windows.Forms; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Choose or create the project folder'; $d.UseDescriptionForTitle = $true; $d.ShowNewFolderButton = $true; $f = New-Object System.Windows.Forms.Form -Property @{TopMost = $true; ShowInTaskbar = $false}; if ($d.ShowDialog($f) -eq 'OK') { $d.SelectedPath }`;
  return new Promise((ok) => {
    execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { windowsHide: true, encoding: 'utf8' }, (err, out) => ok(err ? null : out.trim() || null));
  });
}

function openWith(app, path) {
  if (app === 'explorer') {
    const isFile = existsSync(path) && !statSync(path).isDirectory();
    return spawn('explorer.exe', isFile ? [`/select,${path}`] : [path], { detached: true, stdio: 'ignore' }).unref();
  }
  if (app === 'code') return spawn('code', [path], { detached: true, stdio: 'ignore', windowsHide: true, shell: true }).unref();
  if (app === 'url') {
    if (!/^https?:\/\//.test(path)) throw projects.httpError(400, 'Only http(s) links');
    return spawn('explorer.exe', [path], { detached: true, stdio: 'ignore' }).unref();
  }
  const exe = APPS[app];
  if (!exe || !existsSync(exe)) throw projects.httpError(404, `App ${app} not found`);
  spawn(exe, path ? [path] : [], { detached: true, stdio: 'ignore' }).unref();
}

async function registerBasicMemory(p) {
  // Basic Memory keeps its own registry of projects; point one at the project's memory folder.
  await new Promise((ok) => {
    execFile('basic-memory', ['project', 'add', `mindbase-${p.slug}`, join(p.dir, projects.MEMORY_FOLDER)], { windowsHide: true }, () => ok());
  });
}

const fileWatchers = new Map();
function watch(p) {
  memory.watchProject(p, (id) => broadcast({ t: 'memory', projectId: id }));
  if (!fileWatchers.has(p.id)) fileWatchers.set(p.id, files.watchFolder(p, (paths) => broadcast({ t: 'fs', projectId: p.id, paths })));
}
function unwatch(id) {
  memory.unwatchProject(id);
  fileWatchers.get(id)?.();
  fileWatchers.delete(id);
}

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler });
const P = (id) => projects.getProject(id);

route('GET', '/api/state', () => ({
  home: HOME,
  projects: projects.listProjects(),
  limits: sessions.limits,
  accountLimits: sessions.accountLimits(),
  running: sessions.runningCount(),
  apps: Object.fromEntries(Object.entries(APPS).map(([k, v]) => [k, existsSync(v)])),
  settings: getSettings(),
  version: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version,
  desktop: !!process.versions.electron,
}));
route('GET', '/api/settings', () => getSettings());
route('PUT', '/api/settings', ({ body }) => {
  const s = saveSettings(body);
  broadcast({ t: 'settings', settings: s });
  return s;
});

// projects
route('POST', '/api/projects', async ({ body }) => {
  if (body.cloneUrl) {
    const dir = resolve(String(body.dir || ''));
    if (existsSync(dir) && readdirSync(dir).length) throw Object.assign(new Error('Choose an empty or new folder to clone into.'), { status: 400 });
    await gitsync.cloneInto(String(body.cloneUrl).trim(), dir);
  }
  const p = projects.createProject({ ...body, git: body.git || !!body.cloneUrl });
  if (body.cloneUrl) gitsync.saveGitConfig(p.id, { enabled: true, autoPull: true, autoPush: !!body.autoPush });
  if (p.config.mcp.basicMemory) await registerBasicMemory(p);
  watch(p);
  broadcast({ t: 'projects' });
  return p;
});
route('GET', '/api/projects/:id', ({ id }) => {
  const p = P(id);
  projects.ensureProjectDirs(p);
  watch(p);
  return p;
});
route('DELETE', '/api/projects/:id', ({ id }) => {
  unwatch(id);
  projects.removeProject(id);
  broadcast({ t: 'projects' });
  return { ok: true };
});
route('PUT', '/api/projects/:id/config', async ({ id, body }) => {
  const cfg = projects.saveConfig(id, body);
  if (body.mcp?.basicMemory) await registerBasicMemory(P(id));
  broadcast({ t: 'project', projectId: id });
  return cfg;
});

// files
route('GET', '/api/projects/:id/files', ({ id, query }) => files.list(P(id), query.get('dir') || ''));
route('GET', '/api/projects/:id/file', ({ id, query }) => files.read(P(id), query.get('path')));
route('PUT', '/api/projects/:id/file', ({ id, body }) => files.write(P(id), body.path, body.text, { expectMtime: body.expectMtime }));
route('POST', '/api/projects/:id/paste-text', ({ id, body }) => files.savePastedText(P(id), body));
route('POST', '/api/projects/:id/paste-image', ({ id, body }) => files.savePastedImage(P(id), body));
route('POST', '/api/projects/:id/fs', ({ id, body }) => files.op(P(id), body));
route('GET', '/api/projects/:id/filelist', ({ id }) => files.allFiles(P(id)));
route('POST', '/api/projects/:id/search', ({ id, body }) => files.search(P(id), body));

// plan
route('GET', '/api/projects/:id/plan', ({ id }) => projects.readPlan(id));
route('PUT', '/api/projects/:id/plan', ({ id, body }) => projects.writePlanText(id, String(body.text ?? '')));
route('POST', '/api/projects/:id/plan/status', ({ id, body }) => projects.setTaskStatus(id, body.line, body.text, body.status));
route('POST', '/api/projects/:id/plan/item', ({ id, body }) => projects.addPlanItem(id, body));

// memory
route('GET', '/api/projects/:id/memory', ({ id }) => memory.buildMemory(P(id)));
// One short-lived store per request keeps the DB unlocked for the MCP servers of running sessions.
function withStore(id, fn) {
  const st = new MemoryStore({ projectDir: P(id).dir });
  try {
    st.sync();
    return fn(st);
  } finally {
    st.close();
  }
}
route('GET', '/api/projects/:id/memory/schema', ({ id }) => withStore(id, (st) => ({ schema: st.schema, stats: st.stats() })));
route('PUT', '/api/projects/:id/memory/schema', ({ id, body }) => {
  const p = P(id);
  const clean = {};
  for (const k of ['types', 'spaces', 'tagGroups', 'relations']) if (Array.isArray(body[k])) clean[k] = body[k].filter((x) => x && x.id).map((x) => ({ ...x, id: String(x.id).trim().toLowerCase() }));
  writeJson(join(p.dir, projects.DATA_FOLDER, 'memory-schema.json'), clean);
  return withStore(id, (st) => ({ schema: st.schema, stats: st.stats() }));
});
route('GET', '/api/projects/:id/memory/search', ({ id, query }) => withStore(id, (st) => st.search(query.get('q') || '', { includeInactive: query.get('all') === '1', includePrivate: true, limit: 30, explain: true })));
route('GET', '/api/projects/:id/memory/brief', ({ id, query }) => withStore(id, (st) => st.brief({ query: query.get('q') || '', budget: Number(query.get('budget')) || P(id).config.memory?.briefBudget || 1200 })));
route('GET', '/api/projects/:id/memory/history', ({ id, query }) => withStore(id, (st) => st.history(query.get('note')).map((h) => ({ version: h.version }))));
route('GET', '/api/projects/:id/memory/version', ({ id, query }) => withStore(id, (st) => ({ text: st.readVersion(query.get('note'), query.get('version')) })));
route('POST', '/api/projects/:id/memory/note', ({ id, body }) =>
  withStore(id, (st) => {
    const r = body.ref ? { note: st.update(body.ref, body.patch || {}) } : st.write({ ...body, source: 'user' });
    st.regenerateIndex();
    return r;
  }),
);
route('POST', '/api/projects/:id/memory/reindex', ({ id }) => withStore(id, (st) => ({ ...st.regenerateIndex(), ...st.stats() })));
route('GET', '/api/projects/:id/note', ({ id, query }) => ({ text: memory.readNoteFile(P(id), query.get('path')) }));

// providers and models
route('GET', '/api/providers', async () => ({ providers: providers.listProviders(), kinds: providers.KINDS, ollama: await providers.ollamaInstalled() }));
route('POST', '/api/providers', ({ body }) => providers.saveProvider(body));
route('DELETE', '/api/providers/:pid', async ({ pid, query }) => {
  await providers.removeProvider(pid, { signOut: query.get('signOut') === '1' });
  broadcast({ t: 'providers' });
  return { ok: true };
});
route('GET', '/api/providers/:pid/models', ({ pid }) => providers.listModels(pid));
route('POST', '/api/providers/:pid/rescan', ({ pid }) => providers.clearModelCache(pid));
route('POST', '/api/providers/preview-models', ({ body }) => providers.previewModels(body));
route('POST', '/api/providers/:pid/test', ({ pid }) => providers.testProvider(pid));
// subscription accounts (Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code)
route('GET', '/api/accounts', () => accounts.allAccounts());
route('GET', '/api/accounts/:kind', ({ kind }) => accounts.accountStatus(kind));
route('POST', '/api/accounts/:kind/:action', async ({ kind, action, body }) => {
  if (!accounts.ACCOUNTS[kind]) throw projects.httpError(404, 'Unknown account');
  let r;
  if (action === 'add') r = providers.addAccount(kind, { another: !!body.another, name: body.name });
  else if (action === 'login') r = await accounts.login(kind);
  else if (action === 'logout') r = await accounts.logout(kind);
  else if (action === 'switch') r = await accounts.switchAccount(kind);
  else if (action === 'install') r = await accounts.install(kind);
  else if (action === 'models') r = providers.setAccountModels(kind, body.models);
  else throw projects.httpError(404, 'Unknown action');
  accounts.forgetCli();
  broadcast({ t: 'providers' });
  return r;
});
// one account provider (a second Claude or Codex account has its own login folder)
route('GET', '/api/providers/:pid/account', ({ pid }) => providers.providerAccount(pid, 'status'));
route('POST', '/api/providers/:pid/account/:action', async ({ pid, action }) => {
  const r = await providers.providerAccount(pid, action);
  accounts.forgetCli();
  broadcast({ t: 'providers' });
  return r;
});
route('POST', '/api/providers/:pid/name', ({ pid, body }) => {
  const r = providers.renameProvider(pid, body.name);
  broadcast({ t: 'providers' });
  return r;
});
route('POST', '/api/providers/:pid/models', ({ pid, body }) => {
  const r = providers.setAccountModels(pid, body.models);
  broadcast({ t: 'providers' });
  return r;
});
route('POST', '/api/providers/openrouter/login', () => ({ url: providers.openRouterLoginUrl(PORT) }));
route('POST', '/api/providers/ollama/install', () =>
  new Promise((ok) => {
    // winget runs in the background; the UI polls /api/providers afterwards.
    const w = spawn('winget', ['install', '-e', '--id', 'Ollama.Ollama', '--accept-package-agreements', '--accept-source-agreements'], { windowsHide: true, detached: false, stdio: 'ignore' });
    w.on('error', (e) => ok({ ok: false, error: e.message }));
    w.unref();
    setTimeout(() => ok({ ok: true }), 300);
  }),
);

// Mindbase extensions
route('GET', '/api/extensions', () => ({ dir: extensions.EXT_DIR, list: extensions.listExtensions() }));
route('POST', '/api/extensions', ({ body }) => {
  const x = extensions.createExtension(body);
  broadcast({ t: 'extensions' });
  return x;
});
route('PUT', '/api/extensions/:ext/enabled', ({ ext, body }) => {
  const s = getSettings();
  const set = new Set(s.disabledExtensions || []);
  if (body.enabled) set.delete(ext);
  else set.add(ext);
  saveSettings({ disabledExtensions: [...set] });
  broadcast({ t: 'extensions' });
  return { ok: true };
});
route('POST', '/api/projects/:id/template', ({ id, body }) => extensions.applyTemplate(P(id), body.ext, body.template, body.target || '.'));

// git and GitHub
route('GET', '/api/github', () => gitsync.ghStatus());
route('POST', '/api/git/identity', ({ body }) =>
  new Promise((ok, fail) => {
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim();
    if (!name || !/^[^\s@]+@[^\s@]+$/.test(email)) return fail(Object.assign(new Error('Enter a name and a valid email'), { status: 400 }));
    execFile('git', ['config', '--global', 'user.name', name], { windowsHide: true }, (e1) => execFile('git', ['config', '--global', 'user.email', email], { windowsHide: true }, (e2) => (e1 || e2 ? fail(e1 || e2) : ok({ ok: true }))));
  }),
);
route('POST', '/api/github/login', () => gitsync.ghLogin());
route('GET', '/api/projects/:id/git', ({ id, query }) => gitsync.status(id, { fetch: query.get('fetch') === '1' }));
route('POST', '/api/projects/:id/git/connect', ({ id, body }) => gitsync.connect(id, body));
route('POST', '/api/projects/:id/git/sync', ({ id, body }) => gitsync.sync(id, 'manual', { message: body.message }));
route('PUT', '/api/projects/:id/git', ({ id, body }) => gitsync.saveGitConfig(id, body));
route('POST', '/api/projects/:id/git/clear', ({ id }) => gitsync.clearConflict(id));

// Claude sessions
route('GET', '/api/projects/:id/sessions', ({ id }) => sessions.listSessions(id));
route('GET', '/api/projects/:id/sessions/:key/transcript', ({ id, key }) => sessions.getTranscript(id, key));
route('POST', '/api/projects/:id/send', ({ id, body }) => sessions.send(id, body.key || null, body));
route('POST', '/api/projects/:id/sessions/:key/multi/run', ({ id, key, body }) => sessions.runMulti(id, key, body));
route('POST', '/api/projects/:id/sessions/:key/multi/cancel', ({ id, key, body }) => sessions.cancelMulti(id, key, body));
// the agents MCP server of a Multi chat (server/agents-mcp.mjs); the token in the body names the chat
route('POST', '/api/agents/:action', ({ action, body }) => sessions.agentCall(action, body));
route('POST', '/api/projects/:id/sessions/:key/permission', ({ id, key, body }) => (sessions.answerPermission(id, key, body.reqId, body), { ok: true }));
route('POST', '/api/projects/:id/sessions/:key/interrupt', ({ id, key }) => (sessions.interrupt(id, key), { ok: true }));
route('POST', '/api/projects/:id/sessions/:key/send-queued', ({ id, key, body }) => (sessions.sendQueuedNow(id, key, body.itemId), { ok: true }));
route('POST', '/api/projects/:id/sessions/:key/wait', ({ id, key, body }) => sessions.waitAction(id, key, body.action));
route('POST', '/api/projects/:id/sessions/:key/stop-loop', ({ id, key }) => (sessions.stopLoop(id, key), { ok: true }));
route('POST', '/api/projects/:id/sessions/:key/resume-pilot', ({ id, key, body }) => sessions.resumePilot(id, key, body?.approval));
route('GET', '/api/projects/:id/diagnostics', async ({ id }) => {
  const p = P(id);
  const history = await checkpoints.timeline(p);
  return withStore(id, st => {
    const seen = new Map();
    const duplicates = [];
    const notes = st.list({ includePrivate: false, limit: 2000 });
    for (const n of notes) {
      const body = st.read(n.id)?.body?.trim();
      if (!body) continue;
      const keep = seen.get(body);
      if (!keep) seen.set(body, n.title);
      else if (!n.pinned) duplicates.push({ id: n.id, title: n.title, keep });
    }
    return { history, duplicates, notes: notes.length, models: p.config.models?.length || 0,
      node: process.version, checkpoints: getSettings()['checkpoints.enabled'] !== false };
  });
});
route('POST', '/api/projects/:id/checkpoints/diff', ({ id, body }) => checkpoints.diffSince(projects.getProject(id), String(body.commit || '')));
route('POST', '/api/projects/:id/checkpoints/restore', async ({ id, body }) => {
  const r = await checkpoints.restore(projects.getProject(id), String(body.commit || ''));
  broadcast({ t: 'fs', projectId: id, paths: ['*'] });
  return r;
});
route('POST', '/api/projects/:id/sessions/:key/repick', ({ id, key }) => sessions.repick(id, key));
route('POST', '/api/projects/:id/sessions/:key/close', ({ id, key }) => (sessions.closeSession(id, key), { ok: true }));
route('PUT', '/api/projects/:id/sessions/:key', ({ id, key, body }) => {
  if (body.title) sessions.renameSession(id, key, body.title);
  return body.options ? sessions.setSessionOptions(id, key, body.options) : { ok: true };
});

// terminals
route('GET', '/api/terminals', ({ query }) => terminal.listTerminals(query.get('project') || null));
route('POST', '/api/terminals', async ({ body }) => {
  const p = body.projectId ? P(body.projectId) : null;
  return terminal.createTerminal({ cwd: p?.dir, projectId: p?.id, shell: body.shell || getSettings()['terminal.shell'], cols: body.cols, rows: body.rows });
});
route('DELETE', '/api/terminals/:tid', ({ tid }) => (terminal.killTerminal(tid), { ok: true }));

// Claude Code plugins, marketplaces and skills
route('GET', '/api/plugins', () => catalog.listPlugins());
route('POST', '/api/plugins/install', async ({ body }) => (await catalog.installPlugin(body.id), { ok: true }));
route('POST', '/api/plugins/uninstall', async ({ body }) => (await catalog.uninstallPlugin(body.id), { ok: true }));
route('POST', '/api/marketplaces', async ({ body }) => (await catalog.addMarketplace(String(body.source || '').trim()), { ok: true }));
route('POST', '/api/marketplaces/update', async () => (await catalog.updateMarketplaces(), { ok: true }));
route('GET', '/api/skills', () => catalog.listSkills());
// Which project (and Quick Chat) uses which plugin, skill and extension: for the AI Plugins settings page.
route('GET', '/api/ai/usage', () => {
  const use = (p) => ({ id: p.id, name: p.name, plugins: Object.keys(p.config.plugins || {}).filter((k) => p.config.plugins[k]), skills: p.config.skills || [], extensions: p.config.extensions || [], memory: p.config.mcp?.memory !== false });
  const list = [];
  for (const x of projects.listProjects()) {
    try {
      list.push(use(P(x.id)));
    } catch {
      // folder gone
    }
  }
  return { quick: use(P(projects.QUICK_ID)), projects: list };
});
// Settings → Token Usage: totals and breakdowns from the usage ledger, with project names and the plan limits.
route('GET', '/api/usage/stats', ({ query }) => {
  const days = Math.max(1, Math.min(365, Number(query.get('days')) || 30));
  const s = usage.summarize(usage.readUsage(), { days });
  const names = new Map(projects.listProjects().map((p) => [p.id, p.name]));
  names.set(projects.QUICK_ID, 'Quick Chat');
  for (const r of s.byProject) r.name = names.get(r.id) || (r.id === 'none' ? 'No project (app helpers)' : 'Removed project');
  return { ...s, limits: sessions.limits, accountLimits: sessions.accountLimits() };
});
route('GET', '/api/skills/importable',() => catalog.listImportableSkills());
route('POST', '/api/skills/import', ({ body }) => catalog.importSkill(body.dir, { acceptRisk: !!body.acceptRisk }));
route('GET', '/api/profile', () => ({ text: readProfile(), file: PROFILE_FILE }));
route('PUT', '/api/profile', ({ body }) => {
  writeFileSync(PROFILE_FILE, String(body.text ?? ''), 'utf8');
  return { ok: true };
});
route('GET', '/api/memory/model', () => embedStatus());
// ---------- automations: schedules and heartbeat ----------
route('GET', '/api/automations', () => ({
  schedules: scheduler.listSchedules(),
  heartbeats: projects.listProjects().map((p) => {
    try {
      const full = projects.getProject(p.id);
      return { projectId: p.id, name: p.name, ...(full.config.heartbeat || {}) };
    } catch {
      return null;
    }
  }).filter(Boolean),
}));
route('POST', '/api/automations', ({ body }) => scheduler.upsertSchedule(body));
route('DELETE', '/api/automations/:aid', ({ aid }) => (scheduler.deleteSchedule(aid), { ok: true }));
route('POST', '/api/automations/:aid/run', ({ aid }) => scheduler.runSchedule(aid));
route('GET', '/api/projects/:id/heartbeat', ({ id }) => {
  const p = projects.getProject(id);
  const f = scheduler.heartbeatFile(p);
  return { config: p.config.heartbeat || {}, file: f, text: existsSync(f) ? readFileSync(f, 'utf8') : scheduler.HEARTBEAT_TEMPLATE };
});
route('PUT', '/api/projects/:id/heartbeat', ({ id, body }) => {
  const p = projects.getProject(id);
  const cur = p.config.heartbeat || {};
  const c = body.config || {};
  const next = {
    ...cur,
    enabled: !!c.enabled,
    minutes: Math.max(10, Math.min(24 * 60, Number(c.minutes) || 30)),
    from: /^\d{1,2}:\d{2}$/.test(c.from || '') ? c.from : '08:00',
    to: /^\d{1,2}:\d{2}$/.test(c.to || '') ? c.to : '22:00',
    permissionMode: ['default', 'acceptEdits', 'plan', 'bypassPermissions'].includes(c.permissionMode) ? c.permissionMode : 'acceptEdits',
    model: c.model || 'sonnet',
  };
  projects.saveConfig(id, { heartbeat: next });
  if (typeof body.text === 'string') writeFileSync(scheduler.heartbeatFile(p), body.text, 'utf8');
  else if (next.enabled) scheduler.ensureHeartbeatFile(p);
  return { config: next };
});
route('POST', '/api/projects/:id/heartbeat/run', ({ id }) => (scheduler.runHeartbeat(id), { ok: true }));

// Standalone browser development only. Desktop owns the shared workbench's lifecycle.
route('GET', '/api/vscodium', () => vscodium.status());
route('POST', '/api/vscodium/install', () => process.env.MINDBASE_WORKBENCH_URL ? vscodium.status() : vscodium.install());
route('POST', '/api/vscodium/stop', async () => {
  if (process.env.MINDBASE_WORKBENCH_URL) return { ok: false };
  await vscodium.stop();
  return { ok: true };
});
route('POST', '/api/vscodium/open', ({ body }) => {
  const id = String(body.projectId || '');
  const dir = id ? projects.getProject(id).dir : '';
  return vscodium.openUrl(dir, body.scheme === 'light' ? 'light' : 'dark');
});

route('GET', '/api/gateway', () => gateway.publicConfig());
route('PUT', '/api/gateway', ({ body }) => gateway.saveConfig(body || {}));
route('POST', '/api/gateway/allow', ({ body }) => gateway.allowPending(body.platform === 'discord' ? 'discord' : 'telegram', String(body.userId || '')));
route('POST', '/api/gateway/dismiss', ({ body }) => gateway.dismissPending(body.platform === 'discord' ? 'discord' : 'telegram', String(body.userId || '')));

route('GET', '/api/skills/learned', () => ({ usage: skilllearn.usage(), archived: skilllearn.listArchived() }));
route('POST', '/api/skills/restore-archived', ({ body }) => (skilllearn.restoreArchived(String(body.name || '')), { ok: true }));
route('POST', '/api/skills/scan', ({ body }) => catalog.scanSkill(body.dir));
route('POST', '/api/skills/fetch-repo', ({ body }) => catalog.fetchSkillRepo(body.url));
route('POST', '/api/skills/move', ({ body }) => (catalog.moveSkill(body.folder, body.to), { ok: true }));
route('DELETE', '/api/skills/:folder', ({ folder }) => (catalog.deleteLibrarySkill(folder), { ok: true }));
route('GET', '/api/explanations', () => allExplanations());
route('POST', '/api/explain', async ({ body }) => ({ text: await explain(body) }));

// bundled documentation (README and docs/*.md)
route('GET', '/api/docs/:name', ({ name }) => {
  const n = String(name).replace(/[^A-Za-z0-9_-]/g, '');
  const f = n === 'README' ? join(ROOT, 'README.md') : join(ROOT, 'docs', `${n}.md`);
  if (!existsSync(f)) throw projects.httpError(404, 'No such document');
  return { name: n, text: readFileSync(f, 'utf8') };
});

// desktop helpers
route('POST', '/api/pick-folder', async () => ({ path: await (pickFolderHook || pickFolderFallback)() }));
// screenshots of a project's local page for the UI Quality extension's ui_screenshot tool
route('POST', '/api/ui/shot', ({ body }) => uishot.shoot(body));
route('POST', '/api/open', ({ body }) => (openWith(body.app, body.path), { ok: true }));
route('POST', '/api/shutdown', () => {
  setTimeout(() => {
    shutdown();
    process.exit(0);
  }, 200);
  return { ok: true };
});

async function handle(req, res) {
  const host = String(req.headers.host || '');
  if (/^[0-9a-v]{52}\.localhost:\d+$/.test(host) && host.endsWith(':' + PORT)) {
    const asset = vscodium.webviewAsset(new URL(req.url, URL_BASE).pathname);
    if (asset && existsSync(asset)) return serveFile(res, asset);
    return send(res, 404, {});
  }
  if (!ALLOWED_HOSTS.has(host) && !host.endsWith(':5173')) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  const url = new URL(req.url, URL_BASE);
  if (url.pathname === '/oauth/openrouter') {
    let msg = 'Signed in to OpenRouter. You can close this tab and go back to Mindbase.';
    try {
      await providers.openRouterCallback(url.searchParams.get('state'), url.searchParams.get('code'));
      broadcast({ t: 'providers' });
    } catch (e) {
      msg = `Sign-in failed: ${e.message}`;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><meta charset="utf-8"><title>Mindbase</title><body style="font:14px Segoe UI,sans-serif;background:#1f1f1f;color:#cccccc;display:grid;place-items:center;height:100vh;margin:0"><p>${msg.replace(/[<>&]/g, '')}</p></body>`);
  }
  // Claude Code talking to an OpenAI-format provider through Mindbase (server/openai-bridge.mjs).
  const llm = /^\/llm\/([^/]+)(\/.*)$/.exec(url.pathname);
  if (llm) {
    try {
      return await bridge.handleBridge(req, res, llm[2], await providers.bridgeTarget(decodeURIComponent(llm[1])));
    } catch (e) {
      res.writeHead(e.status || 500, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: e.message } }));
    }
  }
  // Extension pages and their assets. Webviews run in sandboxed frames (opaque origin), hence the CORS header.
  if (url.pathname.startsWith('/ext/')) {
    const [, , folder, ...rest] = url.pathname.split('/');
    const f = extensions.extFile(decodeURIComponent(folder || ''), decodeURIComponent(rest.join('/')));
    if (!f) {
      res.writeHead(404);
      return res.end('Not found');
    }
    return serveFile(res, f, { cors: true });
  }
  if (url.pathname.startsWith('/ext-api/')) {
    const f = resolve(EXT_API, `.${url.pathname.slice('/ext-api'.length)}`);
    if (!f.startsWith(EXT_API) || !existsSync(f)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    return serveFile(res, f, { cors: true });
  }
  // Raw project files (images, PDFs) for previews inside the app.
  const raw = /^\/raw\/([^/]+)\/(.+)$/.exec(url.pathname);
  if (raw) {
    try {
      const f = files.rawFile(P(decodeURIComponent(raw[1])), decodeURIComponent(raw[2]));
      res.writeHead(200, { 'content-type': files.mimeOf(f), 'cache-control': 'no-cache' });
      return createReadStream(f).pipe(res);
    } catch (e) {
      res.writeHead(e.status || 404);
      return res.end(e.message);
    }
  }
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res);
  if (req.method !== 'GET') {
    const origin = req.headers.origin;
    if (!origin || !ALLOWED_ORIGINS.has(origin)) return send(res, 403, { error: 'Request from outside Mindbase blocked' });
  }
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = r.re.exec(url.pathname);
    if (!m) continue;
    try {
      const body = req.method === 'GET' ? {} : await readBody(req);
      const params = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
      return send(res, 200, await r.handler({ ...params, body, query: url.searchParams }));
    } catch (e) {
      return send(res, e.status || 500, { error: e.message || String(e), ...(e.scan ? { scan: e.scan } : {}) });
    }
  }
  send(res, 404, { error: 'No such API route' });
}

const server = createServer((req, res) => {
  handle(req, res).catch((e) => {
    try {
      send(res, 500, { error: e.message });
    } catch {
      // response already sent
    }
  });
});
const wss = new WebSocketServer({ noServer: true });
const ptyWss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  if (!ALLOWED_ORIGINS.has(req.headers.origin || '')) return socket.destroy();
  const url = new URL(req.url, URL_BASE);
  if (url.pathname === '/pty') {
    return ptyWss.handleUpgrade(req, socket, head, (ws) => terminal.attach(url.searchParams.get('id'), ws));
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const c of wss.clients) if (c.readyState === 1) c.send(data);
}
sessions.setBroadcaster(broadcast);
// Notifications from automations, the heartbeat and the gateway: to every open window and the desktop.
let desktopNotify = null;
export function setDesktopNotifier(fn) {
  desktopNotify = fn;
}
function notifyAll(n) {
  broadcast({ t: 'notify', ...n });
  try {
    desktopNotify?.(n);
  } catch {
    // desktop notifications are best effort
  }
}
scheduler.setNotifier(notifyAll);
gateway.setNotifier(notifyAll);
vscodium.setBroadcaster(broadcast);
// an unattended automation that stops to ask for permission would wait forever without this
sessions.onPermission(({ projectId, key, title, req }) => {
  if (scheduler.isAutomationSession(key)) notifyAll({ title: `${title}: waiting for your permission`, body: `AI wants to use ${req.display}. Open the chat to allow or deny.`, projectId, sessionKey: key });
});
sessions.setTurnEndHook((id) => gitsync.onTurnEnd(id));
gitsync.setGitHooks({ broadcast, busy: (id) => sessions.listSessions(id).some((x) => x.status === 'running' || x.status === 'permission') });

export function shutdown() {
  gateway.stopAll();
  vscodium.shutdown();
  sessions.shutdownAll();
  terminal.killAll();
}

function listenOn(port) {
  return new Promise((ok, fail) => {
    const onErr = (e) => {
      server.off('listening', onOk);
      fail(e);
    };
    const onOk = () => {
      server.off('error', onErr);
      ok(server.address().port);
    };
    server.once('error', onErr);
    server.once('listening', onOk);
    server.listen(port, '127.0.0.1');
  });
}

// The local embedding model (memory search by meaning) downloads once, in a background process,
// so the first chat that searches memory does not wait for it.
function fetchEmbeddingModel() {
  import('../memory-engine/embed.mjs')
    .then(({ status }) => {
      if (status().cached) return;
      const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'memory-engine', 'fetch-model.mjs');
      const env = { ...process.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) };
      spawn(process.execPath, ['--no-warnings', script], { env, windowsHide: true, stdio: 'ignore', detached: false }).on('error', () => {});
    })
    .catch(() => {});
}

// Start on the preferred port, or any free port when it is taken. Returns the URL the window should load.
export async function startServer({ port = Number(process.env.MINDBASE_PORT || 4317), pickFolder, capture } = {}) {
  if (pickFolder) pickFolderHook = pickFolder;
  if (capture) uishot.setCapture(capture);
  try {
    catalog.seedBundledSkills();
  } catch (e) {
    console.error('Could not seed bundled skills:', e.message);
  }
  fetchEmbeddingModel();
  const runCurator = () => {
    try {
      skilllearn.curate();
    } catch (e) {
      console.error('Skill curator:', e.message);
    }
  };
  runCurator();
  setInterval(runCurator, 24 * 3600e3).unref?.();
  try {
    PORT = await listenOn(port);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    PORT = await listenOn(0);
  }
  URL_BASE = `http://127.0.0.1:${PORT}`;
  // extension MCP servers started by chats call back here (ui_screenshot)
  process.env.MINDBASE_URL = URL_BASE;
  uishot.setSelfPort(PORT);
  // Lets scripts (the unpacked-build hook) ask this server whether chats are running.
  try { writeJson(join(DATA_DIR, 'server.json'), { port: PORT, pid: process.pid, exe: process.execPath }); } catch {}
  providers.setBridgeBase(URL_BASE);
  ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
  ALLOWED_ORIGINS = new Set([URL_BASE, `http://localhost:${PORT}`, 'http://127.0.0.1:5173', 'http://localhost:5173']);
  gitsync.startLoop(() => projects.listProjects());
  scheduler.start();
  sessions.startFailover();
  gateway.restart();
  return { port: PORT, url: URL_BASE };
}

// Run standalone: node server/index.mjs [--open]
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  startServer().then(({ url }) => {
    console.log(`Mindbase server: ${url}`);
    if (process.argv.includes('--open')) spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' }).unref();
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => (shutdown(), process.exit(0)));
}
