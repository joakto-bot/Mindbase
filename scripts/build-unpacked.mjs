// Keeps release/win-unpacked on the newest code.
//   npm run unpacked                  rebuild if any source is newer than the last build
//   npm run unpacked -- --force       rebuild anyway
//   node scripts/build-unpacked.mjs --background   check, and if stale rebuild in a detached process (Claude Code Stop hook)
// The build goes to release/.staging first, so a failed build never touches the working app. Only at the end is a running
// Mindbase from win-unpacked closed, the folder swapped, and the app started again.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE = join(ROOT, 'release');
const TARGET = join(RELEASE, 'win-unpacked');
const STAGING = join(RELEASE, '.staging');
const STAMP = join(TARGET, '.build-stamp');
const LOCK = join(RELEASE, '.build-unpacked.lock');
const LOG = join(RELEASE, 'build-unpacked.log');
const EXE = join(TARGET, 'Mindbase.exe');

// What ends up in the app. build/vscodium is pinned and fetched separately, so it does not count.
const INPUTS = ['src', 'electron', 'server', 'memory-engine', 'extensions', 'skills-library', 'public', 'index.html', 'vite.config.js', 'package.json', 'build/bin', 'build/path.ps1', 'build/installer.nsh', 'build/vscodium.json'];
const SKIP = new Set(['node_modules', '.git', 'dist', 'release', 'vscodium', 'vscodium.tmp']);

const args = new Set(process.argv.slice(2));
const log = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  // A detached build already writes its stdout to the log.
  if (!args.has('--detached')) try { appendFileSync(LOG, line + '\n'); } catch {}
};

function newest(p) {
  let st;
  try { st = statSync(p); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  let max = 0;
  for (const e of readdirSync(p, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.endsWith('.log')) continue;
    max = Math.max(max, newest(join(p, e.name)));
  }
  return max;
}

function isStale() {
  if (!existsSync(EXE)) return true;
  let built = 0;
  try { built = Number(readFileSync(STAMP, 'utf8')) || 0; } catch {}
  return Math.max(...INPUTS.map((i) => newest(join(ROOT, i)))) > built;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function takeLock() {
  mkdirSync(RELEASE, { recursive: true });
  try {
    const pid = Number(readFileSync(LOCK, 'utf8'));
    if (pid && pid !== process.pid && alive(pid)) return false;
  } catch {}
  writeFileSync(LOCK, String(process.pid));
  return true;
}
const dropLock = () => { try { if (Number(readFileSync(LOCK, 'utf8')) === process.pid) rmSync(LOCK); } catch {} };

function run(cmd, cmdArgs) {
  log(`> ${cmd} ${cmdArgs.join(' ')}`);
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit', shell: true, windowsHide: true });
  if (r.status !== 0) throw new Error(`${cmd} ${cmdArgs.join(' ')} failed with code ${r.status}`);
}

function ps(script) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true });
  return (r.stdout || '').trim();
}

// Blocking sleep without spawning a process (each spawned powershell.exe flashed a console window).
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// PIDs of Mindbase processes started from release/win-unpacked (not an installed copy).
function runningPids() {
  const out = ps(`Get-Process Mindbase -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('${TARGET.replace(/'/g, "''")}', 'OrdinalIgnoreCase') } | ForEach-Object { $_.Id }`);
  return out.split(/\s+/).filter(Boolean).map(Number);
}

function closeApp(pids) {
  log(`closing Mindbase (${pids.join(', ')})`);
  ps(`Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() | Out-Null }`);
  for (let i = 0; i < 20 && runningPids().length; i++) sleep(500);
  const left = runningPids();
  if (left.length) {
    ps(`Stop-Process -Id ${left.join(',')} -Force -ErrorAction SilentlyContinue`);
    sleep(2000);
  }
}

