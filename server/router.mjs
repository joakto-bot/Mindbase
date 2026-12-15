// Auto and Multi model routing. An orchestrator model reads a task and either picks one of the project's models
// for it (Auto) or splits it into parallel parts with a model each (Multi). The helpers here are pure; only
// askOrchestrator talks to a model. Picks are always checked against the project's own model list.
import { DATA_DIR, runClaude, parseJsonAnswer } from './util.mjs';
import { trackJson, recordUsage } from './usage.mjs';

export const MAX_PARTS = 8;
const ALIASES = ['opus', 'fable', 'sonnet', 'haiku'];
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const provOf = (e) => String(e?.provider || 'subscription');
const sameModel = (a, b) => provOf(a) === provOf(b) && String(a?.model) === String(b?.model);
const findIn = (list, e) => (list || []).find((m) => sameModel(m, e));

// The strongest model available: Opus, Fable or Sonnet on the Claude subscription, else the first project model.
export function strongestEntry(providers, projectModels) {
  // the subscription aliases always point to the newest version, so Opus is always there with the account
  if ((providers || []).some((p) => p.id === 'subscription')) return { provider: 'subscription', model: 'opus' };
  const first = (projectModels || []).find((m) => (providers || []).some((p) => p.id === provOf(m)));
  return first ? { provider: provOf(first), model: first.model } : null;
}

// The orchestrator from settings when its provider still exists, else the strongest available model.
export function orchestratorEntry(settings, providers, projectModels) {
  const saved = settings?.['models.orchestrator'];
  if (saved?.model && (providers || []).some((p) => p.id === provOf(saved))) return { provider: provOf(saved), model: String(saved.model) };
  return strongestEntry(providers, projectModels);
}

// One line per project model for the orchestrator prompt.
export function describeModels(projectModels, providers, modelInfo = new Map()) {
  return (projectModels || [])
    .map((m) => {
      const p = (providers || []).find((x) => x.id === provOf(m));
      const info = modelInfo.get?.(`${provOf(m)}/${m.model}`) || {};
      const tier = ALIASES.includes(m.model) ? ` (AI ${m.model})` : '';
      const free = info.free ?? (/:free$/.test(m.model) || p?.kind === 'ollama');
      const ctx = info.context ? `, ${Math.round(info.context / 1000)}k ctx` : '';
      return `- ${provOf(m)}/${m.model}: ${p?.name || provOf(m)}${tier}, ${p?.kind || 'unknown'}${ctx}, ${free ? 'free' : 'paid'}`;
    })
    .join('\n');
}

export function routePrompt(task, modelsText, current) {
  return `Pick the best model for this coding task from the list. Prefer cheaper, faster models for small or simple tasks; use strong models for hard reasoning, large changes or design.

Task:
"""
${clip(task, 3000)}
"""

Models (provider/model: details):
${modelsText}

Current model: ${provOf(current)}/${current?.model || ''}
Reply with only one JSON object, no prose:
{"provider": "provider id", "model": "model id", "why": "a few words"}`;
}

export function splitPrompt(task, modelsText, max = MAX_PARTS) {
  return `Split this coding task into 2 to ${max} parts that separate agents can do in parallel in the same folder without touching each other's files. Give each part the best model from the list: cheap models for simple parts, strong ones for hard parts.

Task:
"""
${clip(task, 6000)}
"""

Models (provider/model: details):
${modelsText}

Reply with only one JSON object, no prose:
{"parts": [{"task": "what this agent does", "provider": "provider id", "model": "model id", "why": "a few words"}]}`;
}

// The orchestrator's pick when it is one of the project's models, else null.
export function validatePick(answer, projectModels) {
  if (!answer || typeof answer !== 'object' || !answer.model) return null;
  const hit = findIn(projectModels, { provider: answer.provider, model: answer.model });
  return hit ? { provider: provOf(hit), model: hit.model, why: clip(answer.why, 200) } : null;
}

// Parts with a task each; a model outside the project becomes the fallback. [] when nothing usable is left.
export function validateParts(answer, projectModels, fallback) {
  const parts = Array.isArray(answer?.parts) ? answer.parts : [];
  return parts
    .filter((p) => p && typeof p === 'object' && clip(p.task, 4000))
    .slice(0, MAX_PARTS)
    .map((p) => {
      const hit = findIn(projectModels, { provider: p.provider, model: p.model }) || fallback;
      return { task: String(p.task).trim().slice(0, 4000), provider: provOf(hit), model: hit.model, why: clip(p.why, 200) };
    });
}

// The prompt of Multi lane i (0-based): its own part, the others' parts, and the rules for sharing the folder.
export function lanePrompt(i, parts, whole = '') {
  const list = parts.map((p, j) => `${j + 1}. ${p.task}`).join('\n');
  return `[Mode: Multi, agent ${i + 1} of ${parts.length}]\nYour task: ${parts[i].task}\nThe other agents work in parallel on:\n${list}\nWork only on your task and the files it needs; do not edit files the others work on. In PROJECT.md change only the status of your own task. At the end verify the result, write a memory note and describe briefly what you did.${whole ? `\nThe whole task, for context: ${clip(whole, 2000)}` : ''}`;
}

