// USER.md: one profile of the user shared by every project and Quick Chat (the idea from Hermes Agent's USER.md).
// Short, factual, sectioned: who they are, how they like to work, preferences, tools and environment.
// It is plain Markdown in ~/.mindbase/USER.md, so the user can read and edit it at any time.
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

export const PROFILE_FILE = join(process.env.MINDBASE_HOME || join(homedir(), '.mindbase'), 'USER.md');
export const SECTIONS = ['About', 'Working style', 'Preferences', 'Tools and environment', 'Goals'];
const MAX_CHARS = 6000;

const TEMPLATE = `# User profile

Facts Claude learned about you across all chats. Edit freely: Claude reads this at the start of every chat.

${SECTIONS.map((s) => `## ${s}\n`).join('\n')}`;

export function readProfile() {
  try {
    return readFileSync(PROFILE_FILE, 'utf8');
  } catch {
    return '';
  }
}

// The part that goes into a session prompt: only the filled sections, within a budget.
export function profileForPrompt(budgetChars = 2400) {
  const text = readProfile();
  const filled = text
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [head, ...rest] = block.split('\n');
      const lines = rest.filter((l) => /^\s*-\s+\S/.test(l));
      return lines.length ? `${head.trim()}:\n${lines.join('\n')}` : '';
    })
    .filter(Boolean)
    .join('\n');
  return filled.slice(0, budgetChars);
}

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Add facts to a section; skips near-duplicates and replaces a line when `replaces` names it.
export function updateProfile({ section = 'Preferences', facts = [], replaces = [] } = {}) {
  const sec = SECTIONS.find((s) => norm(s) === norm(section)) || 'Preferences';
  mkdirSync(dirname(PROFILE_FILE), { recursive: true });
  let text = readProfile() || TEMPLATE;
  if (existsSync(PROFILE_FILE)) copyFileSync(PROFILE_FILE, `${PROFILE_FILE}.bak`);
  for (const old of replaces) {
    const k = norm(old);
    if (!k) continue;
    text = text
      .split('\n')
      .filter((l) => !(l.trim().startsWith('-') && norm(l).includes(k)))
      .join('\n');
  }
  if (!new RegExp(`^## ${sec}\\s*$`, 'm').test(text)) text = `${text.trimEnd()}\n\n## ${sec}\n`;
  const existing = new Set(
    text
      .split('\n')
      .filter((l) => l.trim().startsWith('-'))
      .map(norm),
  );
  const added = [];
  for (const f of facts.map((x) => String(x).trim().replace(/^-\s*/, '')).filter(Boolean)) {
    if (existing.has(norm(f))) continue;
    existing.add(norm(f));
    added.push(`- ${f.slice(0, 300)}`);
  }
  if (added.length) {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => new RegExp(`^## ${sec}\\s*$`).test(l));
    let end = at + 1;
    while (end < lines.length && !lines[end].startsWith('## ')) end++;
    while (end > at + 1 && !lines[end - 1].trim()) end--;
    lines.splice(end, 0, ...added);
    text = lines.join('\n');
  }
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);
  writeFileSync(PROFILE_FILE, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
  return { section: sec, added: added.length };
}
