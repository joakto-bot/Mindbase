// Projects: registry, per-project config, PROJECT.md template and parser.
import { existsSync, writeFileSync, mkdirSync, statSync, readFileSync, lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { DATA_DIR, readJson, writeJson, readText, slugify, nowIso, ensureDir } from './util.mjs';

const REGISTRY = join(DATA_DIR, 'projects.json');

// Quick Chat: a built-in workspace for chats that belong to no project. It is never listed with the projects;
// its sessions, config and any files Claude writes live in ~/.mindbase/chat.
export const QUICK_ID = 'quick';
export const QUICK_DIR = join(DATA_DIR, 'chat');
const QUICK_DEFAULTS = { mcp: { basicMemory: false, memory: false }, defaults: { model: 'sonnet', effort: 'medium', permissionMode: 'default', provider: 'subscription' } };
export const isQuick = (p) => (typeof p === 'string' ? p : p?.id) === QUICK_ID;
function quickProject() {
  const p = { id: QUICK_ID, kind: 'quick', name: 'Quick Chat', slug: 'quick-chat', dir: QUICK_DIR, createdAt: null };
  mkdirSync(join(QUICK_DIR, DATA_FOLDER, 'sessions'), { recursive: true });
  const saved = readJson(join(QUICK_DIR, DATA_FOLDER, 'config.json'), {});
  return { ...p, config: getConfig(p, { ...QUICK_DEFAULTS, ...saved, mcp: { ...QUICK_DEFAULTS.mcp, ...saved.mcp }, defaults: { ...QUICK_DEFAULTS.defaults, ...saved.defaults } }) };
}

export const MEMORY_FOLDER = 'memory';
export const RESEARCH_FOLDER = 'research';
export const DATA_FOLDER = '.mindbase';

export function listProjects() {
  const list = readJson(REGISTRY, []);
  return list
    .filter((p) => existsSync(p.dir))
    .map((p) => ({ ...p, ...summary(p) }));
}

function summary(p) {
  const plan = parsePlan(readText(join(p.dir, 'PROJECT.md')));
  const all = plan.goals.flatMap((g) => g.tasks).concat(plan.tasks);
  return {
    mainGoal: plan.mainGoal,
    progress: { done: all.filter((t) => t.status === 'done').length, total: all.length },
  };
}

export function getProject(id) {
  if (id === QUICK_ID) return quickProject();
  const p = readJson(REGISTRY, []).find((x) => x.id === id);
  if (!p) throw httpError(404, 'No such project');
  return { ...p, config: getConfig(p) };
}

export function configPath(p) {
  return join(p.dir, DATA_FOLDER, 'config.json');
}

export function getConfig(p, saved = readJson(configPath(p), {})) {
  return {
    plugins: {},
    skills: [],
    mcp: { basicMemory: false, memory: true },
    memory: { briefBudget: 1200 },
    defaults: { model: 'opus', effort: 'high', permissionMode: 'acceptEdits', provider: 'subscription' },
    ...saved,
  };
}

export function saveConfig(id, patch) {
  const p = getProject(id);
  const next = { ...p.config, ...patch };
  writeJson(configPath(p), next);
  return next;
}

export function createProject(input) {
  const name = String(input.name || '').trim();
  if (!name) throw httpError(400, 'Enter a project name');
  const dir = resolve(String(input.dir || '').trim());
  if (!input.dir) throw httpError(400, 'Choose a project folder');
  const registry = readJson(REGISTRY, []);
  if (registry.some((p) => p.dir.toLowerCase() === dir.toLowerCase())) {
    throw httpError(409, 'This folder is already a Mindbase project');
  }
  ensureDir(dir);
  if (!statSync(dir).isDirectory()) throw httpError(400, 'The path is not a folder');

  const project = { id: randomUUID(), name, slug: slugify(name), dir, createdAt: nowIso() };
  ensureDir(join(dir, DATA_FOLDER, 'sessions'));
  ensureDir(join(dir, MEMORY_FOLDER));
  ensureDir(join(dir, RESEARCH_FOLDER));

  const planFile = join(dir, 'PROJECT.md');
  if (!existsSync(planFile)) writeFileSync(planFile, planTemplate(input), 'utf8');

  const index = join(dir, MEMORY_FOLDER, 'INDEX.md');
  if (!existsSync(index)) {
    writeFileSync(
      index,
      `---\ntitle: INDEX\ntype: index\ngenerated: true\ncreated: ${today()}\n---\n# Memory index\n\nNotes of the project [[PROJECT]]. One line per note with a link and a description.\n`,
      'utf8',
    );
  }

  writeJson(configPath(project), {
    plugins: input.plugins || {},
    skills: input.skills || [],
    mcp: { basicMemory: !!input.basicMemory, memory: input.memory !== false },
    memory: { briefBudget: 1200 },
    extensions: Array.isArray(input.extensions) ? input.extensions.map(String) : [],
    models: Array.isArray(input.models) ? input.models.filter((m) => m && m.model).map((m) => ({ provider: String(m.provider || 'subscription'), model: String(m.model) })) : [],
    defaults: {
      model: input.model || 'opus',
      effort: input.effort || 'high',
      permissionMode: input.permissionMode || 'acceptEdits',
      provider: input.provider || 'subscription',
    },
  });

  if (input.git && !existsSync(join(dir, '.git'))) {
    try {
      execFileSync('git', ['init'], { cwd: dir, windowsHide: true, stdio: 'ignore' });
    } catch {
      // git is optional; the project works without it
    }
  }
  if (!existsSync(join(dir, '.gitignore'))) {
    writeFileSync(join(dir, '.gitignore'), '.mindbase/sessions/\n.mindbase/skillpack/\n.mindbase/memory.db*\n.mindbase/memory-history/\nnode_modules/\n', 'utf8');
  }

  registry.push(project);
  writeJson(REGISTRY, registry);
  return getProject(project.id);
}

export function removeProject(id) {
  if (id === QUICK_ID) throw httpError(400, 'Quick Chat cannot be removed');
  // Only forgets the project in Mindbase; files on disk stay untouched.
  writeJson(REGISTRY, readJson(REGISTRY, []).filter((p) => p.id !== id));
}

const today = () => new Date().toISOString().slice(0, 10);

function lines(s) {
  return String(s || '')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-*]\s*/, ''))
    .filter(Boolean);
}

