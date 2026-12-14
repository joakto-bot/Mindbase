// Model providers. Two families:
// - Subscription accounts (accounts.mjs): AI apps signed in with a plan, i.e. Claude Code (Claude Pro/Max), Codex
//   (ChatGPT), Gemini CLI (Google), GitHub Copilot CLI and Qwen Code. Each can be added, signed in, switched to
//   another account, signed out and removed. Non-Claude accounts run chats through engines.mjs.
// - API providers for Claude Code: OpenRouter (key or OAuth login, includes free models), local Ollama, an
//   Anthropic API key, or any Anthropic-compatible endpoint. They only change the environment of the `claude`
//   process, so every mode, tool, plugin and skill keeps working the same way.
// Keys are encrypted with Windows DPAPI (CurrentUser) and decrypted only in memory when a session starts.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DATA_DIR, readJson, writeJson } from './util.mjs';
import { httpError } from './projects.mjs';
import { runCli, ACCOUNTS, isEngineKind, logout as accountLogout, login as accountLogin, switchAccount as accountSwitch, accountStatus, accountEnv, prepareAccountDir, supportsMultiple } from './accounts.mjs';
import { askOnce } from './engines.mjs';
import { BRIDGE_TOKEN } from './openai-bridge.mjs';

const FILE = join(DATA_DIR, 'providers.json');
const SECRETS = join(DATA_DIR, 'secrets.json');
const META = join(DATA_DIR, 'providers-meta.json'); // { claudeRemoved: bool, limits: per-account limit state (failover.mjs) }
const ACCOUNTS_DIR = join(DATA_DIR, 'accounts'); // login folders of extra accounts (a second Claude, a second Codex…)

export const KINDS = {
  subscription: { label: 'Claude (subscription)', help: 'Your Claude Pro or Max plan through the signed-in Claude Code. Full support for plugins, skills, MCP and permission prompts.', needsKey: false, account: true },
  codex: { label: 'ChatGPT (Codex CLI)', help: 'Your ChatGPT Plus, Pro or Business plan through the OpenAI Codex CLI. Runs commands and edits files on its own; Claude Code plugins and skills do not apply.', needsKey: false, account: true, engine: true },
  gemini: { label: 'Google Gemini (Gemini CLI)', help: 'Sign in with a Google account: a free daily quota, more with Google AI Pro or Ultra. Claude Code plugins and skills do not apply.', needsKey: false, account: true, engine: true },
  copilot: { label: 'GitHub Copilot (Copilot CLI)', help: 'Your GitHub Copilot subscription with its models (GPT, Claude, Gemini). Claude Code plugins and skills do not apply.', needsKey: false, account: true, engine: true },
  qwen: { label: 'Qwen Code', help: 'Sign in with a free Qwen account (a daily request quota). Claude Code plugins and skills do not apply.', needsKey: false, account: true, engine: true },
  openrouter: { label: 'OpenRouter', help: '400+ models with one key, including free ones (marked ":free"). Sign in with your account or paste a key.', baseUrl: 'https://openrouter.ai/api', needsKey: true },
  ollama: { label: 'Ollama (local, free)', help: 'Models running on this computer. Needs Ollama 0.14+ and a downloaded model that supports tools.', baseUrl: 'http://localhost:11434', needsKey: false },
  anthropic: { label: 'Anthropic API key', help: 'Pay per token from the Anthropic Console instead of the subscription.', needsKey: true },
  openai: { label: 'OpenAI-compatible API', help: 'Any API in the OpenAI chat format: NVIDIA, Groq, DeepSeek, Mistral, Together, Fireworks, LM Studio. Mindbase translates it for you, nothing else to install.', needsKey: false },
  custom: { label: 'Custom endpoint (Anthropic format)', help: 'A gateway that speaks the Anthropic Messages API (LiteLLM, vLLM, a company proxy). For OpenAI-format APIs pick "OpenAI-compatible API".', needsKey: false },
};

