// GitHub sync per project: connect an existing repo, clone one, or create a new one (gh). A background loop pulls
// remote changes (rebase, autostash) and, when enabled, commits and pushes local changes. It never force-pushes and
// stops on a conflict, leaving the working tree as it was, so nothing is lost without the user deciding.
import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getProject, saveConfig, httpError } from './projects.mjs';

const IGNORE = ['.mindbase/sessions/', '.mindbase/skillpack/', '.mindbase/memory.db*', '.mindbase/memory-history/', 'node_modules/'];
const state = new Map(); // projectId -> status
let notify = () => {};
let isBusy = () => false;
export function setGitHooks({ broadcast, busy }) {
  notify = broadcast;
  isBusy = busy;
}

function git(dir, args, { timeout = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: dir, timeout, windowsHide: true, maxBuffer: 20e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (err, stdout, stderr) => {
      if (err) {
        const e = new Error(String(stderr || err.message).trim().split('\n').slice(-4).join('\n'));
        e.code = err.code;
        return reject(e);
      }
      resolve(String(stdout).trim());
    });
  });
}
const gh = (args, opts = {}) =>
  new Promise((resolve, reject) =>
    execFile('gh', args, { windowsHide: true, timeout: 120000, ...opts }, (err, out, errOut) => (err ? reject(new Error(String(errOut || err.message).trim())) : resolve(String(out).trim()))),
  );

export const gitConfig = (p) => ({ autoPull: true, autoPush: false, intervalSec: 60, branch: '', ...(p.config.git || {}) });

function ensureIgnore(dir) {
  const f = join(dir, '.gitignore');
  const cur = existsSync(f) ? readFileSync(f, 'utf8') : '';
  const missing = IGNORE.filter((l) => !cur.split(/\r?\n/).includes(l));
  if (missing.length) (cur ? appendFileSync : writeFileSync)(f, `${cur && !cur.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`, 'utf8');
}

export async function ghStatus() {
  try {
    const out = await gh(['auth', 'status', '--active']);
    const user = /account (\S+)/.exec(out)?.[1] || /as (\S+)/.exec(out)?.[1] || '';
    return { installed: true, loggedIn: true, user };
  } catch (e) {
    return { installed: !/ENOENT|not recognized/.test(e.message), loggedIn: false, user: '' };
  }
}

