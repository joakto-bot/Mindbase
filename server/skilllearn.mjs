// Self-improving skills (after Hermes Agent's learning loop): when Claude finishes a long, multi-step task, a model
// looks at how it was solved and, if a reusable procedure emerged, writes it as a skill (learned-<name>/SKILL.md)
// in the Mindbase library. When a learned skill is used again and the task still needed many steps, the skill is
// refined with what was learned. A curator marks learned skills unused for 30 days as stale and archives them
// after 90 days (reversibly, into the library's .archive folder).
import { existsSync, mkdirSync, writeFileSync, readdirSync, renameSync, statSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { LIBRARY_DIR, DATA_DIR, readJson, writeJson, readText, runClaude, slugify } from './util.mjs';
import { trackJson } from './usage.mjs';
import { getSettings } from './settings.mjs';
import { scanSkillDir } from './skillscan.mjs';

const USAGE_FILE = join(DATA_DIR, 'skill-usage.json');
const ARCHIVE = join(LIBRARY_DIR, '.archive');
const PREFIX = 'learned-';
const DAY = 86400e3;
const MIN_STEPS = 10;
const clip = (s, n) => String(s || '').slice(0, n);

export function recordUse(names = []) {
  if (!names.length) return;
  const u = readJson(USAGE_FILE, {});
  const now = new Date().toISOString();
  for (const n of names) {
    const k = String(n).replace(/^.*:/, '');
    u[k] = { ...(u[k] || {}), uses: (u[k]?.uses || 0) + 1, lastUsed: now };
  }
  writeJson(USAGE_FILE, u);
}

export function usage() {
  return readJson(USAGE_FILE, {});
}

function learnedSkills() {
  try {
    return readdirSync(LIBRARY_DIR).filter((d) => d.startsWith(PREFIX) && existsSync(join(LIBRARY_DIR, d, 'SKILL.md')));
  } catch {
    return [];
  }
}

function prompt({ userText, assistantText, steps, existing, projectName }) {
  return `You curate a library of reusable skills for a coding agent (Claude Code). A skill is a SKILL.md file: a short procedure the agent loads when a similar task comes up again.

A task just finished${projectName ? ` in the project "${projectName}"` : ''}. It took ${steps.length} tool steps.

Task:
"""
${clip(userText, 2500)}
"""

Steps taken (tool: detail):
${steps.slice(0, 60).map((x) => `- ${x}`).join('\n')}

Final answer:
"""
${clip(assistantText, 3000)}
"""
${existing ? `\nAn existing learned skill was used for this task. Improve it with what this run taught (new pitfalls, a better order of steps, commands that worked). Keep what is still right.\n<existing name="${existing.name}">\n${clip(existing.text, 5000)}\n</existing>\n` : ''}
Decide:
- "none" if the task was one-off, trivial, or the procedure is obvious to any competent engineer;
- "create" if a reusable, non-obvious procedure emerged that would save many steps next time (setup sequences, debugging recipes, project-specific workflows, gotchas);
- "update" only when an existing skill was given and this run adds something real.

Write the skill generally (not tied to this exact request), in English, as concrete steps with commands and pitfalls. No secrets, no personal data.
Reply with only one JSON object:
{"action":"none|create|update","name":"kebab-case-name","description":"One sentence: what it does. Use when ...","body":"# Title\\n\\nMarkdown body: when to use, steps, commands, pitfalls, how to verify"}`;
}

function parse(out) {
  let text = out;
  try {
    text = JSON.parse(out).result ?? out;
  } catch {
    // plain text
  }
  const m = /\{[\s\S]*\}/.exec(String(text));
  return m ? JSON.parse(m[0]) : { action: 'none' };
}

// Returns { action, name, dir } when a skill was created or updated, else null.
export async function maybeLearn(p, { userText, assistantText, steps = [], usedSkills = [] }) {
  if (getSettings()['skills.autoLearn'] === false) return null;
  const usedLearned = usedSkills.map((x) => String(x).replace(/^.*:/, '')).find((x) => x.startsWith(PREFIX) && existsSync(join(LIBRARY_DIR, x, 'SKILL.md')));
  if (steps.length < MIN_STEPS) return null;
  const existing = usedLearned ? { name: usedLearned, text: readText(join(LIBRARY_DIR, usedLearned, 'SKILL.md')) } : null;
  const out = await runClaude(['-p', '--model', 'sonnet', '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--tools', ''], {
    input: prompt({ userText, assistantText, steps, existing, projectName: p.kind === 'quick' ? '' : p.name }),
    timeoutMs: 180000,
  });
  trackJson(out, { source: 'skill-learning', projectId: p.id });
  const a = parse(out);
  if (!a || (a.action !== 'create' && a.action !== 'update') || !a.body || !a.description) return null;
  const folder = a.action === 'update' && existing ? existing.name : `${PREFIX}${slugify(a.name || 'skill').slice(0, 48)}`;
  const dir = join(LIBRARY_DIR, folder);
  const tmp = join(DATA_DIR, 'cache', `skill-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  const now = new Date().toISOString().slice(0, 10);
  const md = `---\nname: ${folder}\ndescription: ${String(a.description).replace(/\n/g, ' ').slice(0, 400)}\nmetadata:\n  source: learned\n  project: ${p.kind === 'quick' ? 'quick-chat' : slugify(p.name)}\n  updated: ${now}\n---\n${String(a.body).trim()}\n`;
  writeFileSync(join(tmp, 'SKILL.md'), md, 'utf8');
  // a learned skill is still model output: scan it like any third-party skill before it can load anywhere
  if (scanSkillDir(tmp).level === 'high') return null;
  if (existing && existsSync(dir)) cpSync(join(dir, 'SKILL.md'), join(dir, `SKILL.${now}.bak.md`));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), md, 'utf8');
  return { action: existing ? 'update' : 'create', name: folder, dir };
}

// Curator: stale after 30 days without use, archived (moved to .archive) after 90. Runs at start and daily.
export function curate(now = Date.now()) {
  const u = usage();
  const report = { stale: [], archived: [] };
  for (const name of learnedSkills()) {
    const dir = join(LIBRARY_DIR, name);
    const last = Date.parse(u[name]?.lastUsed || '') || statSync(join(dir, 'SKILL.md')).mtimeMs;
    const idle = (now - last) / DAY;
    if (idle > 90) {
      mkdirSync(ARCHIVE, { recursive: true });
      const dest = join(ARCHIVE, name);
      if (!existsSync(dest)) {
        renameSync(dir, dest);
        report.archived.push(name);
      }
    } else if (idle > 30) {
      if (!u[name]?.stale) {
        u[name] = { ...(u[name] || {}), stale: true };
        report.stale.push(name);
      }
    } else if (u[name]?.stale) u[name].stale = false;
  }
  writeJson(USAGE_FILE, u);
  return report;
}

export function restoreArchived(name) {
  if (!/^[\w.-]+$/.test(name)) throw new Error('Invalid name');
  const src = join(ARCHIVE, name);
  if (!existsSync(src)) throw new Error('No such archived skill');
  renameSync(src, join(LIBRARY_DIR, name));
  recordUse([name]);
}

export function listArchived() {
  try {
    return readdirSync(ARCHIVE).filter((d) => existsSync(join(ARCHIVE, d, 'SKILL.md')));
  } catch {
    return [];
  }
}
