#!/usr/bin/env node
// Benchmark report: reads result folders written by scripts/bench.mjs and prints one table per project
// (rows = metrics, columns = configurations, cells = median (min–max) over repetitions).
//
//   node scripts/bench-report.mjs bench/results/<folder>... [--baseline <config>] [--write research/baseline.md]
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, pickBaseline, projectTable, summarize } from './bench-lib.mjs';

export function loadRuns(dirs) {
  const runs = [];
  for (const d of dirs) {
    if (!existsSync(d)) continue;
    const files = statSync(d).isDirectory() ? readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => join(d, f)) : [d];
    for (const f of files) {
      try {
        runs.push(JSON.parse(readFileSync(f, 'utf8')));
      } catch {
        // not a result file
      }
    }
  }
  return runs;
}

// { project: { config: summary } }
export function group(runs) {
  const raw = {};
  for (const r of runs) {
    const p = r.project;
    const c = r.config?.name;
    if (!p || !c) continue;
    ((raw[p] ||= {})[c] ||= []).push(r);
  }
  const out = {};
  for (const [p, byC] of Object.entries(raw)) out[p] = Object.fromEntries(Object.entries(byC).map(([c, rs]) => [c, summarize(rs)]));
  return out;
}

export function report(runs, { baseline = null } = {}) {
  const grouped = group(runs);
  const env = runs.find((r) => r.env)?.env || {};
  const lines = [
    '# Benchmark baseline',
    '',
    `Written by scripts/bench-report.mjs on ${new Date().toISOString().slice(0, 10)} from ${runs.length} runs (${runs.filter((r) => r.error).length} failed to run). Spec: docs/superpowers/specs/2026-12-13-benchmark-suite-design.md.`,
    '',
    `- Mindbase commit: ${env.commit || '?'}${env.dirty ? ' (uncommitted changes)' : ''}`,
    `- ${env.suiteVersion === 2 ? 'ChatGPT via Codex' : 'Claude CLI'}: ${env.cli || '?'}; Node ${env.node || '?'}; suite version ${env.suiteVersion ?? '?'}`,
    `- Model settings: ${Object.keys(env.settings || {}).length ? '`' + JSON.stringify(env.settings) + '`' : 'defaults'}`,
    '',
    'Cells: median (min–max) over repetitions. ▲ better / ▼ worse than the baseline column. "tokens (all)" counts input, output, cache reads and cache writes.',
    '',
  ];
  for (const [name, model] of new Map(runs.filter(r => r.config?.options?.provider === 'codex').map(r => [r.config.name, r.config.options.model]))) lines.push('- ' + name + ' uses ' + model);
  const chosen = {};
  for (const [p, byC] of Object.entries(grouped)) {
    const base = baseline ? pickBaseline(byC[baseline] ? { [baseline]: byC[baseline] } : {}) : pickBaseline(byC);
    if (!base) lines.push(`No eligible baseline for ${p}. Check missing measurements or selected configuration.`, '');
    if (base) chosen[p] = base;
    lines.push(`## ${p}`, '', projectTable(byC, base), '');
    for (const c of Object.keys(byC)) {
      if (!base || c === base) continue;
      const r = compare(byC[base], byC[c]);
      const cut = r.tokenCut == null ? '?' : `${Math.round(r.tokenCut * 100)}%`;
      lines.push(`- ${c} vs ${base}: tokens ${r.tokenCut != null && r.tokenCut >= 0 ? '−' : '+'}${cut.replace('-', '')}, quality guards ${r.guardsOk ? 'held' : 'broken'} → ${r.better ? 'better' : 'not better'}.`);
    }
    lines.push('');
  }
  lines.push('## Baseline per project', '', '| Project | Configuration | Tokens (median) | Acceptance pass rate | Goal: −30% tokens |', '| --- | --- | --- | --- | --- |');
  for (const [p, c] of Object.entries(chosen)) {
    const s = grouped[p][c];
    const t = s['usage.total']?.median;
    lines.push(`| ${p} | ${c} | ${t == null ? '–' : Math.round(t).toLocaleString('en-US')} | ${s['success.rate']?.median ?? '–'} | ${t == null ? '–' : Math.round(t * 0.7).toLocaleString('en-US')} |`);
  }
  return { markdown: lines.join('\n') + '\n', chosen, grouped };
}

function main() {
  const argv = process.argv.slice(2);
  let write = null;
  let baseline = null;
  const dirs = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--write') write = resolve(argv[++i]);
    else if (argv[i] === '--baseline') baseline = argv[++i];
    else dirs.push(resolve(argv[i]));
  }
  if (!dirs.length) {
    console.error('Usage: node scripts/bench-report.mjs bench/results/<folder>... [--baseline <config>] [--write research/baseline.md]');
    process.exit(2);
  }
  const runs = loadRuns(dirs);
  if (!runs.length) {
    console.error('No result files found.');
    process.exit(1);
  }
  const { markdown } = report(runs, { baseline });
  if (write) {
    writeFileSync(write, markdown, { flag: 'wx' });
    console.log(`Wrote ${write}`);
  } else console.log(markdown);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