// The Claude account keeps the id "subscription" (projects and chats store it). It is on by default and can be
// removed like any other provider; a chat that still names it then runs on the first remaining provider.
const SUBSCRIPTION = { id: 'subscription', kind: 'subscription', name: 'Claude', builtin: true };

const claudeRemoved = () => !!readJson(META, {}).claudeRemoved;
function setClaudeRemoved(v) {
  writeJson(META, { ...readJson(META, {}), claudeRemoved: !!v });
}

function load() {
  const list = readJson(FILE, []).filter((p) => p.id !== 'subscription' && KINDS[p.kind]);
  const name = readJson(META, {}).claudeName;
  return [...(claudeRemoved() ? [] : [name ? { ...SUBSCRIPTION, name } : SUBSCRIPTION]), ...list];
}
function store(list) {
  writeJson(FILE, list.filter((p) => !p.builtin));
}

export function listProviders() {
  const secrets = readJson(SECRETS, {});
  return load().map((p) => ({ ...p, hasKey: !!secrets[p.id], kindLabel: KINDS[p.kind]?.label, help: KINDS[p.kind]?.help, account: !!KINDS[p.kind]?.account, engine: !!KINDS[p.kind]?.engine }));
}

// The provider to run with. An unknown or removed id falls back to the first provider in the list.
export function getProvider(id) {
  const list = load();
  const p = list.find((x) => x.id === (id || 'subscription')) || list[0];
  if (!p) throw httpError(400, 'No AI is connected. Add an account or a provider in Settings → AI Accounts & Models.');
  return p;
}

// Adds a subscription account (Claude, Codex, Gemini, Copilot, Qwen) to the providers. The first account of an
// app keeps the app's id and default login; `another` adds one more (Claude and Codex only) with its own login
// folder, an id like "subscription-2" and a name the user can change.
export function addAccount(kind, { another = false, name = '' } = {}) {
  if (!ACCOUNTS[kind]) throw httpError(400, 'Unknown account');
  if (another) {
    if (!supportsMultiple(kind)) throw httpError(400, `${ACCOUNTS[kind].app} keeps one sign-in per Windows user, so Mindbase cannot add a second account of it.`);
    const list = load();
    let n = 2;
    while (list.some((p) => p.id === `${kind}-${n}`)) n += 1;
    const id = `${kind}-${n}`;
    const configDir = join(ACCOUNTS_DIR, id);
    prepareAccountDir(kind, configDir);
    const base = kind === 'subscription' ? 'Claude' : KINDS[kind].label.replace(/ \(.*\)$/, '');
    store([...list, { id, kind, name: String(name || `${base} ${n}`).slice(0, 60), configDir, models: {}, extraModels: [] }]);
    return listProviders().find((x) => x.id === id);
  }
  if (kind === 'subscription') {
    setClaudeRemoved(false);
    return listProviders().find((x) => x.id === 'subscription');
  }
  const list = load();
  if (!list.some((p) => p.id === kind)) store([...list, { id: kind, kind, name: KINDS[kind].label.replace(/ \(.*\)$/, ''), models: {}, extraModels: [] }]);
  return listProviders().find((x) => x.id === kind);
}

export function renameProvider(id, name) {
  const list = load();
  const p = list.find((x) => x.id === id);
  const n = String(name || '').trim().slice(0, 60);
  if (!p || !n) throw httpError(400, 'Nothing to rename');
  if (p.builtin) {
    writeJson(META, { ...readJson(META, {}), claudeName: n });
  } else {
    p.name = n;
    store(list);
  }
  return listProviders().find((x) => x.id === id);
}

// Status and sign-in actions for one account provider (its own login folder when it has one).
export async function providerAccount(id, action) {
  const p = load().find((x) => x.id === id);
  if (!p || !ACCOUNTS[p.kind]) throw httpError(404, 'Unknown account');
  if (action === 'status') return { ...(await accountStatus(p.kind, p.configDir)), providerId: p.id };
  if (p.configDir) prepareAccountDir(p.kind, p.configDir);
  if (action === 'login') return accountLogin(p.kind, p.configDir);
  if (action === 'logout') return accountLogout(p.kind, p.configDir);
  if (action === 'switch') return accountSwitch(p.kind, p.configDir);
  throw httpError(400, 'Unknown action');
}

