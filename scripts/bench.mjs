#!/usr/bin/env node
// Benchmark runner: drives a running Mindbase through its HTTP API, builds the reference projects in bench/projects
// from a fixed first message, then measures cost, time, success, picks, interventions, code quality and UI look.
// Spec: docs/superpowers/specs/2026-12-13-benchmark-suite-design.md
//
//   node scripts/bench.mjs [--project landing|crud|cli|all] [--config <name>|all] [--reps 3] [--out bench/results]
//                          [--url http://127.0.0.1:PORT] [--headless] [--no-review] [--keep] [--yes]
//   node scripts/bench.mjs --measure <folder> --project <name>     (only the measurements, on an existing folder)
//
// It spends the AI subscription of the signed-in accounts. Never run it from CI.
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve, extname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { IdleTracker, NUDGE, MAX_NUDGES, assertionlessTests, parseTestSummary, parseTranscript, pending, shouldNudge, sumUsage } from './bench-lib.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BENCH = join(REPO, 'bench');
const TOOLS = join(BENCH, 'tools');
const DATA = process.env.MINDBASE_DATA_DIR || join(homedir(), '.mindbase');
const ACCEPT_DIR = '_bench_acceptance';
const SKIP_DIRS = new Set(['node_modules', '.git', '.mindbase', 'memory', 'research', ACCEPT_DIR, 'coverage', '.bench-cov', '.bench-jscpd', 'dist', 'build', '.claude']);
const SOURCE_EXT = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.css', '.html', '.json', '.vue', '.svelte']);
const WIN = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------- arguments ----------
function parseArgs(argv) {
  const a = { project: 'all', config: 'all', reps: 3, out: join(BENCH, 'results'), review: true, keep: false, yes: false, headless: false, url: null, measure: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === '--project') a.project = v();
    else if (k === '--config') a.config = v();
    else if (k === '--reps') {
      a.reps = Number(v());
      if (!Number.isSafeInteger(a.reps) || a.reps < 1) throw new Error('--reps must be a positive integer');
    }
    else if (k === '--out') a.out = resolve(v());
    else if (k === '--url') a.url = v();
    else if (k === '--measure') a.measure = resolve(v());
    else if (k === '--no-review') a.review = false;
    else if (k === '--keep') a.keep = true;
    else if (k === '--yes') a.yes = true;
    else if (k === '--headless') a.headless = true;
    else if (k === '--help' || k === '-h') a.help = true;
    else throw new Error(`Unknown option ${k}`);
  }
  return a;
}

const readJsonFile = (f, fb = null) => {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return fb;
  }
};
const projectsList = () => readdirSync(join(BENCH, 'projects')).filter((n) => existsSync(join(BENCH, 'projects', n, 'task.md')));
const benchJson = (name) => readJsonFile(join(BENCH, 'projects', name, 'bench.json'), {});

// ---------- the Mindbase server ----------
async function findServer(args, { start = true } = {}) {
  if (args.url) return args.url.replace(/\/$/, '');
  const info = readJsonFile(join(DATA, 'server.json'));
  if (info?.port) {
    const url = `http://127.0.0.1:${info.port}`;
    try {
      const r = await fetch(`${url}/api/state`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) return url;
    } catch {}
  }
  if (!start) return null;
  if (!args.headless) throw new Error('Mindbase is not running. Start the app (screenshots need it), pass --url, or pass --headless to start a server here.');
  const { startServer } = await import('../server/index.mjs');
  const { url } = await startServer({ port: 0 });
  log('Started a headless Mindbase server at', url, '(no screenshot audit)');
  return url;
}

function api(base) {
  const call = async (method, path, body) => {
    // the server blocks non-GET requests without its own Origin (CSRF guard); the bundled MCP tools send it the same way
    const headers = { origin: base, ...(body ? { 'content-type': 'application/json' } : {}) };
    const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!r.ok) throw Object.assign(new Error(`${method} ${path}: ${r.status} ${data?.error || text}`.slice(0, 500)), { status: r.status });
    return data;
  };
  return { get: (p) => call('GET', p), put: (p, b) => call('PUT', p, b), post: (p, b) => call('POST', p, b || {}), del: (p) => call('DELETE', p) };
}