function planTemplate({ name, mainGoal, goals, tasks, context }) {
  const goalLines = lines(goals).map((g) => `- [ ] ${g}`).join('\n') || '- [ ] First goal';
  const taskLines = lines(tasks).map((t) => `- [ ] ${t}`).join('\n') || '- [ ] Agree on the scope and plan with Claude';
  return `---
name: ${name}
created: ${today()}
---
# ${name}

## Main goal
${String(mainGoal || '').trim() || 'Describe what should be built and how you will know the project is finished.'}

## Context
${String(context || '').trim() || 'Who it is for, constraints, technologies, links.'}

## Goals
${goalLines}

## Tasks
${taskLines}

## Log
- ${today()}: Project created in Mindbase.
`;
}

const TASK_RE = /^(\s*)[-*] \[( |x|X|~|\/|!)\] (.*)$/;
const STATUS = { ' ': 'todo', x: 'done', X: 'done', '~': 'doing', '/': 'doing', '!': 'blocked' };
export const STATUS_MARK = { todo: ' ', done: 'x', doing: '~', blocked: '!' };

const SECTIONS = {
  main: ['main goal', 'cel główny', 'cel glowny'],
  context: ['context', 'kontekst'],
  goals: ['goals', 'cele'],
  tasks: ['tasks', 'zadania'],
  log: ['log', 'dziennik'],
};
const sectionIs = (section, kind) => SECTIONS[kind].some((n) => section === n || (kind === 'main' || kind === 'context' ? section.startsWith(n) : false));