// Extra model ids for an account (the app's own model names change often, so the user can add new ones).
export function setAccountModels(id, extra) {
  const list = load();
  const p = list.find((x) => x.id === id);
  if (!p || !isEngineKind(p.kind)) throw httpError(400, 'Only Codex, Gemini, Copilot and Qwen accounts take extra model ids');
  p.extraModels = [...new Set((Array.isArray(extra) ? extra : String(extra || '').split(/[\s,]+/)).map((x) => String(x).trim()).filter((x) => /^[\w./:@-]{1,80}$/.test(x)))].slice(0, 30);
  store(list);
  return listProviders().find((x) => x.id === id);
}

// Claude Code adds /v1/messages itself, so a pasted URL ending in /v1 (as most providers print it) is cut back.
const baseOf = (u) => String(u || '').trim().replace(/\/+$/, '').replace(/\/v1$/, '');
// An OpenAI-format API is called as given (…/v1/chat/completions, …/openai/chat/completions).
const openaiBase = (u) => String(u || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
const urlFor = (kind, u) => (kind === 'custom' ? baseOf(u) : kind === 'openai' ? openaiBase(u) : KINDS[kind].baseUrl);
const hasOwnUrl = (kind) => kind === 'custom' || kind === 'openai';

export async function saveProvider(input) {
  if (!KINDS[input.kind] || KINDS[input.kind].account) throw httpError(400, 'Unknown provider kind');
  const list = load();
  const id = input.id && list.some((p) => p.id === input.id) ? input.id : `${input.kind}-${randomUUID().slice(0, 8)}`;
  const prev = list.find((p) => p.id === id) || {};
  const p = {
    ...prev,
    id,
    kind: input.kind,
    name: String(input.name || KINDS[input.kind].label).slice(0, 60),
    baseUrl: urlFor(input.kind, input.baseUrl),
    models: {
      opus: String(input.models?.opus || '').trim(),
      sonnet: String(input.models?.sonnet || '').trim(),
      haiku: String(input.models?.haiku || '').trim(),
    },
  };
  if (hasOwnUrl(p.kind) && !/^https?:\/\//.test(p.baseUrl)) throw httpError(400, 'Enter a URL starting with http:// or https://');
  store([...list.filter((x) => x.id !== id), p]);
  if (input.key) await setSecret(id, String(input.key).trim());
  await autoModels(id);
  return listProviders().find((x) => x.id === id);
}

// A provider saved without any model (the list had not loaded, or nobody picked one) gets the newest model of its
// list in every role, so the chat does not stop at "Choose a model". Returns the filled table, or null.
async function autoModels(id) {
  const p = load().find((x) => x.id === id);
  if (!p || p.kind === 'anthropic' || p.kind === 'subscription' || isEngineKind(p.kind)) return null;
  if (p.models?.opus || p.models?.sonnet || p.models?.haiku) return null;
  let first = '';
  try {
    first = (await modelsOf(p, () => getSecret(p.id)))[0]?.id || '';
  } catch {
    // no list (wrong key, offline): leave it empty
  }
  if (!first) return null;
  const list = load();
  const q = list.find((x) => x.id === id);
  q.models = { opus: first, sonnet: first, haiku: first };
  store(list);
  return q.models;
}

// Removes the provider from Mindbase. `signOut` also signs the app out of its account (subscription accounts).
export async function removeProvider(id, { signOut = false } = {}) {
  const p = load().find((x) => x.id === id);
  if (p && signOut && ACCOUNTS[p.kind]) await accountLogout(p.kind, p.configDir);
  if (id === 'subscription') {
    setClaudeRemoved(true);
    return;
  }
  store(load().filter((x) => x.id !== id));
  const s = readJson(SECRETS, {});
  delete s[id];
  writeJson(SECRETS, s);
  cache.delete(id);
}

// ---------- DPAPI ----------

function dpapi(op, input) {
  const script =
    op === 'protect'
      ? "Add-Type -AssemblyName System.Security; $i=[Console]::In.ReadToEnd(); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($i),$null,'CurrentUser'))"
      : "Add-Type -AssemblyName System.Security; $i=[Console]::In.ReadToEnd().Trim(); [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($i),$null,'CurrentUser'))";
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    let out = '';
    let err = '';
    ps.stdout.on('data', (d) => (out += d));
    ps.stderr.on('data', (d) => (err += d));
    ps.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`DPAPI: ${err.trim() || code}`))));
    ps.stdin.end(input);
  });
}

