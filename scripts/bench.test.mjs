import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IdleTracker, MAX_NUDGES, assertionlessTests, compare, endsWithQuestion, median, parseTestSummary, parseTranscript, pickBaseline, range, shouldNudge, sumUsage, summarize } from './bench-lib.mjs';
import { group, report } from './bench-report.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('sumUsage adds up one project across sessions and models, skipping other projects and bad lines', () => {
  const lines = [
    { projectId: 'p1', session: 'a', models: { opus: { in: 10, out: 5, cacheRead: 100, cacheWrite: 20, cost: 0.5 } } },
    { projectId: 'p2', session: 'x', models: { opus: { in: 999, out: 999 } } },
    'not json',
    '',
    { projectId: 'p1', session: 'b', models: { haiku: { in: 1, out: 2, cacheRead: 0, cacheWrite: 0, cost: 0.01 }, opus: { in: 4, out: 1 } } },
    { projectId: 'p1', models: null },
  ]
    .map((l) => (typeof l === 'string' ? l : JSON.stringify(l)))
    .join('\n');
  const u = sumUsage(lines, 'p1');
  assert.equal(u.in, 15);
  assert.equal(u.out, 8);
  assert.equal(u.cacheRead, 100);
  assert.equal(u.cacheWrite, 20);
  assert.equal(u.total, 143);
  assert.equal(u.cost, 0.51);
  assert.equal(u.turns, 2);
  assert.equal(u.models.opus.in, 14);
  assert.equal(u.models.haiku.turns, 1);
  assert.equal(sumUsage('', 'p1').total, 0);
});

test('parseTranscript finds Auto-pick picks, routes, failovers and the last top-level answer', () => {
  const t = parseTranscript([
    { kind: 'user', text: 'build it' },
    { kind: 'note', pick: { skills: ['ui-quality', 'tdd'], plugins: ['review'] } },
    { kind: 'note', route: { provider: 'subscription', model: 'sonnet', why: 'simple' } },
    { kind: 'assistant', parent: null, blocks: [{ type: 'thinking', text: 'hmm' }, { type: 'text', text: 'Working on it.' }] },
    { kind: 'assistant', parent: 'tool-1', blocks: [{ type: 'text', text: 'sub-agent text' }] },
    { kind: 'note', failover: { from: 'a', to: 'b' } },
    { kind: 'note', pick: { skills: ['tdd'], plugins: [] } },
    { kind: 'assistant', parent: null, blocks: [{ type: 'text', text: 'Done. Want a dark mode?' }] },
    null,
  ]);
  assert.deepEqual(t.skills, ['ui-quality', 'tdd']);
  assert.deepEqual(t.plugins, ['review']);
  assert.deepEqual(t.routes, ['subscription/sonnet']);
  assert.equal(t.failovers, 1);
  assert.equal(t.assistantTurns, 2);
  assert.equal(t.lastText, 'Done. Want a dark mode?');
});

test('a trailing question or failing own tests trigger a nudge, at most MAX_NUDGES times', () => {
  assert.equal(endsWithQuestion('All done.\n\nShould I also add a README?'), true);
  assert.equal(endsWithQuestion('Should I? No.\nAll done.'), false);
  assert.equal(endsWithQuestion('**Which database do you prefer?**  \n'), true);
  assert.equal(endsWithQuestion(''), false);
  assert.equal(shouldNudge({ ownTestsPass: false, lastText: 'Done.', nudges: 0 }), true);
  assert.equal(shouldNudge({ ownTestsPass: true, lastText: 'Done.', nudges: 0 }), false);
  assert.equal(shouldNudge({ ownTestsPass: null, lastText: 'Done.', nudges: 0 }), false);
  assert.equal(shouldNudge({ ownTestsPass: true, lastText: 'Shall I continue?', nudges: 1 }), true);
  assert.equal(shouldNudge({ ownTestsPass: false, lastText: 'x?', nudges: MAX_NUDGES }), false);
});