// Parses PROJECT.md into main goal, goals (with nested tasks), loose tasks and journal.
export function parsePlan(text) {
  const out = { title: '', mainGoal: '', context: '', goals: [], tasks: [], journal: [], sections: [] };
  let section = '';
  let currentGoal = null;
  const src = String(text || '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, (fm) => '\n'.repeat(fm.split('\n').length - 1));
  src.split(/\r?\n/).forEach((line, i) => {
    const h1 = /^# (.+)$/.exec(line);
    if (h1 && !out.title) {
      out.title = h1[1].trim();
      return;
    }
    const h2 = /^## (.+)$/.exec(line);
    if (h2) {
      section = h2[1].trim().toLowerCase();
      out.sections.push(h2[1].trim());
      currentGoal = null;
      return;
    }
    const t = TASK_RE.exec(line);
    if (sectionIs(section, 'main')) {
      if (line.trim()) out.mainGoal += (out.mainGoal ? '\n' : '') + line.trim();
    } else if (sectionIs(section, 'context')) {
      if (line.trim()) out.context += (out.context ? '\n' : '') + line.trim();
    } else if (sectionIs(section, 'goals') && t) {
      const item = { line: i, text: t[3].trim(), status: STATUS[t[2]] };
      if (t[1].length === 0) {
        currentGoal = { ...item, tasks: [] };
        out.goals.push(currentGoal);
      } else if (currentGoal) {
        currentGoal.tasks.push({ ...item, goal: currentGoal.text });
      }
    } else if (sectionIs(section, 'tasks') && t) {
      out.tasks.push({ line: i, text: t[3].trim(), status: STATUS[t[2]] });
    } else if (sectionIs(section, 'log')) {
      const j = /^[-*]\s+(\d{4}-\d{2}-\d{2})[:\s-]+(.*)$/.exec(line.trim());
      if (j) out.journal.push({ line: i, date: j[1], text: j[2].trim() });
    }
  });
  return out;
}

export function readPlan(id) {
  const p = getProject(id);
  const text = readText(join(p.dir, 'PROJECT.md'));
  return { text, plan: parsePlan(text) };
}

export function writePlanText(id, text) {
  const p = getProject(id);
  writeFileSync(join(p.dir, 'PROJECT.md'), text, 'utf8');
  return readPlan(id);
}

// Change a checkbox status on a given line; the expected text guards against stale UI state.
export function setTaskStatus(id, line, expectText, status) {
  const { text } = readPlan(id);
  const rows = text.split(/\r?\n/);
  const m = TASK_RE.exec(rows[line] || '');
  if (!m || m[3].trim() !== expectText) throw httpError(409, 'PROJECT.md changed in the meantime. Refresh the view.');
  rows[line] = `${m[1]}- [${STATUS_MARK[status] ?? ' '}] ${m[3]}`;
  return writePlanText(id, rows.join('\n'));
}

// Append a task under "## Tasks", or nested under a goal, or a new goal under "## Goals".
export function addPlanItem(id, { kind, text, goalLine }) {
  const clean = String(text || '').trim();
  if (!clean) throw httpError(400, 'Empty entry');
  return writePlanText(id, insertPlanItem(readPlan(id).text, kind, clean, goalLine));
}

function insertPlanItem(src, kind, clean, goalLine) {
  const rows = src.split(/\r?\n/);
  const findSection = (kind) => rows.findIndex((r) => /^## /.test(r.trim()) && sectionIs(r.trim().slice(3).toLowerCase(), kind));
  const sectionEnd = (start) => {
    let i = start + 1;
    while (i < rows.length && !/^## /.test(rows[i])) i++;
    while (i > start + 1 && !rows[i - 1].trim()) i--;
    return i;
  };
  if (kind === 'goal' || kind === 'task') {
    const name = kind === 'goal' ? 'goals' : 'tasks';
    let s = findSection(name);
    if (s < 0) {
      rows.push('', `## ${name === 'goals' ? 'Goals' : 'Tasks'}`);
      s = rows.length - 1;
    }
    rows.splice(sectionEnd(s), 0, `- [ ] ${clean}`);
  } else if (kind === 'subtask') {
    let i = goalLine + 1;
    while (i < rows.length && /^\s+[-*] /.test(rows[i])) i++;
    rows.splice(i, 0, `  - [ ] ${clean}`);
  }
  return rows.join(src.includes('\r\n') ? '\r\n' : '\n');
}

export function saveAgentTasks(project, reply, marker) {
  if (!marker || project.kind === 'quick') return;
  const lines = reply.trimEnd().split(/\r?\n/);
  const start = lines.lastIndexOf(marker);
  if (start < 0) return;
  const entries = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.trim()) continue;
    if (!line.startsWith('- [ ] ')) break;
    entries.push(line);
  }
  if (!entries.length || entries.length > 100 || entries.some(line => !/^- \[ \] \S.{0,999}$/.test(line))) {
    throw new Error('Invalid project task list');
  }
  const file = join(project.dir, 'PROJECT.md');
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink > 1)) throw new Error('Expected a regular PROJECT.md file');
  const src = stat ? readFileSync(file, 'utf8') : '';
  const plan = parsePlan(src);
  const known = new Set([...plan.tasks, ...plan.goals.flatMap(g => g.tasks)].map(t => t.text));
  const added = [...new Set(entries.map(line => line.slice(6).trim()))].filter(t => !known.has(t));
  if (added.length) {
    const updated = insertPlanItem(src, 'task', added.join(src.includes('\r\n') ? '\r\n- [ ] ' : '\n- [ ] '));
    writeFileSync(file, updated, 'utf8');
  }
  return added.length;
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function ensureProjectDirs(p) {
  if (isQuick(p)) return;
  for (const d of [join(p.dir, DATA_FOLDER, 'sessions'), join(p.dir, MEMORY_FOLDER), join(p.dir, RESEARCH_FOLDER)]) {
    mkdirSync(d, { recursive: true });
  }
}