const cache = new Map();
async function setSecret(id, value) {
  const s = readJson(SECRETS, {});
  s[id] = await dpapi('protect', value);
  writeJson(SECRETS, s);
  cache.set(id, value);
}
async function getSecret(id) {
  if (cache.has(id)) return cache.get(id);
  const blob = readJson(SECRETS, {})[id];
  if (!blob) return '';
  const v = await dpapi('unprotect', blob);
  cache.set(id, v);
  return v;
}

// ---------- process environment ----------

const STRIP = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL'];

let bridgeBase = '';
export const setBridgeBase = (url) => (bridgeBase = url);
// Where the bridge sends a request of an OpenAI-format provider.
export async function bridgeTarget(id) {
  const p = load().find((x) => x.id === id && x.kind === 'openai');
  if (!p) throw httpError(404, 'Unknown provider');
  return { url: p.baseUrl, key: await getSecret(p.id) };
}

// Returns { env, model } for spawning claude. `model` is what to pass to --model: an alias for the subscription,
// otherwise the provider's model id (aliases opus/sonnet/haiku are mapped through the provider's model table).
export async function processEnv(providerId, requestedModel) {
  const p = getProvider(providerId);
  const env = { ...process.env };
  for (const k of STRIP) delete env[k];
  Object.assign(env, accountEnv(p.kind, p.configDir));
  if (isEngineKind(p.kind)) return { env, model: requestedModel && !['opus', 'sonnet', 'haiku', 'fable'].includes(requestedModel) ? requestedModel : 'default', provider: p, engine: true };
  if (p.kind === 'subscription') return { env, model: requestedModel || 'opus', provider: p };

  const key = await getSecret(p.id);
  if (KINDS[p.kind].needsKey && !key) throw httpError(400, `Provider "${p.name}" has no key. Add it in Settings → Models.`);
  if (p.kind === 'anthropic') {
    env.ANTHROPIC_API_KEY = key;
  } else if (p.kind === 'openai') {
    // through the translating bridge in Mindbase's own server (openai-bridge.mjs); the real key stays here
    if (!bridgeBase) throw httpError(503, 'Mindbase server is not ready yet');
    env.ANTHROPIC_BASE_URL = `${bridgeBase}/llm/${encodeURIComponent(p.id)}`;
    env.ANTHROPIC_AUTH_TOKEN = BRIDGE_TOKEN;
    env.ANTHROPIC_API_KEY = '';
  } else {
    env.ANTHROPIC_BASE_URL = p.kind === 'custom' ? baseOf(p.baseUrl) : p.baseUrl;
    env.ANTHROPIC_AUTH_TOKEN = key || (p.kind === 'ollama' ? 'ollama' : 'none');
    env.ANTHROPIC_API_KEY = ''; // empty, not unset: prevents a fallback to the logged-in Anthropic account
  }
  const map = (await autoModels(p.id)) || p.models || {};
  const fallback = map.sonnet || map.opus || map.haiku || '';
  if (map.opus || fallback) env.ANTHROPIC_DEFAULT_OPUS_MODEL = map.opus || fallback;
  if (map.sonnet || fallback) env.ANTHROPIC_DEFAULT_SONNET_MODEL = map.sonnet || fallback;
  if (map.haiku || fallback) env.ANTHROPIC_DEFAULT_HAIKU_MODEL = map.haiku || fallback;
  const alias = ['opus', 'sonnet', 'haiku', 'fable'].includes(requestedModel);
  const model = !requestedModel || alias ? map[requestedModel] || fallback : requestedModel;
  if (!model && p.kind !== 'anthropic') throw httpError(400, `Choose a model for the provider "${p.name}".`);
  return { env, model: model || requestedModel || 'sonnet', provider: p };
}

