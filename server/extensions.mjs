// Mindbase extensions: folders in ~/.mindbase/extensions/<id>/ with an extension.json manifest.
// Like VS Code extensions they contribute UI (activity bar views, editors, bottom panels, commands) as web pages
// that talk to Mindbase through a message bridge, and they add Claude features (chat modes, skills, templates).
// UI contributions follow the global enable switch; chat modes and skills are chosen per project so they cost
// tokens only where they are used. Format: docs/EXTENSIONS.md.
import { readdirSync, existsSync, cpSync, mkdirSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { join, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, readJson, slugify } from './util.mjs';
import { httpError } from './projects.mjs';
import { getSettings } from './settings.mjs';

export const EXT_DIR = join(DATA_DIR, 'extensions');
const BUNDLED = join(dirname(fileURLToPath(import.meta.url)), '..', 'extensions');

const ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const MCP_NAME_RE = /^[a-z][a-z0-9-]{0,30}$/;
const RESERVED_MCP = new Set(['memory', 'basic-memory', 'mindbase']);
const FIELD_TYPES = new Set(['text', 'textarea', 'select', 'number', 'checkbox']);
const RETIRED = ['recenzja']; // bundled examples of the first (Polish) version, replaced by "review"

const vnum = (v) => String(v || '0').split('.').map((x) => Number(x) || 0).reduce((a, x) => a * 1000 + x, 0);

// Bundled extensions are copied into the user's folder, where they can be edited freely. A newer bundled version
// replaces an older copy only while that copy is still marked "bundled": true (the user has not taken it over).
export function ensureBundled() {
  mkdirSync(EXT_DIR, { recursive: true });
  for (const old of RETIRED) {
    const d = join(EXT_DIR, old);
    if (existsSync(d) && !readJson(join(d, 'extension.json'), {}).userOwned) rmSync(d, { recursive: true, force: true });
  }
  if (!existsSync(BUNDLED)) return;
  for (const e of readdirSync(BUNDLED, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const dest = join(EXT_DIR, e.name);
    const src = readJson(join(BUNDLED, e.name, 'extension.json'), {});
    const cur = existsSync(dest) ? readJson(join(dest, 'extension.json'), {}) : null;
    if (!cur || (cur.bundled && vnum(src.version) > vnum(cur.version))) {
      if (cur) rmSync(dest, { recursive: true, force: true });
      cpSync(join(BUNDLED, e.name), dest, { recursive: true });
    }
  }
}

export function validate(dir, m) {
  const problems = [];
  const fileOk = (rel) => rel && existsSync(join(dir, rel));
  if (!ID_RE.test(m.id || '')) problems.push('id: lowercase letters, digits and dashes');
  if (!m.name) problems.push('missing name');
  for (const mode of m.modes || []) {
    if (!ID_RE.test(mode.id || '')) problems.push(`mode ${mode.id}: bad id`);
    if (!mode.prompt) problems.push(`mode ${mode.id}: missing prompt`);
    for (const f of mode.fields || []) if (!FIELD_TYPES.has(f.type || 'text')) problems.push(`field ${f.id}: unknown type ${f.type}`);
  }
  for (const s of m.skills || []) if (!existsSync(join(dir, s, 'SKILL.md'))) problems.push(`skill ${s}: missing SKILL.md`);
  for (const t of m.templates || []) if (!fileOk(t.path)) problems.push(`template ${t.id}: missing folder ${t.path}`);
  const c = m.contributes || {};
  for (const a of c.activityBar || []) if (!fileOk(a.view)) problems.push(`activity ${a.id}: missing view ${a.view}`);
  for (const ed of c.editors || []) if (!fileOk(ed.entry)) problems.push(`editor ${ed.id}: missing entry ${ed.entry}`);
  for (const pn of c.panels || []) if (!fileOk(pn.entry)) problems.push(`panel ${pn.id}: missing entry ${pn.entry}`);
  if (m.panel && !fileOk(m.panel.entry)) problems.push(`panel: missing file ${m.panel.entry}`);
  for (const [name, srv] of Object.entries(m.mcpServers || {})) {
    if (!MCP_NAME_RE.test(name) || RESERVED_MCP.has(name)) problems.push(`mcp server ${name}: bad or reserved name`);
    const script = String(srv?.script || '');
    if (!script || /(^|[\\/])\.\.([\\/]|$)/.test(script) || !/\.m?js$/.test(script) || !fileOk(script)) problems.push(`mcp server ${name}: missing script ${script}`);
  }
  return problems;
}

function describe(dir, folder, m, disabled) {
  const url = (rel) => `/ext/${encodeURIComponent(folder)}/${rel}`;
  const c = m.contributes || {};
  const editors = (c.editors || []).map((ed) => ({ id: ed.id, title: ed.title || m.name, icon: ed.icon || 'window', url: url(ed.entry), filePatterns: ed.filePatterns || [] }));
  // The first version's single "panel" becomes an editor tab.
  if (m.panel) editors.push({ id: 'panel', title: m.panel.title || m.name, icon: m.panel.icon || 'preview', url: url(m.panel.entry), filePatterns: [] });
  return {
    id: m.id || folder,
    folder,
    dir,
    name: m.name || folder,
    version: m.version || '0.0.0',
    description: m.description || '',
    author: m.author || '',
    icon: m.icon || 'extensions',
    bundled: !!m.bundled,
    enabled: !disabled.has(m.id || folder),
    modes: (m.modes || []).map((x) => ({ id: x.id, label: x.label || x.id, description: x.description || '', icon: x.icon || null, fields: x.fields || [], permissionMode: x.permissionMode, model: x.model })),
    skills: m.skills || [],
    // MCP servers (Node scripts in the extension folder) started for chats in projects where the extension is on
    mcp: Object.entries(m.mcpServers || {}).map(([name, s]) => ({ name, script: s.script, autoAllow: !!s.autoAllow, description: s.description || '' })),
    templates: (m.templates || []).map((t) => ({ id: t.id, name: t.name || t.id, description: t.description || '', preview: t.preview ? url(t.preview) : null, tags: t.tags || [] })),
    contributes: {
      activityBar: (c.activityBar || []).map((a) => ({ id: a.id, title: a.title || m.name, icon: a.icon || m.icon || 'extensions', url: url(a.view) })),
      editors,
      panels: (c.panels || []).map((pn) => ({ id: pn.id, title: pn.title || m.name, url: url(pn.entry) })),
      commands: (c.commands || []).map((cmd) => ({ ...cmd, id: `${m.id}.${cmd.id}`, title: cmd.title || cmd.id })),
    },
  };
}

export function listExtensions() {
  ensureBundled();
  const disabled = new Set(getSettings().disabledExtensions || []);
  const out = [];
  for (const e of readdirSync(EXT_DIR, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const dir = join(EXT_DIR, e.name);
    const m = readJson(join(dir, 'extension.json'), null);
    if (!m) continue;
    out.push({ ...describe(dir, e.name, m, disabled), problems: validate(dir, m) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

const manifest = (id) => {
  const ext = listExtensions().find((x) => x.id === id);
  if (!ext) throw httpError(404, `No extension ${id}`);
  return { ext, m: readJson(join(ext.dir, 'extension.json'), {}) };
};

export function enabledFor(p) {
  const ids = new Set(p.config.extensions || []);
  return listExtensions().filter((x) => x.enabled && ids.has(x.id) && x.problems.length === 0);
}

// [{ name, script (absolute), autoAllow }] for the chat's --mcp-config
export function mcpServersFor(p) {
  return enabledFor(p).flatMap((x) => x.mcp.map((s) => ({ name: s.name, script: join(x.dir, s.script), autoAllow: s.autoAllow })));
}

export function skillDirsFor(p) {
  return enabledFor(p).flatMap((x) => x.skills.map((s) => join(x.dir, s)));
}

// {{name}} placeholders: text, any field id, project.name, project.dir, project.mainGoal, ext.dir.
export function renderModePrompt(p, extId, modeId, text, values = {}, mainGoal = '') {
  const { ext, m } = manifest(extId);
  const mode = (m.modes || []).find((x) => x.id === modeId);
  if (!mode) throw httpError(404, `No mode ${modeId}`);
  const vars = { ...Object.fromEntries((mode.fields || []).map((f) => [f.id, f.default ?? ''])), ...values, text, 'project.name': p.name, 'project.dir': p.dir, 'project.mainGoal': mainGoal, 'ext.dir': ext.dir };
  const body = String(mode.prompt).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => (vars[k] === undefined ? '' : String(vars[k])));
  return { prompt: `[Mode: ${mode.label || mode.id} (extension ${ext.name})]\n${body}`, permissionMode: mode.permissionMode, model: mode.model };
}

// Copy a template into the project (default: its root, never overwriting existing files) and return the adapt prompt.
export function applyTemplate(p, extId, tplId, target = '.') {
  const { ext, m } = manifest(extId);
  const t = (m.templates || []).find((x) => x.id === tplId);
  if (!t) throw httpError(404, `No template ${tplId}`);
  const src = resolve(ext.dir, t.path);
  const dest = resolve(p.dir, target);
  if (!src.startsWith(ext.dir + sep) || (dest !== p.dir && !dest.startsWith(p.dir + sep))) throw httpError(400, 'Path outside the allowed folder');
  mkdirSync(dest, { recursive: true });
  const copied = [];
  const skipped = [];
  const walk = (from, to) => {
    for (const e of readdirSync(from, { withFileTypes: true })) {
      if (e.name === 'preview.png' || e.name === 'preview.jpg') continue;
      const a = join(from, e.name);
      const b = join(to, e.name);
      if (e.isDirectory()) {
        mkdirSync(b, { recursive: true });
        walk(a, b);
      } else if (existsSync(b)) skipped.push(b.slice(p.dir.length + 1));
      else {
        cpSync(a, b);
        copied.push(b.slice(p.dir.length + 1));
      }
    }
  };
  walk(src, dest);
  const adapt = t.adaptPrompt
    ? String(t.adaptPrompt).replace(/\{\{\s*target\s*\}\}/g, target).replace(/\{\{\s*project\.name\s*\}\}/g, p.name)
    : `The template "${t.name || t.id}" from the extension ${ext.name} was copied into the project (folder: ${target}). Read PROJECT.md and the project memory, then adapt the template to the project: content, names, colours and structure. Keep the template's quality and character.`;
  return { copied, skipped, adaptPrompt: adapt };
}

// Scaffold a new extension with one of each contribution, ready to edit.
export function createExtension({ name, description = '' }) {
  ensureBundled();
  const id = slugify(name).slice(0, 40) || 'extension';
  if (!ID_RE.test(id)) throw httpError(400, 'The name must contain letters or digits');
  const dir = join(EXT_DIR, id);
  if (existsSync(dir)) throw httpError(409, `Extension ${id} already exists`);
  mkdirSync(join(dir, 'skills', id), { recursive: true });
  mkdirSync(join(dir, 'ui'), { recursive: true });
  const m = {
    id,
    name,
    version: '0.1.0',
    description,
    userOwned: true,
    icon: 'sparkle',
    contributes: {
      activityBar: [{ id: 'main', title: name, icon: 'sparkle', view: 'ui/view.html' }],
      editors: [{ id: 'main', title: name, icon: 'sparkle', entry: 'ui/editor.html' }],
      commands: [{ id: 'open', title: `${name}: Open`, openEditor: 'main' }],
    },
    modes: [{ id: 'start', label: name, description: 'Mode description shown in the chat.', fields: [{ id: 'goal', label: 'Goal', type: 'text', placeholder: 'What should be built?' }], prompt: `Goal: {{goal}}\n{{text}}\nUse the ${id} skill.` }],
    skills: [`skills/${id}`],
    templates: [],
  };
  writeFileSync(join(dir, 'extension.json'), `${JSON.stringify(m, null, 2)}\n`);
  writeFileSync(join(dir, 'skills', id, 'SKILL.md'), `---\nname: ${id}\ndescription: When Claude should use this skill (one specific sentence).\n---\n\n# ${name}\n\nStep-by-step instructions for Claude.\n`);
  const page = (title, body) => `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8" />\n<link rel="stylesheet" href="/ext-api/webview.css" />\n<script src="/ext-api/mindbase.js"></script>\n<title>${title}</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
  writeFileSync(
    join(dir, 'ui', 'view.html'),
    page(name, `<div class="mb-pad">\n  <p class="mb-muted">${name} side view. Edit ui/view.html in the extension folder.</p>\n  <button class="mb-btn primary" id="open">Open ${name}</button>\n</div>\n<script>\n  document.getElementById('open').onclick = () => mindbase.commands.execute('${id}.open');\n</script>`),
  );
  writeFileSync(
    join(dir, 'ui', 'editor.html'),
    page(name, `<div class="mb-pad">\n  <h1>${name}</h1>\n  <p class="mb-muted" id="info"></p>\n  <button class="mb-btn" id="ask">Ask Claude about this project</button>\n</div>\n<script>\n  mindbase.project.get().then((p) => (document.getElementById('info').textContent = p ? 'Project: ' + p.name : 'No project open'));\n  document.getElementById('ask').onclick = () => mindbase.chat.send('Summarise this project in three sentences.');\n</script>`),
  );
  return listExtensions().find((x) => x.id === id);
}

// Static files of an extension (views, editors, template previews). Only inside the extension's folder.
export function extFile(folder, rel) {
  const dir = join(EXT_DIR, folder);
  const f = resolve(dir, rel);
  if (!f.startsWith(dir + sep) || !existsSync(f) || !statSync(f).isFile()) return null;
  return f;
}