// `gh auth login --web` prints a one-time code, then waits while the user approves in the browser.
let loginProc = null;
export function ghLogin() {
  return new Promise((resolve, reject) => {
    if (loginProc) loginProc.kill();
    const proc = spawn('gh', ['auth', 'login', '--web', '--git-protocol', 'https', '--hostname', 'github.com', '--scopes', 'repo,workflow'], { windowsHide: true });
    loginProc = proc;
    let buf = '';
    let sent = false;
    const onData = (d) => {
      buf += d;
      // Old gh: "one-time code: ABCD-1234". Newer gh: "One-time code (ABCD-1234) copied to clipboard".
      const code = /code\W{0,4}([A-Z0-9]{4}-[A-Z0-9]{4})/i.exec(buf)?.[1]?.toUpperCase();
      if (code && !sent) {
        sent = true;
        proc.stdin.write('\n'); // "Press Enter to open github.com in your browser"
        resolve({ code, url: 'https://github.com/login/device' });
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('close', async (c) => {
      loginProc = null;
      if (!sent) return reject(new Error(buf.trim().slice(-400) || `gh exited with code ${c}`));
      if (c === 0) {
        await gh(['auth', 'setup-git']).catch(() => {});
        notify({ t: 'git', projectId: null });
      }
    });
    setTimeout(() => !sent && (proc.kill(), reject(new Error('gh did not return a login code'))), 30000);
  });
}

async function remoteUrl(dir) {
  return git(dir, ['remote', 'get-url', 'origin']).catch(() => '');
}

export async function status(projectId, { fetch = false } = {}) {
  const p = getProject(projectId);
  const cfg = gitConfig(p);
  const base = { ...state.get(projectId), config: cfg };
  if (!existsSync(join(p.dir, '.git'))) return { ...base, repo: false };
  try {
    if (fetch) await git(p.dir, ['fetch', '--quiet', 'origin']).catch(() => {});
    const branch = await git(p.dir, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '');
    const remote = await remoteUrl(p.dir);
    const porcelain = await git(p.dir, ['status', '--porcelain']);
    const changes = porcelain ? porcelain.split('\n').length : 0;
    let ahead = 0;
    let behind = 0;
    let upstream = '';
    try {
      upstream = await git(p.dir, ['rev-parse', '--abbrev-ref', '@{u}']);
      const [b, a] = (await git(p.dir, ['rev-list', '--left-right', '--count', '@{u}...HEAD'])).split(/\s+/).map(Number);
      ahead = a;
      behind = b;
    } catch {
      // no upstream yet
    }
    const last = await git(p.dir, ['log', '-1', '--format=%h%x09%s%x09%cI']).catch(() => '');
    const [hash, subject, date] = last.split('\t');
    const rebasing = existsSync(join(p.dir, '.git', 'rebase-merge')) || existsSync(join(p.dir, '.git', 'rebase-apply')) || existsSync(join(p.dir, '.git', 'MERGE_HEAD'));
    return { ...base, repo: true, branch, remote, upstream, changes, ahead, behind, rebasing, lastCommit: hash ? { hash, subject, date } : null, web: webUrl(remote) };
  } catch (e) {
    return { ...base, repo: true, error: e.message };
  }
}

function webUrl(remote) {
  const m = /github\.com[:/](.+?)(\.git)?$/.exec(remote || '');
  return m ? `https://github.com/${m[1]}` : null;
}

// Connect: init if needed, set origin, set upstream. url may be empty when creating a repo with gh.
export async function connect(projectId, { url, create, name, visibility = 'private' }) {
  const p = getProject(projectId);
  ensureIgnore(p.dir);
  if (!existsSync(join(p.dir, '.git'))) await git(p.dir, ['init', '-b', 'main']);
  const hasCommit = await git(p.dir, ['rev-parse', 'HEAD']).then(() => true, () => false);
  if (!hasCommit) {
    await git(p.dir, ['add', '-A']);
    await git(p.dir, ['commit', '-m', 'Initial commit (Mindbase)']).catch(async (e) => {
      if (/user\.(name|email)|identity/i.test(e.message)) throw httpError(400, 'Git does not know your name and e-mail yet. Set them once in a terminal: git config --global user.name "…" and git config --global user.email "…"');
      throw e;
    });
  }
  if (create) {
    const repoName = String(name || p.slug).replace(/[^\w.-]/g, '-');
    if (await remoteUrl(p.dir)) throw httpError(409, 'This project already has a remote repository (origin).');
    await gh(['repo', 'create', repoName, `--${visibility === 'public' ? 'public' : 'private'}`, '--source', '.', '--remote', 'origin', '--push'], { cwd: p.dir });
  } else {
    if (!/^(https:\/\/|git@|file:\/\/)[\w.@:/~-]+$/.test(String(url || ''))) throw httpError(400, 'Enter a repository URL, e.g. https://github.com/user/project.git');
    const cur = await remoteUrl(p.dir);
    await git(p.dir, cur ? ['remote', 'set-url', 'origin', url] : ['remote', 'add', 'origin', url]);
    await git(p.dir, ['fetch', 'origin']);
    const branch = await git(p.dir, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const remoteHas = await git(p.dir, ['ls-remote', '--heads', 'origin', branch]).then((o) => !!o);
    if (remoteHas) {
      await git(p.dir, ['branch', '--set-upstream-to', `origin/${branch}`]);
      await pull(p, 'connect');
    } else await git(p.dir, ['push', '-u', 'origin', branch]);
  }
  saveConfig(projectId, { git: { ...gitConfig(p), enabled: true } });
  return status(projectId);
}

export async function cloneInto(url, dir) {
  if (!/^(https:\/\/|git@|file:\/\/)[\w.@:/~-]+$/.test(String(url || ''))) throw httpError(400, 'Invalid repository URL');
  await new Promise((resolve, reject) => execFile('git', ['clone', url, dir], { windowsHide: true, timeout: 600000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, o, er) => (e ? reject(httpError(400, String(er || e.message).trim())) : resolve())));
}

async function pull(p, why) {
  try {
    await git(p.dir, ['pull', '--rebase', '--autostash', '--quiet']);
    return true;
  } catch (e) {
    await git(p.dir, ['rebase', '--abort']).catch(() => {});
    setState(p.id, { conflict: true, error: `Conflict while pulling (${why}). Local and remote changes touch the same lines. Resolve it in the editor or ask Claude: "resolve the GitHub conflict".\n${e.message}` });
    return false;
  }
}

function setState(id, patch) {
  state.set(id, { ...state.get(id), ...patch, at: new Date().toISOString() });
  notify({ t: 'git', projectId: id });
}

// One sync step. reason: 'interval' | 'turn end' | 'manual'.
export async function sync(projectId, reason = 'manual', { message } = {}) {
  const p = getProject(projectId);
  const cfg = gitConfig(p);
  if (!existsSync(join(p.dir, '.git'))) throw httpError(400, 'The project is not a git repository.');
  if (state.get(projectId)?.running) return status(projectId);
  setState(projectId, { running: true });
  const log = [];
  try {
    const remote = await remoteUrl(p.dir);
    const manual = reason === 'manual';
    if ((cfg.autoPush || manual) && !(isBusy(projectId) && !manual)) {
      const dirty = await git(p.dir, ['status', '--porcelain']);
      if (dirty) {
        await git(p.dir, ['add', '-A']);
        const msg = message || `Mindbase: changes ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
        await git(p.dir, ['commit', '-m', msg]);
        log.push(`zapisano zmiany: ${msg}`);
      }
    }
    if (remote && (cfg.autoPull || manual)) {
      await git(p.dir, ['fetch', '--quiet', 'origin']);
      const st = await status(projectId);
      if (st.behind > 0) {
        if (await pull(p, reason)) log.push(`pulled ${st.behind} changes from GitHub`);
        else return status(projectId);
      }
    }
    if (remote && (cfg.autoPush || manual)) {
      const st = await status(projectId);
      if (st.ahead > 0 || !st.upstream) {
        await git(p.dir, st.upstream ? ['push', '--quiet'] : ['push', '-u', 'origin', st.branch]);
        log.push(`pushed ${st.ahead || 'new'} commit(s) to GitHub`);
      }
    }
    setState(projectId, { running: false, conflict: false, error: null, lastSync: new Date().toISOString(), lastLog: log.length ? log : state.get(projectId)?.lastLog || [] });
  } catch (e) {
    setState(projectId, { running: false, error: e.message });
  }
  return status(projectId);
}

export function saveGitConfig(projectId, patch) {
  const p = getProject(projectId);
  const next = { ...gitConfig(p), ...patch };
  next.intervalSec = Math.min(Math.max(Number(next.intervalSec) || 60, 15), 3600);
  saveConfig(projectId, { git: next });
  return next;
}

// Background loop: each enabled project syncs on its own interval.
const lastRun = new Map();
export function startLoop(listProjects) {
  setInterval(async () => {
    for (const meta of listProjects()) {
      let p;
      try {
        p = getProject(meta.id);
      } catch {
        continue;
      }
      const cfg = gitConfig(p);
      if (!cfg.enabled || (!cfg.autoPull && !cfg.autoPush) || state.get(p.id)?.conflict) continue;
      if (Date.now() - (lastRun.get(p.id) || 0) < cfg.intervalSec * 1000) continue;
      lastRun.set(p.id, Date.now());
      sync(p.id, 'interval').catch(() => {});
    }
  }, 15000).unref();
}

export function onTurnEnd(projectId) {
  try {
    const cfg = gitConfig(getProject(projectId));
    if (cfg.enabled && cfg.autoPush && !state.get(projectId)?.conflict) setTimeout(() => sync(projectId, 'end of turn').catch(() => {}), 1500);
  } catch {
    // project removed
  }
}

export function clearConflict(projectId) {
  setState(projectId, { conflict: false, error: null });
  return status(projectId);
}