// ---------- model lists ----------

// Static fallback for CLIs without a usable catalog.
export async function codexCatalog(configDir, run = runCli) {
  try {
    const { code, out } = await run('codex', ['debug', 'models'], { env: accountEnv('codex', configDir), timeout: 12000 });
    if (code !== 0) return [];
    const models = new Map();
    for (const m of JSON.parse(out).models) {
      if (m?.visibility === 'list' && typeof m.slug === 'string' && m.slug && m.slug !== 'default')
        models.set(m.slug, m.display_name || m.slug);
    }
    return [...models];
  } catch {
    return [];
  }
}

const ENGINE_MODELS = {
  codex: [['gpt-6-sol', 'GPT-6 Sol'], ['gpt-6-luna', 'GPT-6 Luna']],
  gemini: [['gemini-3.1-pro-preview', 'Gemini 3.1 Pro (preview)'], ['gemini-3-flash-preview', 'Gemini 3 Flash (preview)'], ['gemini-2.5-pro', 'Gemini 2.5 Pro'], ['gemini-2.5-flash', 'Gemini 2.5 Flash']],
  copilot: [['claude-sonnet-4.5', 'Claude Sonnet 4.5'], ['gpt-5', 'GPT-5'], ['gpt-5-mini', 'GPT-5 mini']],
  qwen: [['qwen3-coder-plus', 'Qwen3 Coder Plus']],
};

let orCache = { at: 0, list: [] };
const scanCache = new Map(); // provider id -> { at, list } for the Anthropic API scan

// Newest first by release date (`created`: epoch ms or an ISO date); models without a date follow in input order.
export function sortNewest(list) {
  const when = (m) => (typeof m.created === 'number' ? m.created : m.created ? Date.parse(m.created) || 0 : 0);
  const dated = list.filter((m) => when(m) > 0).sort((a, b) => when(b) - when(a));
  return [...dated, ...list.filter((m) => !(when(m) > 0))];
}

// "Rescan": forget the cached model list of one provider (or all), so the next listModels fetches it again.
export function clearModelCache(providerId) {
  let kind = null;
  try {
    kind = providerId ? getProvider(providerId).kind : null;
  } catch {
    // unknown id: clear everything
  }
  if (!kind || kind === 'openrouter') orCache = { at: 0, list: [] };
  if (providerId) scanCache.delete(providerId);
  else scanCache.clear();
  return { ok: true };
}

export async function listModels(providerId) {
  const p = getProvider(providerId);
  return modelsOf(p, () => getSecret(p.id));
}