function swap() {
  const old = join(RELEASE, '.win-unpacked.old');
  rmSync(old, { recursive: true, force: true });
  for (let i = 0; ; i++) {
    try {
      if (existsSync(TARGET)) renameSync(TARGET, old);
      break;
    } catch (e) {
      if (i >= 10) throw new Error(`cannot move win-unpacked aside (a file is still in use): ${e.message}`);
      sleep(1000);
    }
  }
  renameSync(join(STAGING, 'win-unpacked'), TARGET);
  rmSync(old, { recursive: true, force: true });
  rmSync(STAGING, { recursive: true, force: true });
}

// Number of chats/agents currently working in the running Mindbase (0 when the app is not running).
async function chatsRunning() {
  let port = 4317;
  try { port = JSON.parse(readFileSync(join(homedir(), '.mindbase', 'server.json'), 'utf8')).port || port; } catch {}
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(4000) });
    return Number((await r.json()).running) || 0;
  } catch { return 0; }
}

// Restarting the app kills every running chat, so wait until no agent is working (two quiet checks in a row).
// While waiting, the lock is held, so the Stop hooks of other chats do not start another build.
async function waitForIdle(why) {
  if (args.has('--now')) return;
  const deadline = Date.now() + 6 * 3600e3;
  let quiet = 0, announced = false;
  while (quiet < 2) {
    const n = await chatsRunning();
    if (n === 0) quiet++;
    else {
      quiet = 0;
      if (!announced) { log(`${n} chat(s) still working, waiting before ${why}`); announced = true; }
    }
    if (Date.now() > deadline) throw new Error('chats kept running for 6 h, giving up');
    if (quiet < 2) await new Promise((r) => setTimeout(r, quiet ? 3000 : 10000));
  }
}

async function build() {
  if (!args.has('--stage-now')) await waitForIdle('building');
  const started = Date.now();
  rmSync(STAGING, { recursive: true, force: true });
  run('npm', ['run', 'build']);
  run('npm', ['run', 'vscodium']);
  run('npx', ['electron-builder', '--win', '--dir', '-c.directories.output=release/.staging']);
  await waitForIdle('restarting Mindbase');
  const pids = runningPids();
  if (pids.length) closeApp(pids);
  swap();
  writeFileSync(STAMP, String(started));
  log(`win-unpacked updated in ${Math.round((Date.now() - started) / 1000)} s`);
  if (pids.length) {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.MINDBASE_WORKBENCH_URL;
    const child = spawn(EXE, args.has('--open-project') ? [ROOT] : [], {
      cwd: TARGET, detached: true, stdio: 'ignore', env
    });
    child.unref();
    log('Mindbase started again, PID ' + child.pid);
    for (let i = 0; i < 120; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      try {
        const info = JSON.parse(readFileSync(join(homedir(), '.mindbase', 'server.json'), 'utf8'));
        if (info.pid !== child.pid) continue;
        const response = await fetch('http://127.0.0.1:' + info.port + '/api/vscodium', { signal: AbortSignal.timeout(2000) });
        if ((await response.json()).running) return log('Verified Mindbase API and VSCodium server');
      } catch {}
    }
    throw new Error('Restart verification timed out');
  }
}

if (args.has('--background')) {
  // Stop hook: answer at once and leave the build to a detached process.
  if (!isStale()) process.exit(0);
  try { const pid = Number(readFileSync(LOCK, 'utf8')); if (pid && alive(pid)) process.exit(0); } catch {}
  mkdirSync(RELEASE, { recursive: true });
  const out = openSync(LOG, 'a');
  spawn(process.execPath, [fileURLToPath(import.meta.url), '--detached'], { cwd: ROOT, detached: true, stdio: ['ignore', out, out], windowsHide: true }).unref();
  console.log(JSON.stringify({ systemMessage: 'Rebuilding release/win-unpacked in the background (log: release/build-unpacked.log)' }));
  process.exit(0);
}

if (!args.has('--force') && !isStale()) {
  console.log('release/win-unpacked is up to date');
  process.exit(0);
}
if (!takeLock()) {
  console.log('another win-unpacked build is running');
  process.exit(0);
}
try {
  await build();
} catch (e) {
  log(`build failed: ${e.message}`);
  process.exitCode = 1;
} finally {
  dropLock();
}