// The orchestrator's closing step: what each Multi lane reported, merged into one answer for the user.
// lanes: [{ task, model, text, error }]
export function summaryPrompt(whole, lanes) {
  const per = Math.max(1500, Math.floor(24000 / Math.max(1, lanes.length)));
  const body = lanes.map((l, i) => `## Agent ${i + 1} (${l.model || 'model'}): ${clip(l.task, 400)}\n${l.error ? `[ended with an error: ${clip(l.error, 300)}]\n` : ''}${String(l.text ?? '').trim().slice(-per) || '(no answer)'}`).join('\n\n');
  return `Several agents worked in parallel on parts of one task in the same project. Read their final reports and write the summary for the user: what was done overall, per part in one or two lines, anything that failed or is unfinished, conflicts between the parts, and what to do next. Be short and concrete; use Markdown.
${whole ? `\nThe whole task:\n"""\n${clip(whole, 3000)}\n"""\n` : ''}
Reports:
${body}

Reply with only one JSON object, no prose outside it:
{"summary": "the Markdown summary"}`;
}

// Multi: the parts of a task, each with a project model. One project model: one part, no orchestrator call.
// ask(prompt) -> parsed JSON is injected (askOrchestrator in the app).
export async function planParts(task, projectModels, { ask, fallback, modelsText = '' } = {}) {
  if ((projectModels || []).length === 1) {
    const m = projectModels[0];
    return [{ task: String(task).trim(), provider: provOf(m), model: m.model, why: 'only model in the project' }];
  }
  return validateParts(await ask(splitPrompt(task, modelsText)), projectModels, fallback);
}

// Options for a turn on the picked model; the route (auto/multi) and everything else stay.
export function withPick(options, pick) {
  return { ...options, provider: provOf(pick), model: pick.model };
}

// A model the user picked from the "Auto →" line for the next message only (options.autoOnce). Returns the
// options without it and, when it is a project model, the pick to use instead of asking the orchestrator.
export function takeOnce(options, projectModels) {
  const { autoOnce, ...rest } = options || {};
  const hit = autoOnce?.model && findIn(projectModels, autoOnce);
  if (!hit) return { options: rest, pick: null };
  const pick = { provider: provOf(hit), model: hit.model, why: 'your pick for this message' };
  return { options: withPick(rest, pick), pick };
}

// The project's default model when it is one of the project's models, else the first project model.
export function projectDefault(config) {
  const models = config?.models || [];
  const d = config?.defaults || {};
  const hit = d.model && findIn(models, { provider: d.provider, model: d.model });
  const e = hit || models[0] || (d.model ? { provider: d.provider, model: d.model } : null);
  return e ? { provider: provOf(e), model: e.model } : null;
}

// Short display name, as in the chat's model menu: "Sonnet", or "qwen/qwen3-coder:free · OpenRouter".
export function modelLabel(entry, providers) {
  const p = (providers || []).find((x) => x.id === provOf(entry));
  const nice = /^(opus|sonnet|haiku|fable|default)$/.test(entry?.model) ? entry.model[0].toUpperCase() + entry.model.slice(1) : String(entry?.model || '');
  return !p || p.kind === 'subscription' ? nice : `${nice} · ${p.name}`;
}

// A readable reason from a failed CLI call: the "result" of its --output-format json envelope, or the text itself.
export function cliErrorText(raw) {
  const text = String(raw ?? '');
  try {
    const j = JSON.parse(text);
    if (j && typeof j === 'object' && (j.result || j.error)) return clip(j.result || j.error, 200);
  } catch {
    // not JSON
  }
  return clip(text, 200);
}

// Asks the orchestrator entry { provider, model } and returns the parsed JSON answer.
export async function askOrchestrator(prompt, { projectId = null, entry, source = 'router' } = {}) {
  if (!entry?.model) throw new Error('no orchestrator model is available');
  const { processEnv, getProvider } = await import('./providers.mjs');
  const { isEngineKind, accountEnv } = await import('./accounts.mjs');
  const p = getProvider(entry.provider);
  if (entry.provider && p.id !== entry.provider) throw new Error('The selected account is disconnected');
  if (isEngineKind(p.kind)) {
    const { askOnce } = await import('./engines.mjs');
    const r = await askOnce(p.kind, { model: entry.model, cwd: DATA_DIR, prompt, env: accountEnv(p.kind, p.configDir), maxChars: 20000 });
    if (r.usage) recordUsage({ projectId, source, provider: p.kind, models: { [r.model || entry.model]: { ...r.usage, cacheWrite: 0, cost: 0 } } });
    if (!r.ok) throw new Error(clip(r.text, 200) || 'the orchestrator did not answer');
    return parseJsonAnswer(r.text);
  }
  const { env, model } = await processEnv(entry.provider, entry.model);
  // "--tools=" rather than "--tools", "": Windows drops empty arguments
  let out;
  try {
    out = await runClaude(['-p', '--model', model, '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--tools='], { input: prompt, env, timeoutMs: 90000, cwd: DATA_DIR });
  } catch (e) {
    throw new Error(cliErrorText(e.message));
  }
  trackJson(out, { source, projectId, provider: p.id });
  try {
    if (JSON.parse(out).is_error) throw new Error(cliErrorText(out));
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
  }
  return parseJsonAnswer(out);
}

export function multiAllows(models, entry) {
  return !models?.length || !!findIn(models, entry);
}

export function multiLead(settings, providers, models, current) {
  const configured = settings['models.orchestrator']?.model && orchestratorEntry(settings, providers, models);
  const codex = providers.some(p => p.id === current.provider && p.kind === 'codex');
  const candidates = [configured, codex && { ...current, model: current.model || 'default' },
    ...models, current, strongestEntry(providers, models)];
  return candidates.find(e => e?.model && multiAllows(models, e) && providers.some(p =>
    p.id === provOf(e) && !['gemini', 'copilot', 'qwen'].includes(p.kind)));
}
