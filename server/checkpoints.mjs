// Checkpoints (after Hermes Agent and Cline): before every Claude turn the project files are snapshotted into a
// shadow Git repository at <project>/.mindbase/checkpoints.git. It is separate from the project's own Git, so
// it never touches your history, branches or index. Restoring a checkpoint first snapshots the current state,
// so a restore can itself be undone.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

const EXCLUDE = ['.mindbase/', '.git/', 'node_modules/', 'dist/', 'build/', 'out/', '.next/', '.nuxt/', '.cache/', '.turbo/', '.venv/', 'venv/', '__pycache__/', '*.pyc', 'target/', '.DS_Store', 'Thumbs.db', '*.log'];
const MAX_FILE_MB = 25;

const gitDir = (p) => join(p.dir, '.mindbase', 'checkpoints.git');

function git(p, args, { input } = {}) {
  return new Promise((res, rej) => {
    const child = execFile(
      'git',
      [`--git-dir=${gitDir(p)}`, `--work-tree=${p.dir}`, '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.longpaths=true', ...args],
      { cwd: p.dir, windowsHide: true, timeout: 120000, maxBuffer: 50e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'Mindbase', GIT_AUTHOR_EMAIL: 'checkpoints@mindbase.local', GIT_COMMITTER_NAME: 'Mindbase', GIT_COMMITTER_EMAIL: 'checkpoints@mindbase.local' } },
      (e, out, err) => (e ? rej(new Error(String(err || e.message).trim().slice(0, 500))) : res(String(out))),
    );
    if (input !== undefined) child.stdin.end(input);
  });
}

async function ensureRepo(p) {
  const gd = gitDir(p);
  if (!existsSync(join(gd, 'HEAD'))) {
    mkdirSync(gd, { recursive: true });
    await git(p, ['init', '--quiet']);
    await git(p, ['config', 'core.bigFileThreshold', '8m']);
    await git(p, ['config', 'gc.auto', '256']);
  }
  mkdirSync(join(gd, 'info'), { recursive: true });
  writeFileSync(join(gd, 'info', 'exclude'), `${EXCLUDE.join('\n')}\n`, 'utf8');
}

// Snapshot the working tree. Returns { commit, changed } or null when the project cannot be snapshotted.
export async function snapshot(p, label = 'checkpoint') {
  if (p.kind === 'quick' || !p.dir || !existsSync(p.dir)) return null;
  try {
    await ensureRepo(p);
    await git(p, ['add', '-A', '--ignore-errors', '.']);
    // keep huge files out of the shadow repo
    const big = (await git(p, ['diff', '--cached', '--name-only', '-z']).catch(() => ''))
      .split('\0')
      .filter(Boolean);
    for (const f of big.slice(0, 2000)) {
      try {
        const { size } = statSync(join(p.dir, f));
        if (size > MAX_FILE_MB * 1024 * 1024) await git(p, ['rm', '--cached', '--quiet', '--', f]);
      } catch {
        // deleted files have no size
      }
    }
    const head = (await git(p, ['rev-parse', '--verify', '--quiet', 'HEAD']).catch(() => '')).trim();
    const changed = head ? (await git(p, ['diff', '--cached', '--name-only', 'HEAD'])).split('\n').filter(Boolean).length : -1;
    if (head && changed === 0) return { commit: head, changed: 0 };
    await git(p, ['commit', '--quiet', '--no-verify', '--allow-empty', '-m', label.slice(0, 200)]);
    return { commit: (await git(p, ['rev-parse', 'HEAD'])).trim(), changed };
  } catch {
    return null;
  }
}

// What changed in the project files since a checkpoint (for the UI before restoring).
export async function diffSince(p, commit) {
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error('Invalid checkpoint');
  await ensureRepo(p);
  await git(p, ['add', '-A', '--ignore-errors', '.']);
  const out = await git(p, ['diff', '--cached', '--name-status', commit]);
  return out
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [st, ...rest] = l.split('\t');
      return { status: st[0], path: rest[rest.length - 1] };
    });
}

// Put every tracked file back as it was at the checkpoint and remove files created after it.
export async function restore(p, commit) {
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error('Invalid checkpoint');
  const before = await snapshot(p, `before restoring ${commit.slice(0, 8)}`);
  const added = (await git(p, ['diff', '--name-only', '--diff-filter=A', commit, 'HEAD'])).split('\n').filter(Boolean);
  await git(p, ['restore', `--source=${commit}`, '--staged', '--worktree', '--', '.']);
  const root = resolve(p.dir);
  for (const f of added) {
    const abs = resolve(root, f);
    if (abs.startsWith(root + sep)) rmSync(abs, { force: true });
  }
  await snapshot(p, `restored ${commit.slice(0, 8)}`);
  return { restoredTo: commit, undo: before?.commit || null, removed: added.length };
}

export async function reviewDiff(p, base, head) {
  if (![base, head].every(x => /^[a-f0-9]{40}$/.test(x))) throw new Error('Invalid run checkpoint');
  const diff = await git(p, ['diff', '--no-ext-diff', base, head, '--', '*.js', '*.ts', '*.tsx', '*.jsx', '*.mjs', '*.cjs', '*.html', '*.css', '*.py', 'package.json', ':(exclude)memory/**']);
  if (diff.length > 60000) throw new Error('Patch too large for independent review. Split the task.');
  return diff;
}

export async function timeline(p) {
  if (!existsSync(join(gitDir(p), 'HEAD'))) return [];
  const log = await git(p, ['log', '-100', '--format=%H%x09%cI%x09%s']);
  return log.trim().split('\n').filter(Boolean).map(row => {
    const [commit, date, label] = row.split('\t');
    return { commit, date, label };
  });
}
