// Subscription accounts: AI apps you sign in to with a paid (or free) plan instead of an API key.
// Each one is a command-line agent installed on this computer: Claude Code, OpenAI Codex (ChatGPT plan),
// Gemini CLI (Google account), GitHub Copilot CLI and Qwen Code. Mindbase never sees the password or token:
// signing in, out and switching accounts runs the app's own login in a console window, and the status is read
// from the app (or from the credentials file it keeps in the user's home folder).
import { execFile, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const HOME = homedir();
const NODE_ENV = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {};

const readJsonSafe = (f) => {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

// kind -> definition. `cli` is the command, `npm` the package that installs it.
export const ACCOUNTS = {
  subscription: {
    app: 'Claude Code',
    vendor: 'Anthropic',
    plan: 'Claude Pro or Max',
    cli: 'claude',
    npm: '@anthropic-ai/claude-code',
    login: { cmd: 'claude auth login --claudeai', hint: 'A browser window opens. Sign in to claude.ai, then close this window.' },
    logout: { run: ['auth', 'logout'] },
    switchCmd: 'claude auth logout & claude auth login --claudeai',
  },
  codex: {
    app: 'Codex CLI',
    vendor: 'OpenAI',
    plan: 'ChatGPT Plus, Pro, Business or Edu',
    cli: 'codex',
    npm: '@openai/codex',
    login: { cmd: 'codex login', hint: 'A browser window opens. Choose Sign in with ChatGPT, then close this window.' },
    logout: { run: ['logout'] },
    switchCmd: 'codex logout & codex login',
  },
  gemini: {
    app: 'Gemini CLI',
    vendor: 'Google',
    plan: 'a Google account (free daily quota) or Google AI Pro or Ultra',
    cli: 'gemini',
    npm: '@google/gemini-cli',
    login: { cmd: 'gemini', hint: 'Choose Login with Google and finish in the browser. Then type /quit and close this window.' },
    logout: { files: ['.gemini/oauth_creds.json', '.gemini/google_accounts.json'] },
  },
  copilot: {
    app: 'GitHub Copilot CLI',
    vendor: 'GitHub',
    plan: 'GitHub Copilot Pro, Pro+, Business or Enterprise',
    cli: 'copilot',
    npm: '@github/copilot',
    login: { cmd: 'copilot', hint: 'Type /login and follow the steps. Then type /exit and close this window.' },
    logout: { cmd: 'copilot', hint: 'Type /logout, then /exit and close this window.' },
  },
  qwen: {
    app: 'Qwen Code',
    vendor: 'Alibaba Qwen',
    plan: 'a free Qwen account (daily request quota)',
    cli: 'qwen',
    npm: '@qwen-code/qwen-code',
    login: { cmd: 'qwen', hint: 'Choose Qwen OAuth and finish in the browser. Then type /quit and close this window.' },
    logout: { files: ['.qwen/oauth_creds.json'] },
  },
};

export const isAccountKind = (kind) => !!ACCOUNTS[kind];

// Apps that keep a separate login in a folder named by an environment variable: only these can have a second
// account in Mindbase. Gemini CLI, Copilot CLI and Qwen Code keep one login per Windows user.
export const ACCOUNT_DIR_ENV = { subscription: 'CLAUDE_CONFIG_DIR', codex: 'CODEX_HOME' };
export const supportsMultiple = (kind) => !!ACCOUNT_DIR_ENV[kind];
// Extra environment for an account with its own login folder ({} for the app's default login).
export const accountEnv = (kind, configDir) => (configDir && ACCOUNT_DIR_ENV[kind] ? { [ACCOUNT_DIR_ENV[kind]]: configDir } : {});

// A new login folder. For Claude Code it links the main plugins, skills, agents and commands (junctions need no
// admin rights) and copies settings.json and CLAUDE.md, so the second account works with the same setup.
export function prepareAccountDir(kind, dir) {
  mkdirSync(dir, { recursive: true });
  if (kind !== 'subscription') return;
  const main = join(HOME, '.claude');
  for (const sub of ['plugins', 'skills', 'agents', 'commands']) {
    const from = join(main, sub);
    const to = join(dir, sub);
    if (existsSync(from) && !existsSync(to)) {
      try {
        symlinkSync(from, to, 'junction');
      } catch {
        // without the link the account still works, just without that folder
      }
    }
  }
  for (const f of ['settings.json', 'CLAUDE.md']) {
    const from = join(main, f);
    const to = join(dir, f);
    if (existsSync(from) && !existsSync(to)) {
      try {
        copyFileSync(from, to);
      } catch {
        // optional
      }
    }
  }
}
// Kinds that are not Claude Code: chats run through Mindbase's engine adapter (server/engines.mjs).
export const isEngineKind = (kind) => isAccountKind(kind) && kind !== 'subscription';

// ---------- finding the executable ----------

function where(name) {
  return new Promise((resolve) => execFile('where.exe', [name], { windowsHide: true, timeout: 8000 }, (e, out) => resolve(e ? [] : String(out).split(/\r?\n/).map((x) => x.trim()).filter(Boolean))));
}

// npm installs a .cmd shim, which Node cannot start without a shell. The shim names the real entry point
// (a .js file run by Node, or a native .exe): start that directly so arguments are passed safely.
function fromShim(cmdPath) {
  let text = '';
  try {
    text = readFileSync(cmdPath, 'utf8');
  } catch {
    return null;
  }
  const m = text.match(/"%dp0%\\(?!node\.exe")([^"]+?\.(js|cjs|mjs|exe))"/i);
  if (!m) return null;
  const target = join(dirname(cmdPath), m[1]);
  if (!existsSync(target)) return null;
  return m[2].toLowerCase() === 'exe' ? { cmd: target, pre: [], env: {} } : { cmd: process.execPath, pre: [target], env: NODE_ENV };
}

const resolved = new Map(); // name -> { at, value }
// { cmd, pre, env, shell } or null when the app is not installed.
export async function resolveCli(name) {
  const hit = resolved.get(name);
  if (hit && Date.now() - hit.at < 60e3) return hit.value;
  const found = await where(name);
  let value = null;
  const exe = found.find((f) => /\.exe$/i.test(f));
  if (exe) value = { cmd: exe, pre: [], env: {} };
  else {
    const shim = found.find((f) => /\.cmd$/i.test(f));
    if (shim) value = fromShim(shim) || { cmd: shim, pre: [], env: {}, shell: true };
  }
  resolved.set(name, { at: Date.now(), value });
  return value;
}
export const forgetCli = () => resolved.clear();

// Run an installed CLI to completion. Resolves { code, out, err }; never rejects.
export async function runCli(name, args, { timeout = 20000, input, cwd, env } = {}) {
  const c = await resolveCli(name);
  if (!c) return { code: -1, out: '', err: `${name} is not installed` };
  return new Promise((resolve) => {
    const p = execFile(c.cmd, [...c.pre, ...args], { windowsHide: true, timeout, cwd, shell: !!c.shell, env: { ...process.env, ...c.env, ...(env || {}), NO_COLOR: '1' }, maxBuffer: 8e6 }, (e, out, err) =>
      resolve({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out || ''), err: String(err || e?.message || '') }),
    );
    p.stdin?.end(input ?? '');
  });
}

// ---------- console windows for interactive sign-in ----------

const cmdEscape = (s) => String(s).replace(/([&|<>^()%!"])/g, '^$1');

// Opens a new console window that runs `command` (a cmd.exe line) and stays open.
export function openConsole(title, command, hint) {
  const line = `title ${cmdEscape(title)} & echo. & echo ${cmdEscape(hint || '')} & echo. & ${command}`;
  const p = spawn('cmd.exe', ['/k', line], { detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true });
  p.on('error', () => {});
  p.unref();
}

// ---------- status ----------

async function version(kind) {
  const a = ACCOUNTS[kind];
  const r = await runCli(a.cli, ['--version'], { timeout: 20000 });
  const m = `${r.out}\n${r.err}`.match(/\d+\.\d+(\.\d+)?[\w.-]*/);
  // a shim that only says "not found" (no version number) means the app is not really there
  return r.code === 0 && m ? m[0] : null;
}

async function signedIn(kind, configDir) {
  const env = accountEnv(kind, configDir);
  switch (kind) {
    case 'subscription': {
      const r = await runCli('claude', ['auth', 'status', '--json'], { env });
      let j = null;
      try {
        j = JSON.parse(r.out);
      } catch {
        // older Claude Code without `auth status`: unknown
      }
      if (!j) return { signedIn: null };
      const plan = j.subscriptionType || j.planTier || '';
      return { signedIn: !!j.loggedIn, who: j.email || j.orgName || '', plan: plan ? `Claude ${plan[0].toUpperCase()}${plan.slice(1)}` : j.authMethod === 'console' ? 'Anthropic Console (API billing)' : '' };
    }
    case 'codex': {
      const r = await runCli('codex', ['login', 'status'], { env });
      const text = `${r.out}\n${r.err}`;
      if (/not logged in/i.test(text)) return { signedIn: false };
      if (/logged in/i.test(text)) return { signedIn: true, plan: /chatgpt/i.test(text) ? 'ChatGPT plan' : /api key/i.test(text) ? 'OpenAI API key' : '' };
      return { signedIn: r.code === 0 ? true : null };
    }
    case 'gemini': {
      const creds = join(HOME, '.gemini', 'oauth_creds.json');
      const acc = readJsonSafe(join(HOME, '.gemini', 'google_accounts.json'));
      return { signedIn: existsSync(creds), who: acc?.active || '', plan: 'Google account' };
    }
    case 'qwen': {
      return { signedIn: existsSync(join(HOME, '.qwen', 'oauth_creds.json')), plan: 'Qwen OAuth' };
    }
    case 'copilot': {
      const cfg = readJsonSafe(join(HOME, '.copilot', 'config.json'));
      const users = cfg?.logged_in_users || [];
      const last = cfg?.last_logged_in_user;
      if (last || users.length) return { signedIn: true, who: last?.login || users[0]?.login || '' };
      if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || process.env.COPILOT_GITHUB_TOKEN) return { signedIn: true, who: 'token from the environment' };
      return { signedIn: cfg ? false : null };
    }
    default:
      return { signedIn: null };
  }
}

// { kind, app, vendor, plan, installed, version, signedIn: true|false|null (unknown), who }
// `configDir`: the login folder of an extra account (none for the app's default login).
export async function accountStatus(kind, configDir) {
  const a = ACCOUNTS[kind];
  if (!a) return null;
  const v = await version(kind);
  const base = { kind, app: a.app, vendor: a.vendor, plan: a.plan, npm: a.npm, installed: !!v, version: v, multiple: supportsMultiple(kind) };
  if (!v) return { ...base, signedIn: false };
  const s = await signedIn(kind, configDir).catch(() => ({ signedIn: null }));
  return { ...base, ...s, plan: s.plan || a.plan };
}

export async function allAccounts() {
  return Promise.all(Object.keys(ACCOUNTS).map(accountStatus));
}

// ---------- actions ----------

// cmd.exe prefix that points the app at an extra account's login folder.
const envPrefix = (kind, configDir) =>
  Object.entries(accountEnv(kind, configDir))
    .map(([k, v]) => `set "${k}=${v}" & `)
    .join('');

export async function login(kind, configDir) {
  const a = ACCOUNTS[kind];
  openConsole(`Mindbase - sign in to ${a.app}`, envPrefix(kind, configDir) + a.login.cmd, a.login.hint);
  return { ok: true, hint: a.login.hint };
}

export async function switchAccount(kind, configDir) {
  const a = ACCOUNTS[kind];
  if (a.switchCmd) {
    openConsole(`Mindbase - switch ${a.app} account`, envPrefix(kind, configDir) + a.switchCmd, a.login.hint);
    return { ok: true, hint: a.login.hint };
  }
  await logout(kind, configDir);
  return login(kind, configDir);
}

export async function logout(kind, configDir) {
  const a = ACCOUNTS[kind];
  const how = a.logout;
  if (how.run) {
    const r = await runCli(a.cli, how.run, { timeout: 30000, env: accountEnv(kind, configDir) });
    if (r.code !== 0) return { ok: false, error: (r.err || r.out).trim().slice(0, 400) || `${a.app} could not sign out` };
    return { ok: true };
  }
  if (how.files) {
    for (const f of how.files) rmSync(join(HOME, f), { force: true });
    return { ok: true };
  }
  openConsole(`Mindbase - sign out of ${a.app}`, how.cmd, how.hint);
  return { ok: true, hint: how.hint };
}

export async function install(kind) {
  const a = ACCOUNTS[kind];
  forgetCli();
  openConsole(`Mindbase - install ${a.app}`, `npm install -g ${a.npm}`, `Installing ${a.app} with npm. Close this window when it finishes.`);
  return { ok: true };
}