// ---------- processes ----------
function run(cmd, args, { cwd, env = process.env, timeoutMs = 300000, shell = WIN } = {}) {
  return new Promise((ok) => {
    const t0 = Date.now();
    const q = (x) => (shell && /[\s&()^|<>]/.test(x) && !/^".*"$/.test(x) ? `"${x}"` : x);
    const p = shell ? spawn([cmd, ...args].map(q).join(' '), { cwd, env, shell, windowsHide: true }) : spawn(cmd, args, { cwd, env, windowsHide: true });
    let out = '';
    p.stdout?.on('data', (d) => (out += d));
    p.stderr?.on('data', (d) => (out += d));
    const timer = setTimeout(() => killTree(p), timeoutMs);
    p.on('error', (e) => {
      clearTimeout(timer);
      ok({ code: -1, out: String(e.message), ms: Date.now() - t0 });
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      ok({ code, out, ms: Date.now() - t0, timedOut: Date.now() - t0 >= timeoutMs });
    });
  });
}

function killTree(p) {
  if (!p || p.exitCode != null) return;
  if (WIN) spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
  else p.kill('SIGKILL');
}

const freePort = () =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

const tool = (name) => join(TOOLS, 'node_modules', '.bin', WIN ? `${name}.cmd` : name);

function ensureTools() {
  if (existsSync(tool('eslint'))) return true;
  log('Installing pinned quality tools into bench/tools …');
  const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: TOOLS, shell: WIN, stdio: 'inherit', windowsHide: true });
  return r.status === 0 && existsSync(tool('eslint'));
}

// ---------- one run ----------
async function buildRun({ A, name, configName, config, rep, runId }) {
  const spec = benchJson(name);
  const dir = join(tmpdir(), 'mindbase-bench', runId, name);
  mkdirSync(dir, { recursive: true });
  const content = join(BENCH, 'projects', name, 'content');
  if (existsSync(content)) cpSync(content, join(dir, 'content'), { recursive: true });
  const project = await A.post('/api/projects', { name: `bench-${name}-${runId}`, dir, memory: false,
    ...config.options, models: [{ provider: 'codex', model: config.options.model }] });
  const task = readFileSync(join(BENCH, 'projects', name, 'task.md'), 'utf8');
  const budgetMs = (spec.budgetMinutes || 45) * 60000;
  const counters = { permissions: 0, nudges: 0, waits: 0, waitMs: 0 };
  const t0 = Date.now();
  let waitStart = null;
  const activeMs = () => Date.now() - t0 - counters.waitMs - (waitStart ? Date.now() - waitStart : 0);

  log(`[${name} · ${configName} · ${rep}] building in ${dir}`);
  const sess = await A.post(`/api/projects/${project.id}/send`, { key: null, text: task, mode: config.mode || 'chat', options: config.options || {}, modeOptions: config.modeOptions || {} });
  const key = sess.key;
  const idle = new IdleTracker();
  let finished = false;
  let stopped = false;
  for (;;) {
    await sleep(5000);
    const list = (await A.get(`/api/projects/${project.id}/sessions`)) || [];
    const { permission, waiting } = pending(list);
    for (const s of permission) {
      for (const req of s.pending || []) {
        try {
          await A.post(`/api/projects/${project.id}/sessions/${s.key}/permission`, { reqId: req.reqId ?? req.id, allow: true });
          counters.permissions++;
        } catch {}
      }
    }
    if (waiting.length && waitStart == null) {
      waitStart = Date.now();
      counters.waits++;
      log('  waiting for a usage limit to reset …');
    } else if (!waiting.length && waitStart != null) {
      counters.waitMs += Date.now() - waitStart;
      waitStart = null;
    }
    if (waitStart != null && Date.now() - waitStart > 30 * 60000) {
      log('  usage-limit wait over 30 min: stopping this run');
      stopped = true;
      break;
    }
    if (activeMs() > budgetMs) {
      log('  time budget reached: interrupting');
      for (const s of list.filter((x) => x.status === 'running')) await A.post(`/api/projects/${project.id}/sessions/${s.key}/interrupt`).catch(() => {});
      stopped = true;
      break;
    }
    if (!idle.update(list) || (!idle.seenWork && Date.now() - t0 < 60000)) continue;
    const tr = parseTranscript(await A.get(`/api/projects/${project.id}/sessions/${key}/transcript`));
    const own = await ownTests(dir, { coverage: false });
    if (shouldNudge({ ownTestsPass: own.ran ? own.code === 0 : null, lastText: tr.lastText, nudges: counters.nudges })) {
      counters.nudges++;
      log(`  nudge ${counters.nudges}/${MAX_NUDGES}`);
      await A.post(`/api/projects/${project.id}/send`, { key, options: config.options, text: NUDGE, mode: 'chat' });
      idle.reset();
      continue;
    }
    finished = true;
    break;
  }
  if (waitStart != null) counters.waitMs += Date.now() - waitStart;
  const wallMs = Date.now() - t0;
  const result = await measure({ A, name, dir, project, key, writer: config.options.model, review: A.review });
  result.projectId = project.id;
  result.config = { name: configName, ...config };
  result.rep = rep;
  result.runId = runId;
  result.time = { wallMin: wallMs / 60000, activeMin: (wallMs - counters.waitMs) / 60000 };
  result.success.finished = finished && !stopped;
  result.interventions.permissions = counters.permissions;
  result.interventions.nudges = counters.nudges;
  result.interventions.waits = counters.waits;
  result.interventions.total = counters.permissions + counters.nudges + result.interventions.failovers + counters.waits;
  return result;
}

