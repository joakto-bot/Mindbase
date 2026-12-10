// Plain-language explanations of plugins and skills, shown on hover. Seeded by hand, generated on demand.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CACHE_DIR, readJson, writeJson, runClaude } from './util.mjs';
import { trackJson } from './usage.mjs';

const FILE = join(CACHE_DIR, 'explanations-en.json');
const SEED = readJson(join(dirname(fileURLToPath(import.meta.url)), 'seed-explanations.json'), {});

export function allExplanations() {
  return { ...SEED, ...readJson(FILE, {}) };
}

const pending = new Map();

// item: { key, kind: 'plugin'|'skill', name, description, details }
export async function explain(item) {
  const cached = allExplanations()[item.key];
  if (cached) return cached;
  if (pending.has(item.key)) return pending.get(item.key);
  const job = generate(item).finally(() => pending.delete(item.key));
  pending.set(item.key, job);
  return job;
}

async function generate(item) {
  const d = item.details || {};
  const facts = [
    `Rodzaj: ${item.kind === 'plugin' ? 'wtyczka Claude Code' : 'skill Claude Code'}`,
    `Name: ${item.name}`,
    `Author's description: ${item.description || '(none)'}`,
    d.skills?.length ? `Skille: ${d.skills.map((s) => s.name).join(', ')}` : '',
    d.agents?.length ? `Agenci: ${d.agents.map((s) => s.name).join(', ')}` : '',
    d.commands?.length ? `Komendy: ${d.commands.map((s) => s.name).join(', ')}` : '',
    d.hooks?.length ? `Hooki: ${d.hooks.join(', ')}` : '',
    d.mcp?.length ? `Serwery MCP: ${d.mcp.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const prompt = `Explain in English, in 2-3 plain sentences, what exactly this item does, when it is worth enabling in a project and whether it uses many tokens. No preamble, no markdown, do not invent features that are not in the description.\n\n${facts}`;
  const out = await runClaude(
    ['-p', '--model', 'haiku', '--safe-mode', '--tools', '', '--no-session-persistence', '--output-format', 'json'],
    { input: prompt, timeoutMs: 120000 },
  );
  trackJson(out, { source: 'explain' });
  let text = '';
  try {
    text = JSON.parse(out).result || '';
  } catch {
    text = out;
  }
  text = text.trim();
  if (!text) throw new Error('Could not generate an explanation');
  const cache = readJson(FILE, {});
  cache[item.key] = text;
  writeJson(FILE, cache);
  return text;
}