// Models of a provider that is still being filled in (the "New provider" form): uses the typed key, or the saved
// one when editing and the key field is left empty.
export async function previewModels({ id, kind, baseUrl, key } = {}) {
  if (!KINDS[kind] || KINDS[kind].account) throw httpError(400, 'Unknown provider kind');
  const url = urlFor(kind, baseUrl);
  if (hasOwnUrl(kind) && !/^https?:\/\//.test(url)) return [];
  const saved = id && load().some((x) => x.id === id);
  return modelsOf({ kind, baseUrl: url }, async () => String(key || '').trim() || (saved ? await getSecret(id) : ''));
}

async function modelsOf(p, keyOf) {
  if (isEngineKind(p.kind)) {
    const catalog = p.kind === 'codex' ? await codexCatalog(p.configDir) : [];
    const known = catalog.length ? catalog : ENGINE_MODELS[p.kind] || [];
    const extra = (p.extraModels || []).filter((x) => x !== 'default' && !known.some(([id]) => id === x)).map((x) => [x, x]);
    return [['default', `Default (${ACCOUNTS[p.kind].app} decides)`], ...extra, ...known].map(([id, name]) => ({ id, name, free: false }));
  }
  if (p.kind === 'subscription' || p.kind === 'anthropic') {
    // the aliases always point to the newest version of each tier
    const aliases = [
      { id: 'opus', name: 'Opus (strongest)', free: false },
      { id: 'fable', name: 'Fable', free: false },
      { id: 'sonnet', name: 'Sonnet (faster)', free: false },
      { id: 'haiku', name: 'Haiku (cheapest)', free: false },
    ];
    if (p.kind === 'subscription') return aliases;
    // with an API key, also the dated models the key can use
    const hit = p.id && scanCache.get(p.id);
    if (hit && Date.now() - hit.at < 3600e3) return [...aliases, ...hit.list];
    try {
      const key = await keyOf();
      if (!key) return aliases;
      const r = await fetch('https://api.anthropic.com/v1/models?limit=1000', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) return aliases;
      const j = await r.json();
      const list = sortNewest((j.data || []).map((m) => ({ id: m.id, name: m.display_name || m.id, free: false, created: Date.parse(m.created_at) || undefined })));
      if (p.id) scanCache.set(p.id, { at: Date.now(), list });
      return [...aliases, ...list];
    } catch {
      return aliases;
    }
  }
  if (p.kind === 'openrouter') {
    if (Date.now() - orCache.at > 3600e3) {
      const r = await fetch('https://openrouter.ai/api/v1/models');
      if (!r.ok) throw httpError(502, `OpenRouter: ${r.status}`);
      const j = await r.json();
      orCache = {
        at: Date.now(),
        list: j.data
          .filter((m) => (m.supported_parameters || []).includes('tools'))
          .map((m) => ({
            id: m.id,
            name: m.name,
            free: Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0,
            context: m.context_length,
            pricePerM: { in: Number(m.pricing?.prompt || 0) * 1e6, out: Number(m.pricing?.completion || 0) * 1e6 },
            description: String(m.description || '').slice(0, 300),
            created: m.created ? m.created * 1000 : undefined,
          })),
      };
      orCache.list = sortNewest(orCache.list);
    }
    return orCache.list;
  }
  if (p.kind === 'ollama') {
    try {
      const r = await fetch(`${p.baseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
      const j = await r.json();
      return (j.models || []).map((m) => ({ id: m.name, name: m.name, free: true, size: m.size, description: `${m.details?.parameter_size || ''} ${m.details?.quantization_level || ''}`.trim() }));
    } catch {
      throw httpError(503, 'Ollama is not answering on localhost:11434. Install and start Ollama, then pull a model (e.g. "ollama pull qwen3-coder").');
    }
  }
  if (p.kind === 'openai') {
    const key = await keyOf();
    const r = await fetch(`${p.baseUrl}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(8000) }).catch((e) => {
      throw httpError(502, `Could not reach ${p.baseUrl}: ${e.message}`);
    });
    if (r.status === 401 || r.status === 403) throw httpError(400, 'The API key was not accepted.');
    if (!r.ok) throw httpError(502, `${p.baseUrl}/models answered ${r.status}`);
    const j = await r.json().catch(() => ({}));
    // embedding, safety and other non-chat models cannot answer in a chat
    const NOT_CHAT = /embed|guard|safety|clip|detector|retriever|rerank|whisper|tts|pii|calibration|decider|moderation|dall-e|image-gen/i;
    return sortNewest(
      (j.data || [])
        .filter((m) => !NOT_CHAT.test(m.id))
        .map((m) => ({ id: m.id, name: m.id, free: false, created: m.created ? m.created * 1000 : undefined }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  }
  if (p.kind === 'custom') {
    try {
      const key = await keyOf();
      const r = await fetch(`${baseOf(p.baseUrl)}/v1/models`, { headers: key ? { authorization: `Bearer ${key}`, 'x-api-key': key } : {}, signal: AbortSignal.timeout(5000) });
      const j = await r.json();
      return sortNewest((j.data || []).map((m) => ({ id: m.id, name: m.display_name || m.id, free: false, created: m.created_at ? Date.parse(m.created_at) || undefined : undefined })));
    } catch {
      return [];
    }
  }
  return [];
}

// Checks that the provider answers a tiny request. Uses Haiku-sized output to keep it cheap.
export async function testProvider(id) {
  const p = getProvider(id);
  if (isEngineKind(p.kind)) return askOnce(p.kind, { model: 'default', cwd: DATA_DIR, prompt: 'Reply with one word: works', env: accountEnv(p.kind, p.configDir) });
  const { env, model } = await processEnv(id, p.models?.haiku || p.models?.sonnet || undefined);
  return new Promise((resolve) => {
    execFile('claude', ['-p', 'Reply with one word: works', '--model', model, '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--tools='], { env, timeout: 90000, windowsHide: true, maxBuffer: 4e6 }, (err, stdout) => {
      try {
        const j = JSON.parse(stdout);
        resolve({ ok: !j.is_error, model, text: String(j.result || '').slice(0, 200), cost: j.total_cost_usd });
      } catch {
        resolve({ ok: false, model, text: String(err?.message || stdout).slice(0, 400) });
      }
    });
  });
}

// Context window of a model in tokens, for trimming a transcript sent to another app. Known sizes for the apps'
// models and OpenRouter's list; a safe default otherwise.
const CONTEXT = { subscription: 200000, anthropic: 200000, codex: 272000, gemini: 1000000, copilot: 128000, qwen: 256000, ollama: 32000, custom: 128000, openai: 128000, openrouter: 128000 };
export function contextTokens(providerId, model) {
  let p;
  try {
    p = getProvider(providerId);
  } catch {
    return 128000;
  }
  if (p.kind === 'openrouter') {
    const id = ['opus', 'sonnet', 'haiku', 'fable'].includes(model) ? p.models?.[model] : model;
    const hit = orCache.list.find((m) => m.id === id);
    if (hit?.context) return hit.context;
  }
  return CONTEXT[p.kind] || 128000;
}

// ---------- OpenRouter OAuth (PKCE) ----------

const pending = new Map(); // state -> { verifier, at }
export function openRouterLoginUrl(port) {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(12).toString('hex');
  pending.set(state, { verifier, at: Date.now() });
  const cb = `http://localhost:${port}/oauth/openrouter?state=${state}`;
  return `https://openrouter.ai/auth?callback_url=${encodeURIComponent(cb)}&code_challenge=${challenge}&code_challenge_method=S256`;
}

export async function openRouterCallback(state, code) {
  const p = pending.get(state);
  pending.delete(state);
  if (!p || Date.now() - p.at > 15 * 60e3) throw httpError(400, 'The sign-in expired. Try again.');
  const r = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: p.verifier, code_challenge_method: 'S256' }),
  });
  if (!r.ok) throw httpError(502, `OpenRouter rejected the sign-in (${r.status})`);
  const { key } = await r.json();
  const existing = load().find((x) => x.kind === 'openrouter');
  const saved = await saveProvider({ id: existing?.id, kind: 'openrouter', name: 'OpenRouter', models: existing?.models || {}, key });
  // First login: start on a free model with tool support, so the account works before any choice is made.
  if (!saved.models.sonnet) {
    const free = (await listModels(saved.id).catch(() => [])).filter((m) => m.free);
    if (free[0]) return saveProvider({ ...saved, models: { opus: free[0].id, sonnet: free[0].id, haiku: free[0].id } });
  }
  return saved;
}

export function ollamaInstalled() {
  return new Promise((resolve) => execFile('ollama', ['--version'], { windowsHide: true }, (e, out) => resolve(e ? null : String(out).trim())));
}
