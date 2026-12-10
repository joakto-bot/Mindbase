// Model providers: the Claude subscription (default), OpenRouter (key or OAuth login, includes free models),
// local Ollama, an Anthropic API key, or any Anthropic-compatible endpoint. A provider only changes the environment
// of the `claude` process, so every mode, tool, plugin and skill keeps working the same way.
// Keys are encrypted with Windows DPAPI (CurrentUser) and decrypted only in memory when a session starts.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DATA_DIR, readJson, writeJson } from './util.mjs';
import { httpError } from './projects.mjs';

const FILE = join(DATA_DIR, 'providers.json');
const SECRETS = join(DATA_DIR, 'secrets.json');

export const KINDS = {
  subscription: { label: 'Claude subscription (account)', help: 'Your monthly plan through the signed-in Claude Code. Best quality, no extra cost.', needsKey: false },
  openrouter: { label: 'OpenRouter', help: '400+ models with one key, including free ones (marked ":free"). Sign in with your account or paste a key.', baseUrl: 'https://openrouter.ai/api', needsKey: true },
  ollama: { label: 'Ollama (local, free)', help: 'Models running on this computer. Needs Ollama 0.14+ and a downloaded model that supports tools.', baseUrl: 'http://localhost:11434', needsKey: false },
  anthropic: { label: 'Anthropic API key', help: 'Pay per token from the Anthropic Console instead of the subscription.', needsKey: true },
  custom: { label: 'Custom endpoint', help: 'Any Anthropic-compatible gateway (LiteLLM, vLLM, LM Studio, a company proxy).', needsKey: false },
};

const SUBSCRIPTION = { id: 'subscription', kind: 'subscription', name: 'Claude subscription', builtin: true };

function load() {
  const list = readJson(FILE, []);
  return [SUBSCRIPTION, ...list.filter((p) => p.id !== 'subscription')];
}
function store(list) {
  writeJson(FILE, list.filter((p) => !p.builtin));
}

export function listProviders() {
  const secrets = readJson(SECRETS, {});
  return load().map((p) => ({ ...p, hasKey: !!secrets[p.id], kindLabel: KINDS[p.kind]?.label, help: KINDS[p.kind]?.help }));
}

export function getProvider(id) {
  return load().find((p) => p.id === (id || 'subscription')) || SUBSCRIPTION;
}

export async function saveProvider(input) {
  if (!KINDS[input.kind] || input.kind === 'subscription') throw httpError(400, 'Unknown provider kind');
  const list = load();
  const id = input.id && list.some((p) => p.id === input.id) ? input.id : `${input.kind}-${randomUUID().slice(0, 8)}`;
  const prev = list.find((p) => p.id === id) || {};
  const p = {
    ...prev,
    id,
    kind: input.kind,
    name: String(input.name || KINDS[input.kind].label).slice(0, 60),
    baseUrl: input.kind === 'custom' ? String(input.baseUrl || '').trim() : KINDS[input.kind].baseUrl,
    models: {
      opus: String(input.models?.opus || '').trim(),
      sonnet: String(input.models?.sonnet || '').trim(),
      haiku: String(input.models?.haiku || '').trim(),
    },
  };
  if (p.kind === 'custom' && !/^https?:\/\//.test(p.baseUrl)) throw httpError(400, 'Enter a URL starting with http:// or https://');
  store([...list.filter((x) => x.id !== id), p]);
  if (input.key) await setSecret(id, String(input.key).trim());
  return listProviders().find((x) => x.id === id);
}

export function removeProvider(id) {
  if (id === 'subscription') throw httpError(400, 'The subscription cannot be removed');
  store(load().filter((p) => p.id !== id));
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

// Returns { env, model } for spawning claude. `model` is what to pass to --model: an alias for the subscription,
// otherwise the provider's model id (aliases opus/sonnet/haiku are mapped through the provider's model table).
export async function processEnv(providerId, requestedModel) {
  const p = getProvider(providerId);
  const env = { ...process.env };
  for (const k of STRIP) delete env[k];
  if (p.kind === 'subscription') return { env, model: requestedModel || 'opus', provider: p };

  const key = await getSecret(p.id);
  if (KINDS[p.kind].needsKey && !key) throw httpError(400, `Provider "${p.name}" has no key. Add it in Settings → Models.`);
  if (p.kind === 'anthropic') {
    env.ANTHROPIC_API_KEY = key;
  } else {
    env.ANTHROPIC_BASE_URL = p.baseUrl;
    env.ANTHROPIC_AUTH_TOKEN = key || (p.kind === 'ollama' ? 'ollama' : 'none');
    env.ANTHROPIC_API_KEY = ''; // empty, not unset: prevents a fallback to the logged-in Anthropic account
  }
  const map = p.models || {};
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

let orCache = { at: 0, list: [] };
export async function listModels(providerId) {
  const p = getProvider(providerId);
  if (p.kind === 'subscription' || p.kind === 'anthropic') {
    return [
      { id: 'opus', name: 'Opus (strongest)', free: false },
      { id: 'fable', name: 'Fable', free: false },
      { id: 'sonnet', name: 'Sonnet (faster)', free: false },
      { id: 'haiku', name: 'Haiku (cheapest)', free: false },
    ];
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
          }))
          .sort((a, b) => (b.free - a.free) || a.id.localeCompare(b.id)),
      };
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
  if (p.kind === 'custom') {
    try {
      const key = await getSecret(p.id);
      const r = await fetch(`${p.baseUrl.replace(/\/$/, '')}/v1/models`, { headers: key ? { authorization: `Bearer ${key}`, 'x-api-key': key } : {}, signal: AbortSignal.timeout(5000) });
      const j = await r.json();
      return (j.data || []).map((m) => ({ id: m.id, name: m.display_name || m.id, free: false }));
    } catch {
      return [];
    }
  }
  return [];
}

// Checks that the provider answers a tiny request. Uses Haiku-sized output to keep it cheap.
export async function testProvider(id) {
  const p = getProvider(id);
  const { env, model } = await processEnv(id, p.models?.haiku || p.models?.sonnet || undefined);
  return new Promise((resolve) => {
    execFile('claude', ['-p', '--model', model, '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--tools', '', 'Reply with one word: works'], { env, timeout: 90000, windowsHide: true, maxBuffer: 4e6 }, (err, stdout) => {
      try {
        const j = JSON.parse(stdout);
        resolve({ ok: !j.is_error, model, text: String(j.result || '').slice(0, 200), cost: j.total_cost_usd });
      } catch {
        resolve({ ok: false, model, text: String(err?.message || stdout).slice(0, 400) });
      }
    });
  });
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
