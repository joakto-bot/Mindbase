// Auto-pick: before a task starts, a fast model chooses which library skills and installed plugins the task needs.
// The session then loads only those, so Claude has the right tools and pays no tokens for the rest.
import { listSkills, listPlugins } from './catalog.mjs';
import { runClaude } from './util.mjs';
import { trackJson } from './usage.mjs';

const MAX_SKILLS = 8;
const MAX_PLUGINS = 4;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

export function candidates() {
  const skills = listSkills().library.map((s) => ({ id: s.folder, name: s.name, description: clip(s.description, 220) }));
  const plugins = listPlugins()
    .filter((x) => x.installed)
    .map((x) => ({
      id: x.id,
      name: x.name,
      description: clip(x.description, 180),
      has: [
        x.details?.skills?.length && `${x.details.skills.length} skills (${x.details.skills.slice(0, 6).map((s) => s.name).join(', ')})`,
        x.details?.mcp?.length && `MCP: ${x.details.mcp.join(', ')}`,
        x.details?.lsp?.length && `LSP: ${x.details.lsp.join(', ')}`,
        x.details?.agents?.length && `${x.details.agents.length} agents`,
      ]
        .filter(Boolean)
        .join('; '),
    }));
  return { skills, plugins };
}

function promptFor(task, projectInfo, c) {
  const sk = c.skills.map((s) => `- ${s.id}: ${s.description || s.name}`).join('\n') || '(none)';
  const pl = c.plugins.map((p) => `- ${p.id}: ${p.description}${p.has ? ` [${p.has}]` : ''}`).join('\n') || '(none)';
  return `You choose the tools a coding agent loads before it starts a task. Loading too much wastes context; missing a key skill lowers quality.

Project: ${projectInfo}
Task from the user:
"""
${clip(task, 3000)}
"""

Available skills (id: description):
${sk}

Available plugins (id: description):
${pl}

Pick at most ${MAX_SKILLS} skills and ${MAX_PLUGINS} plugins that clearly help with THIS task. Prefer fewer. Pick nothing when the task is small talk or a simple question.
Reply with only one JSON object, no prose, no code fence:
{"skills": ["skill id", ...], "plugins": ["plugin id", ...], "why": "one short sentence"}`;
}

function parseAnswer(out) {
  let text = out;
  try {
    const j = JSON.parse(out);
    text = j.result ?? j.text ?? out;
  } catch {
    // plain text output
  }
  const m = /\{[\s\S]*\}/.exec(String(text));
  if (!m) throw new Error('The picker gave no JSON');
  return JSON.parse(m[0]);
}

// Returns { skills: [folder], plugins: [id], why, at }.
export async function pickForTask(task, projectInfo = '', { projectId = null } = {}) {
  const c = candidates();
  if (!c.skills.length && !c.plugins.length) return { skills: [], plugins: [], why: 'No library skills or plugins are installed.', at: new Date().toISOString() };
  const out = await runClaude(['-p', '--model', 'haiku', '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--tools', ''], {
    input: promptFor(task, projectInfo, c),
    timeoutMs: 90000,
  });
  trackJson(out, { source: 'autopick', projectId });
  const a = parseAnswer(out);
  const okSkills = new Set(c.skills.map((s) => s.id));
  const okPlugins = new Set(c.plugins.map((p) => p.id));
  return {
    skills: [...new Set((a.skills || []).map(String))].filter((x) => okSkills.has(x)).slice(0, MAX_SKILLS),
    plugins: [...new Set((a.plugins || []).map(String))].filter((x) => okPlugins.has(x)).slice(0, MAX_PLUGINS),
    why: clip(a.why, 300),
    at: new Date().toISOString(),
  };
}