// ---------- measurements ----------
async function measure({ A, name, dir, project, key, writer, review }) {
  const spec = benchJson(name);
  const res = { project: name, dir, env: environment(), success: {}, usage: null, picks: null, interventions: { failovers: 0 }, quality: {}, ui: {} };

  // cost and picks: everything Mindbase recorded for this project
  if (project) {
    res.usage = sumUsage(existsSync(join(DATA, 'usage.jsonl')) ? readFileSync(join(DATA, 'usage.jsonl'), 'utf8') : '', project.id);
    if (!res.usage.turns || !res.usage.total) res.usage = null;
    const sessions = await A.get(`/api/projects/${project.id}/sessions`);
    const picks = { skills: [], plugins: [], routes: [], subAgents: sessions.filter((s) => s.parent).length };
    for (const s of sessions) {
      const tr = parseTranscript(await A.get(`/api/projects/${project.id}/sessions/${s.key}/transcript`));
      for (const x of tr.skills) if (!picks.skills.includes(x)) picks.skills.push(x);
      for (const x of tr.plugins) if (!picks.plugins.includes(x)) picks.plugins.push(x);
      picks.routes.push(...tr.routes);
      res.interventions.failovers += tr.failovers;
    }
    res.picks = { ...picks, skillCount: picks.skills.length, pluginCount: picks.plugins.length, routeCount: picks.routes.length };
  }

  // hidden acceptance tests, copied in only now
  const acc = join(dir, ACCEPT_DIR);
  mkdirSync(acc);
  try {
    cpSync(join(BENCH, 'projects', name, 'acceptance'), acc, { recursive: true });
    const at = await run(process.execPath, ['--test', '--test-reporter=tap', `${ACCEPT_DIR}/`], { cwd: dir, timeoutMs: 600000, shell: false });
    const as = parseTestSummary(at.out);
    res.success = { ...as, skipped: Number(at.out.match(/^# skipped (\d+)/m)?.[1] || 0), rate: as.total && !at.timedOut ? as.pass / as.total : 0, success: at.code === 0 && as.total > 0 && as.fail === 0, log: at.out.split('\n').filter((l) => /^not ok/.test(l)).slice(0, 40) };
  } finally { rmSync(acc, { recursive: true, force: true }); }

  const tools = ensureTools();
  const q = res.quality;
  if (!tools) throw new Error('Benchmark tools installation failed');
  const own = await ownTests(dir, { coverage: tools });
  q.ownTests = { ran: own.ran, pass: own.pass, fail: own.fail, count: own.total, coverage: own.coverage };
  const files = listFiles(dir);
  q.files = files.length;
  q.loc = files.reduce((n, f) => n + readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).length, 0);
  const pkg = readJsonFile(join(dir, 'package.json'), {});
  q.deps = Object.keys(pkg.dependencies || {}).length;
  const testFiles = files.filter((f) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(f) || /[\\/]tests?[\\/]/.test(relative(dir, f)));
  q.weakTests = assertionlessTests(testFiles.map((f) => ({ path: relative(dir, f), text: readFileSync(f, 'utf8') }))).length;
  q.lint = await lint(dir, files);
  q.types = await types(dir, files);
  q.duplication = await duplication(dir);
  q.audit = await audit(dir);
  if (review) q.review = await reviewCode(dir, writer === 'gpt-6-luna' ? 'gpt-6-sol' : 'gpt-6-luna');

  // UI look
  if ((spec.pages || []).length) {
    const { checkFolder, SEVERITIES } = await import('../extensions/ui-quality/skills/ui-quality/ui-check.mjs');
    try {
      const r = checkFolder(dir);
      const findings = r.findings.filter((f) => !String(f.file || f.path || '').startsWith(ACCEPT_DIR));
      res.ui.checkBySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length]));
      res.ui.check = res.ui.checkBySeverity.fix;
    } catch (e) {
      res.ui.checkError = e.message;
    }
    if (project) res.ui = { ...res.ui, ...(await screenshotAudit(A.desktop || A, dir, spec)) };
  }
  return res;
}

