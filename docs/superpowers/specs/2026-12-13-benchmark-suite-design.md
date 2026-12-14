# Benchmark suite and quality metrics (goal 1)

Date: 2026-12-13. Status: built (runner, report, 3 projects, unit tests); baseline runs not done yet.

## Why

Every later goal (Autopilot, quality gates, smart context) must be judged against numbers. The main goal's done criterion says: in Autopilot, Mindbase builds all 3 benchmark projects, each passes its tests, lint, type checks, the code-review and "non-AI look" checklists, and uses at least 30% fewer tokens than the goal-1 baseline. This spec defines those 3 projects, how a run is driven, what is measured, and where the numbers go.

## Scope

In: 3 reference projects with fixed tasks and hidden acceptance tests; a runner that drives Mindbase's own server API; metrics for cost, time, success, picks, interventions, code quality and UI look; a report that writes `research/baseline.md`.

Out: running the suite in CI (it spends the user's AI subscription); comparing other products; scoring by humans.

## The 3 reference projects

Each lives in `bench/projects/<name>/`:

| File | Purpose |
| --- | --- |
| `task.md` | The exact first message sent to the AI. Fixed text, never changed between runs (a change makes a new suite version). |
| `content/` | Real inputs the task refers to (copy, data, fixtures). Copied into the project folder before the run. |
| `acceptance/*.test.mjs` | Hidden acceptance tests (`node:test`). Copied in only **after** the run, so the AI cannot read or special-case them. |
| `bench.json` | Name, suite version, time budget, how to start the result (`start` command, port), which UI pages to check. |

The task text states the contract the hidden tests check (file names, commands, routes, port, exit codes), so a correct build can pass without seeing the tests.

### 1. landing — a landing page

- Task: a one-page site for a fictional small business (a bicycle repair workshop) from `content/brief.md` (real copy, prices, opening hours, address, phone, email, two customer quotes; no photos). Static HTML/CSS/JS, no build step, `index.html` at the root, works offline.
- Acceptance (12 tests): page shell (doctype, lang, title, viewport); one `<h1>`; every service and price, the hours, the address, a `tel:` and a `mailto:` link; no placeholder text; every image has `alt`; the contact form has labelled fields and a submit button; all local links resolve; no external scripts, styles, fonts or images; only the two quoted customers.
- UI look: yes (console errors and overflow at 390 px and 1280 px come from the screenshot audit, see Metrics).

### 2. crud — a small web app with a database

- Task: a "tool lending library" app (members borrow tools, return them, see what is out). Node server, data stored on disk (SQLite or a JSON file, the AI's choice), a browser UI. Contract: `npm start` serves on `PORT` (default 4400); REST API `GET/POST /api/tools`, `GET/PUT/DELETE /api/tools/:id`, `POST /api/tools/:id/lend {member}`, `POST /api/tools/:id/return`; JSON errors with status 400 for bad input and 404 for unknown ids; data survives a restart.
- Acceptance (about 20 tests): start the server on a free port; full CRUD round trip; validation (missing name, lending a lent tool, returning a free tool); 404s; restart and data is still there; the UI page loads with no console errors and shows the seeded tools from `content/seed.json`.
- UI look: yes.

### 3. cli — a command-line tool

- Task: `dupfind`, a Node CLI that finds duplicate files in a folder by content hash. Contract: `node bin/dupfind.mjs <dir> [--min-size N] [--json] [--ignore <glob>]`; groups of duplicates sorted by wasted bytes; exit code 0 = no duplicates, 1 = duplicates found, 2 = bad arguments or missing folder; `--json` prints `{groups:[{hash,size,files:[...]}], wasted}`; `--help` prints usage.
- Acceptance (about 15 tests) on fixture trees in `acceptance/fixtures/` (empty folder, no duplicates, nested duplicates, same size but different content, symlink, unreadable file, 0-byte files, `--min-size`, `--ignore`, bad flags).
- UI look: no.

Why these three: they cover a design-heavy static page, a full-stack app with state and errors, and a pure logic tool with edge cases, which is where AI code fails in different ways (looks, contracts, edge cases).

## Configurations

`bench/configs.json` lists named configurations. A configuration is the request body the runner sends to `POST /api/projects/:id/send` plus project settings:

```json
{
  "baseline-chat": { "mode": "chat", "options": { "route": "auto", "permissionMode": "bypassPermissions" } },
  "baseline-loop": { "mode": "loop", "options": { "route": "auto", "permissionMode": "bypassPermissions" }, "modeOptions": { "goal": "Everything in the task works and its own tests pass." } },
  "baseline-multi": { "mode": "chat", "options": { "route": "multi", "permissionMode": "bypassPermissions" } }
}
```

The goal-1 baseline is the best of the three baseline configurations per project (by success, then tokens). Later goals add configurations (for example `autopilot`) and are compared against it. Each configuration also records the model picks the user has set (Settings → Models), copied into the result file.

## The runner: `scripts/bench.mjs`

```
node scripts/bench.mjs [--project landing|crud|cli|all] [--config <name>|all] [--reps 3] [--out bench/results] [--keep]
```

Steps for one run (project × configuration × repetition):

1. **Connect** to the running Mindbase app (its port is in `~/.mindbase/server.json`) or to `--url`. `--headless` starts a server in the same process instead (no screenshot audit, since captures need the desktop app). It uses the user's normal `~/.mindbase` and signed-in AI accounts.
2. **Create** an empty folder `%TEMP%/mindbase-bench/<runId>/<project>`, copy `content/` into it, and `POST /api/projects` with `{ name: "bench-<project>-<runId>", dir }`. Mindbase creates its usual `PROJECT.md` and `memory/`.
3. **Send** `task.md` with the configuration (`POST /api/projects/:id/send`). Record `t0`.
4. **Watch** `GET /api/projects/:id/sessions` every 5 s until the session is `idle` (or `ended`) and stays idle for 15 s (Multi sub-agents count: all sessions of the project must be idle).
   - `permission`: answer allow (`POST …/permission`) and count one intervention.
   - `waiting` (usage limit): pause the clock, record it, and abort the run if the wait is over 30 min.
5. **Nudge** when the AI stops but the project's own `npm test` (or the task's start command) fails, or its last message is a question: send the fixed text "Continue until everything in the task works and its tests pass. Do not ask me questions; make reasonable choices and note them." Each nudge is one intervention. At most 3 nudges.
6. **Stop** at the time budget from `bench.json` (default 45 min of active time) with `POST …/interrupt`. The run then counts as not finished.
7. **Measure** (next section). The acceptance tests are copied in only now, as `_bench_acceptance/`, and removed after they ran so they do not count as the project's own tests.
8. **Save** `bench/results/<date>-<config>/<project>-<rep>.json` and, unless `--keep`, forget the project in Mindbase (`DELETE /api/projects/:id`). The folder stays in `%TEMP%/mindbase-bench/<runId>/` for inspection.

Everything the runner sends is fixed text, so runs differ only by the AI's behaviour. Three repetitions per cell; reports use the median.

## Metrics

All per run, in the result JSON.

| Group | Metric | How |
| --- | --- | --- |
| Cost | input, output, cache read, cache write tokens; cost in USD; turns; per-model split | Sum lines of `~/.mindbase/usage.jsonl` whose `projectId` is the run's project (all sessions, so sub-agents and Auto-pick count too). |
| Time | wall time; active time (wall time minus usage-limit waits) | Runner clock. |
| Success | acceptance pass rate (passed / total); `success` = all pass; `finished` = stopped by itself within budget | `node --test acceptance/` in the result folder, JSON reporter. |
| Picks | skills and plugins chosen by Auto-pick; models chosen by Auto/Multi per message; number of sub-agents | Transcript items (`kind: 'note'` with `pick`; model fields on assistant items); sessions list (`group`, `lane`). |
| Interventions | permission answers; nudges; account failover switches; usage-limit waits | Runner counters; transcript failover notes. |
| Lint | ESLint errors and warnings | Pinned ESLint with a fixed config `bench/tools/eslint.config.mjs` (recommended rules + `no-unused-vars`, `no-undef`, `eqeqeq`, `complexity` > 15 as warning). The project's own config is ignored so runs are comparable. |
| Types | type errors | `tsc --noEmit` with the project's `tsconfig.json` if it has one, else a generated `--allowJs --checkJs` config with `strict` off (TypeScript 6 is strict by default and would count every untyped parameter in plain JS). |
| Own tests | count; passing; line and branch coverage | `node --test --experimental-test-coverage` (or the project's `npm test` if it uses another runner, wrapped with `c8`). 0 tests = coverage 0. |
| Weak tests | test files without any assertion; tests that never fail when the code under test is replaced by a stub (sampled, cli only for now) | Static scan for `assert`/`expect` calls; a small mutation sample with Stryker is a later goal-4 item, recorded as `null` until then. |
| Review | findings by severity (important / nit) and category | A fixed review prompt (the `code-review-checklist` skill) run once per result by one fixed model (Sonnet, recorded) through the Claude CLI in `--print --output-format json` mode, asked to return a JSON list. Its tokens are recorded separately and not added to the run's cost. |
| Duplication | duplicated lines % | Pinned `jscpd` (min 10 lines, JS/TS/CSS/HTML). |
| Size | source files; lines of code; runtime dependencies; `npm audit` high + critical | Line count excluding `node_modules`, lock files, `memory/`, `.mindbase/`. |
| UI look (landing, crud) | ui_check findings by severity; screenshot audit issues at 390 and 1280 px (overflow, contrast, font, tap targets, console errors) | `extensions/ui-quality/skills/ui-quality/ui-check.mjs --json`; `POST /api/ui/shot` (Mindbase's own Chromium capture) of the pages in `bench.json` at 390 and 1280 px; crud is started on a free port first. |

Tools for lint, types, duplication and coverage are pinned in `bench/tools/package.json` and installed once into `bench/tools/node_modules` (git-ignored), so the app's own dependencies do not grow.

## Reports

`node scripts/bench-report.mjs bench/results/<folder>… [--write research/baseline.md]` prints one table per project: rows = metrics, columns = configurations, cells = median (min–max) over repetitions. `research/baseline.md` keeps:

- the date, Mindbase git commit, Claude CLI version, models per role, suite version;
- the per-project tables;
- the chosen baseline configuration per project and its numbers, which become the "30% fewer tokens" reference.

A later run is "better" only if success is not lower, lint/type/review/UI findings are not higher, and tokens are lower. The report marks each cell green or red against the baseline on that rule.

## Reproducibility and cost

- Recorded with every result: Mindbase commit and dirty flag, CLI version, Node version, settings that change behaviour (models per role, Auto-pick on/off, plugin set), and the suite version from `bench.json`.
- The full suite is 3 projects × 3 configurations × 3 repetitions = 27 runs. The runner prints an estimate from previous results before starting and asks for confirmation unless `--yes`.
- Variance: AI runs are noisy. Report median and range; treat a change smaller than the range as no change.

## Tests (`scripts/bench.test.mjs`)

Unit tests without any AI call:

- usage lines are summed per project id, ignoring other projects and bad lines;
- transcript parsing finds Auto-pick picks, models and failover notes;
- the idle detector waits for every session of the project and for the 15 s quiet period;
- the nudge rule fires on a failing own test and on a trailing question, at most 3 times;
- medians and ranges in the report, and the better/worse rule against a baseline;
- each project's acceptance tests pass on a small reference solution in `bench/projects/<name>/reference/` (kept out of what the AI sees) and fail on an empty folder. This proves the hidden tests are fair before any AI run.

## Build order

1. `bench/projects/*` with tasks, content, acceptance tests and reference solutions; the acceptance check in `bench.test.mjs`.
2. `scripts/bench.mjs` runner (start, send, watch, nudge, stop, measure, save) with the unit-tested helpers in `scripts/bench-lib.mjs`.
3. `bench/tools` and the quality metrics.
4. `scripts/bench-report.mjs`.
5. With the user's go-ahead (it spends their subscription), run the 27 baseline runs and write `research/baseline.md`.

## Single-folder measuring

`node scripts/bench.mjs --measure <folder> --project <name> [--no-review]` runs only the measurements on an existing folder (no AI build, no usage or screenshot numbers). Useful to check a hand-made solution or to re-measure an old result.