test('the idle tracker waits for every session and for the quiet period', () => {
  const t = new IdleTracker(15000);
  assert.equal(t.update([], 0), false, 'no sessions yet is not done');
  assert.equal(t.update([{ status: 'running' }], 1000), false);
  assert.equal(t.seenWork, true);
  assert.equal(t.update([{ status: 'idle' }, { status: 'running' }], 2000), false, 'a sub-agent still works');
  assert.equal(t.update([{ status: 'idle' }, { status: 'ended' }], 3000), false, 'quiet period starts');
  assert.equal(t.update([{ status: 'idle' }, { status: 'ended' }], 17000), false);
  assert.equal(t.update([{ status: 'idle' }, { status: 'ended' }], 18000), true);
  assert.equal(t.update([{ status: 'permission' }], 19000), false, 'a permission prompt is not idle');
  t.reset();
  assert.equal(t.seenWork, false);
  assert.equal(t.done(99999), false);
});

test('parseTestSummary reads TAP and spec reporter totals', () => {
  assert.deepEqual(parseTestSummary('ok 1 - a\nnot ok 2 - b\n# tests 2\n# pass 1\n# fail 1\n# cancelled 0\n'), { pass: 1, fail: 1, total: 2 });
  assert.deepEqual(parseTestSummary('✔ a\nℹ tests 3\nℹ pass 3\nℹ fail 0\nℹ cancelled 0\n'), { pass: 3, fail: 0, total: 3 });
  assert.deepEqual(parseTestSummary('# pass 2\n# fail 0\n# cancelled 1\n'), { pass: 2, fail: 1, total: 3 });
  assert.deepEqual(parseTestSummary('garbage'), { pass: 0, fail: 0, total: 0 });
});

test('assertionlessTests flags test files that never assert', () => {
  const weak = assertionlessTests([
    { path: 'a.test.js', text: "import assert from 'node:assert'; test('x', () => assert.equal(1, 1));" },
    { path: 'b.test.js', text: "test('x', () => { run(); });" },
    { path: 'c.spec.ts', text: "it('x', () => expect(f()).toBe(1));" },
  ]);
  assert.deepEqual(weak, ['b.test.js']);
});

test('median and range ignore missing values', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, null, 2, 3]), 2.5);
  assert.equal(median([]), null);
  assert.deepEqual(range([5, undefined, 1, 3]), [1, 5]);
  assert.equal(range([null]), null);
});

const run = (config, project, tokens, rate, lint = 0) => ({ project, config: { name: config }, usage: { total: tokens }, success: { rate, finished: true }, quality: { lint: { errors: lint } } });

test('summaries, comparison and baseline choice follow the better/worse rule', () => {
  const runs = [run('chat', 'cli', 1000, 1), run('chat', 'cli', 1200, 1), run('chat', 'cli', 1100, 1), run('loop', 'cli', 900, 1), run('loop', 'cli', 700, 1), run('loop', 'cli', 800, 1), run('multi', 'cli', 400, 0.5)];
  const g = group(runs);
  assert.equal(g.cli.chat['usage.total'].median, 1100);
  assert.deepEqual(g.cli.chat['usage.total'].range, [1000, 1200]);
  assert.equal(g.cli.chat['success.finished'].median, 1, 'booleans count as 0/1');
  assert.equal(pickBaseline(g.cli), 'loop', 'best success first, then fewest tokens');

  const cheaper = compare(summarize([run('a', 'cli', 1000, 1)]), summarize([run('b', 'cli', 600, 1)]));
  assert.equal(cheaper.better, true);
  assert.equal(Math.round(cheaper.tokenCut * 100), 40);
  const worseQuality = compare(summarize([run('a', 'cli', 1000, 1, 0)]), summarize([run('b', 'cli', 600, 1, 3)]));
  assert.equal(worseQuality.guardsOk, false);
  assert.equal(worseQuality.better, false, 'fewer tokens do not count when lint errors went up');
  assert.equal(worseQuality.cells['quality.lint.errors'], 'worse');
});