function environment() {
  const git = (args) => spawnSync('git', args, { cwd: REPO, encoding: 'utf8', windowsHide: true }).stdout?.trim() || null;
  const cli = spawnSync('codex --version', { encoding: 'utf8', shell: true, windowsHide: true }).stdout?.trim() || null;
  const settings = readJsonFile(join(DATA, 'settings.json'), {});
  const keep = Object.fromEntries(Object.entries(settings).filter(([k]) => /model|route|autopick|orchestrator|agents|plugin/i.test(k)));
  return { date: new Date().toISOString(), commit: git(['rev-parse', '--short', 'HEAD']), dirty: !!git(['status', '--porcelain']), node: process.version, cli, settings: keep, suiteVersion: 2 };
}

function listFiles(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (SKIP_DIRS.has(n) || n === 'content' || n === 'PROJECT.md' || /^package-lock\.json$|\.lock$/.test(n)) continue;
    const f = join(dir, n);
    const st = statSync(f);
    if (st.isDirectory()) listFiles(f, out);
    else if (SOURCE_EXT.has(extname(n).toLowerCase()) && st.size < 2e6) out.push(f);
  }
  return out;
}

async function ownTests(dir, { coverage }) {
  const pkg = readJsonFile(join(dir, 'package.json'), {});
  const script = pkg.scripts?.test;
  if (!script || /no test specified/.test(script)) return { ran: false, code: null, pass: 0, fail: 0, total: 0, coverage: 0 };
  if (pkg.dependencies || pkg.devDependencies) if (!existsSync(join(dir, 'node_modules'))) await run('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir });
  const cov = join(dir, '.bench-cov');
  if (coverage) rmSync(join(cov, 'coverage-summary.json'), { force: true });
  const r = coverage
    ? await run(tool('c8'), ['--reporter=json-summary', `--report-dir=${cov}`, `--temp-directory=${join(cov, 'tmp')}`, '--exclude=**/node_modules/**', `--exclude=${ACCEPT_DIR}/**`, 'npm', 'test'], { cwd: dir, timeoutMs: 600000 })
    : await run('npm', ['test'], { cwd: dir, timeoutMs: 600000, env: { ...process.env, CI: '1' } });
  const s = parseTestSummary(r.out);
  // runners other than node --test: fall back to the exit code
  const sum = s.total ? s : { pass: r.code === 0 ? 1 : 0, fail: r.code === 0 ? 0 : 1, total: 1 };
  const pct = coverage ? readJsonFile(join(cov, 'coverage-summary.json'))?.total?.lines?.pct : null;
  return { ran: true, code: r.code, ...sum, coverage: typeof pct === 'number' ? pct : null };
}

async function lint(dir, files) {
  // ESLint stops with an error when nothing matches (an HTML/CSS-only page)
  if (!files.some((f) => /\.[cm]?[jt]sx?$/.test(f))) return { errors: 0, warnings: 0, files: 0 };
  const r = await run(tool('eslint'), ['--config', join(TOOLS, 'eslint.config.mjs'), '--format', 'json', '--no-warn-ignored', '.'], { cwd: dir, timeoutMs: 300000 });
  try {
    const j = JSON.parse(r.out.slice(r.out.indexOf('[')));
    return { errors: j.reduce((n, f) => n + f.errorCount, 0), warnings: j.reduce((n, f) => n + f.warningCount, 0), files: j.length };
  } catch {
    return { errors: null, warnings: null, error: r.out.slice(0, 400) };
  }
}

async function types(dir, files) {
  const own = existsSync(join(dir, 'tsconfig.json'));
  let args;
  if (own) args = ['-p', 'tsconfig.json', '--noEmit'];
  else {
    if (!files.some((f) => /\.[cm]?jsx?$/.test(f))) return { errors: 0, mode: 'none' };
    const cfg = {
      compilerOptions: { allowJs: true, checkJs: true, noEmit: true, strict: false, noImplicitAny: false, target: 'es2022', module: 'nodenext', moduleResolution: 'nodenext', skipLibCheck: true, lib: ['es2023', 'dom', 'dom.iterable'], jsx: 'react-jsx', typeRoots: [join(TOOLS, 'node_modules', '@types')], types: ['node'] },
      include: ['**/*.js', '**/*.mjs', '**/*.cjs', '**/*.jsx'],
      exclude: [...SKIP_DIRS].map((d) => `${d}/**`),
    };
    writeFileSync(join(dir, '.bench-tsconfig.json'), JSON.stringify(cfg, null, 2), { flag: 'wx' });
    args = ['-p', '.bench-tsconfig.json'];
  }
  const r = await run(tool('tsc'), args, { cwd: dir, timeoutMs: 300000 });
  if (!own) rmSync(join(dir, '.bench-tsconfig.json'), { force: true });
  const errors = (r.out.match(/error TS\d+/g) || []).length;
  if (r.code !== 0 && !errors) return { errors: null, error: r.out.slice(0, 400) };
  return { errors, mode: own ? 'tsconfig' : 'checkJs' };
}

async function duplication(dir) {
  const out = join(dir, '.bench-jscpd-' + randomUUID());
  const ignore = [...SKIP_DIRS, 'content'].map((d) => `**/${d}/**`).join(',');
  await run(tool('jscpd'), ['--min-lines', '10', '--reporters', 'json', '--output', out, '--silent', '--ignore', ignore, '.'], { cwd: dir, timeoutMs: 300000 });
  const pct = readJsonFile(join(out, 'jscpd-report.json'))?.statistics?.total?.percentage;
  rmSync(out, { recursive: true, force: true });
  return typeof pct === 'number' ? pct : null;
}

async function audit(dir) {
  const pkg = readJsonFile(join(dir, 'package.json'), {});
  const hasDeps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length > 0;
  if (!hasDeps) return 0;
  if (!existsSync(join(dir, 'package-lock.json'))) return null;
  const r = await run('npm', ['audit', '--json'], { cwd: dir, timeoutMs: 120000 });
  try {
    const v = JSON.parse(r.out.slice(r.out.indexOf('{'))).metadata.vulnerabilities;
    return (v.high || 0) + (v.critical || 0);
  } catch {
    return null;
  }
}

async function reviewCode(dir, model) {
  const { askOnce } = await import('../server/engines.mjs');
  const { accountEnv } = await import('../server/accounts.mjs');
  const { getProvider } = await import('../server/providers.mjs');
  const { parseJsonAnswer } = await import('../server/util.mjs');
  const checklist = readFileSync(join(REPO, 'extensions', 'review', 'skills', 'code-review-checklist', 'SKILL.md'), 'utf8').replace(/^---[\s\S]*?---/, '');
  const prompt = `Review the code in the current folder (ignore node_modules, memory/, .mindbase/, content/, ${ACCEPT_DIR}/). Use this checklist:\n${checklist}\nAlso check security and duplication. Read the files, then answer with ONLY a JSON object: {"findings":[{"severity":"important"|"nit","category":"correctness|security|duplication|over-engineering|tests|other","file":"path","line":1,"summary":"one sentence"}]}. "important" = a real bug, security hole or broken requirement; everything else is "nit". No prose.`;
  try {
    const env = accountEnv('codex', getProvider('codex').configDir);
    const reply = await askOnce('codex', { model, cwd: dir, env, prompt, maxChars: 64000, timeoutMs: 900000 });
    if (!reply.ok) throw new Error(reply.text);
    const findings = parseJsonAnswer(reply.text)?.findings;
    if (!Array.isArray(findings)) throw new Error('Review did not return valid findings');
    return {
      important: findings.filter((f) => f.severity === 'important').length,
      nits: findings.filter((f) => f.severity !== 'important').length,
      findings: findings.slice(0, 60),
      model,
      cost: null,
    };
  } catch (e) {
    return { important: null, nits: null, error: e.message.slice(0, 300) };
  }
}


async function screenshotAudit(A, dir, spec) {
  let server = null;
  try {
    let base = null;
    if (spec.start) {
      const port = await freePort();
      if (!existsSync(join(dir, 'node_modules')) && existsSync(join(dir, 'package.json'))) await run('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir });
      server = spawn(spec.start.cmd, { cwd: dir, shell: true, windowsHide: true, env: { ...process.env, [spec.start.portEnv || 'PORT']: String(port) }, stdio: 'ignore' });
      base = `http://127.0.0.1:${port}`;
      let ready = false;
      const until = Date.now() + 30000;
      while (Date.now() < until) {
        try {
          if ((await fetch(base + (spec.start.readyPath || '/'), { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; }
        } catch {}
        await sleep(500);
      }
      if (!ready) throw new Error('Screenshot server did not start');
    }
    let issues = 0;
    const pages = [];
    for (const page of spec.pages) {
      const target = base ? base + (page.startsWith('/') ? page : `/${page}`) : page;
      const r = await A.post('/api/ui/shot', { dir, target, widths: [390, 1280] });
      const count = (x) => (Array.isArray(x) ? x.length : x ? 1 : 0);
      const perWidth = (r.audits || []).map((a) => ({ width: a.width, overflowX: a.overflowX, wide: count(a.wide), lowContrast: count(a.lowContrast), smallTargets: count(a.smallTargets), imgNoAlt: a.imgNoAlt || 0, sameReveal: count(a.sameReveal), fonts: count(a.fonts) }));
      if (perWidth.length !== 2) throw new Error('Incomplete screenshot audit');
      const n = perWidth.reduce((s, a) => s + Number(!!a.overflowX) + a.lowContrast + a.smallTargets + a.imgNoAlt + a.sameReveal, 0) + count(r.errors);
      issues += n;
      pages.push({ page, issues: n, perWidth, errors: (r.errors || []).slice(0, 20) });
    }
    return { audit: issues, pages };
  } catch (e) {
    return { audit: null, auditError: e.status === 501 ? 'screenshots need the desktop app' : e.message.slice(0, 300) };
  } finally {
    killTree(server);
  }
}

// ---------- main ----------
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 10).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return;
  }
  const all = projectsList();
  const names = args.project === 'all' ? all : args.project.split(',');
  for (const n of names) if (!all.includes(n)) throw new Error(`No benchmark project "${n}". Have: ${all.join(', ')}`);

  if (args.measure) {
    if (names.length !== 1) throw new Error('--measure needs one --project');
    const A = null;
    const res = await measure({ A, name: names[0], dir: args.measure, project: null, review: args.review });
    console.log(JSON.stringify(res, null, 2));
    if (!res.success.success) process.exitCode = 1;
    return;
  }

  const configs = readJsonFile(join(BENCH, 'configs.json'), {});
  const cnames = args.config === 'all' ? Object.keys(configs) : args.config.split(',');
  for (const c of cnames) if (!Object.hasOwn(configs, c)) throw new Error(`No configuration "${c}" in bench/configs.json`);
  const total = names.length * cnames.length * args.reps;
  console.log(`${total} runs: ${names.join(', ')} × ${cnames.join(', ')} × ${args.reps}. Each can take up to ${Math.max(...names.map((n) => benchJson(n).budgetMinutes || 45))} min and uses your ChatGPT subscription via Codex.`);
  if (!args.yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ok = /^y/i.test(await rl.question('Start? [y/N] '));
    rl.close();
    if (!ok) return;
  }
  const base = await findServer(args);
  const A = api(base);
  const state = await A.get('/api/state');
  if (state.settings?.['failover.enabled'] !== false && state.settings?.['failover.queue']?.length)
    throw new Error('Disable account failover for a ChatGPT-only benchmark.');
  const available = await A.get('/api/providers/codex/models');
  for (const c of cnames) {
    const o = configs[c].options;
    if (o.provider !== 'codex' || o.route !== 'manual' || !available.some(m => m.id === o.model))
      throw new Error('Expected a connected ChatGPT model for ' + c);
  }
  if (process.env.MINDBASE_BENCH_DESKTOP) A.desktop = api(process.env.MINDBASE_BENCH_DESKTOP);
  A.review = args.review;
  const date = new Date().toISOString().slice(0, 10) + '-' + randomUUID();
  const folders = [];
  let failed = false;
  for (const c of cnames) {
    const outDir = join(args.out, `${date}-${c}`);
    mkdirSync(outDir, { recursive: true });
    folders.push(JSON.stringify(relative(REPO, outDir).replaceAll('\\', '/')));
    for (const n of names) {
      for (let rep = 1; rep <= args.reps; rep++) {
        const runId = `${date.replace(/-/g, '')}-${c}-${n}-${rep}-${randomUUID()}`;
        let result;
        try {
          result = await buildRun({ A, name: n, configName: c, config: configs[c], rep, runId });
        } catch (e) {
          result = { project: n, config: { name: c }, rep, runId, error: e.message };
          log('  run failed:', e.message);
        }
        const file = join(outDir, `${runId}.json`);
        writeFileSync(file, JSON.stringify(result, null, 2), { flag: 'wx' });
        if (result.error || !result.usage || !result.success?.success) failed = true;
        log(`  saved ${relative(REPO, file)}: acceptance ${result.success?.pass ?? 0}/${result.success?.total ?? 0}, tokens ${result.usage?.total ?? '?'}`);
        if (result.error || !result.usage) throw new Error(result.error || 'Missing ChatGPT usage. Stopping batch.');
        // forget the project in Mindbase (its folder stays in %TEMP%/mindbase-bench for inspection)
        if (!args.keep && result.projectId) await A.del(`/api/projects/${result.projectId}`).catch(() => {});
      }
    }
  }
  console.log(`Done. Report: node scripts/bench-report.mjs ${folders.join(' ')} --write research/baseline.md`);
  if (args.config === 'all' && args.project === 'all' && args.reps === 3) {
    const { loadRuns, report } = await import('./bench-report.mjs');
    const runs = loadRuns(cnames.map(c => join(args.out, date + '-' + c)));
    const { markdown, chosen } = report(runs);
    const complete = runs.length === total && names.every(n => chosen[n]);
    const file = join(REPO, 'research', 'baseline.md');
    writeFileSync(complete && !existsSync(file) ? file : join(args.out, date + '.md'), markdown, { flag: 'wx' });
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