test('the report has a table per project and the −30% target per baseline', () => {
  const runs = [run('chat', 'cli', 1000, 1), run('loop', 'cli', 2000, 1), run('chat', 'landing', 500, 0.9)];
  runs[0].env = { commit: 'abc123', cli: '2.1', node: 'v26', suiteVersion: 1, settings: {} };
  const { markdown, chosen } = report(runs);
  assert.deepEqual(chosen, { cli: 'chat', landing: 'chat' });
  assert.match(markdown, /## cli/);
  assert.match(markdown, /## landing/);
  assert.match(markdown, /chat \(baseline\)/);
  assert.match(markdown, /\| cli \| chat \| 1,000 \| 1 \| 700 \|/);
  assert.match(markdown, /loop vs chat: tokens \+100%/);
  assert.match(markdown, /commit: abc123/);
});

// The hidden acceptance tests must be fair: a small reference solution passes them, an empty folder fails them.
const node = (args, cwd) =>
  new Promise((ok) => {
    // a nested node --test must not inherit the parent's test-runner protocol
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const p = spawn(process.execPath, args, { cwd, env, windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => ok({ code, out }));
  });

const projectsDir = join(REPO, 'bench', 'projects');
const projects = existsSync(projectsDir) ? readdirSync(projectsDir).filter((n) => existsSync(join(projectsDir, n, 'reference')) && existsSync(join(projectsDir, n, 'acceptance'))) : [];

describe('benchmark acceptance tests are fair', { concurrency: true }, () => {
  for (const name of projects) {
    const src = join(projectsDir, name);
    const prepare = (withReference) => {
      const dir = mkdtempSync(join(tmpdir(), `bench-${name}-`));
      if (existsSync(join(src, 'content'))) cpSync(join(src, 'content'), join(dir, 'content'), { recursive: true });
      cpSync(join(src, 'acceptance'), join(dir, '_bench_acceptance'), { recursive: true });
      if (withReference) cpSync(join(src, 'reference'), dir, { recursive: true });
      return dir;
    };
    test(`${name}: the reference solution passes`, async () => {
      const dir = prepare(true);
      try {
        const r = await node(['--test', '--test-reporter=tap', '_bench_acceptance/'], dir);
        const s = parseTestSummary(r.out);
        assert.ok(s.total > 0, 'has tests');
        assert.equal(s.fail, 0, r.out.split('\n').filter((l) => /^not ok|^\s+(error|message):/.test(l)).slice(0, 20).join('\n'));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
    if (process.env.MINDBASE_CHECK_METRICS === '1') test(`${name}: reference quality metrics`, async () => {
      const dir = prepare(true);
      try {
        rmSync(join(dir, '_bench_acceptance'), { recursive: true });
        const r = await node(['scripts/bench.mjs', '--measure', dir, '--project', name, '--no-review'], REPO);
        assert.equal(r.code, 0, r.out);
        const { success, quality, ui } = JSON.parse(r.out);
        assert.ok(success.success);
        assert.equal(quality.lint.errors, 0);
        assert.equal(quality.types.errors, 0);
        assert.ok(Number.isFinite(quality.duplication));
        if (name !== 'landing') assert.ok(quality.ownTests.coverage > 0 && !quality.ownTests.fail);
        if (name !== 'cli') assert.equal(ui.check, 0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
    test(`${name}: an empty folder fails`, async () => {
      const dir = prepare(false);
      try {
        const r = await node(['--test', '--test-reporter=tap', '_bench_acceptance/'], dir);
        const s = parseTestSummary(r.out);
        assert.ok(s.total > 0, 'has tests');
        assert.equal(s.pass, 0, `${s.pass} of ${s.total} tests pass without any code`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

test('incomplete measurements cannot win or replace an earlier report', t => {
  const valid = run('a', 'cli', 100, 1);
  const partial = { ...valid, usage: null };
  assert.equal(pickBaseline({ a: summarize([valid, partial]) }), null);
  assert.equal(compare(summarize([valid]), summarize([{ ...run('b', 'cli', 10, 1), quality: {} }])).better, false);
  const dir = mkdtempSync(join(tmpdir(), 'bench report '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'run.json'), JSON.stringify(partial));
  const file = join(dir, 'report.md');
  const args = ['scripts/bench-report.mjs', dir, '--write', file];
  assert.equal(spawnSync(process.execPath, args).status, 0);
  writeFileSync(file, 'original');
  assert.equal(spawnSync(process.execPath, args).status, 1);
  assert.equal(readFileSync(file, 'utf8'), 'original');
});
