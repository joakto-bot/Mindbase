---
id: benchmark-suite-design-goal-1
title: Benchmark suite design (goal 1)
type: decision
space: foundation
tags: [benchmark, goal-1, quality]
status: active
importance: 4
source: claude
session: 5a2157f1-6b4b-4a96-91da-9e196e4b05fb
created: "2026-12-13T06:27:29.562Z"
updated: "2026-12-13T06:27:29.562Z"
valid_from: 2026-12-13
---
Decided and built 2026-12-13. Spec: docs/superpowers/specs/2026-12-13-benchmark-suite-design.md.

- 3 projects in bench/projects: landing (bike workshop page, 12 hidden tests), crud (tool lending library API + UI, 23), cli (dupfind, 16). Each has task.md, content/, hidden acceptance/ (copied in only after the build as _bench_acceptance/, then removed), reference/ (proves tests are fair: `node --test scripts/bench.test.mjs` checks reference passes and empty folder fails).
- scripts/bench.mjs drives the RUNNING Mindbase app over its HTTP API (port from ~/.mindbase/server.json). Not an in-process server by default: a second server on the same ~/.mindbase could clash with the app, and screenshots need the desktop app. --headless exists for a server-only run.
- Interventions = permission answers + fixed nudges (max 3; on failing own tests or a trailing question) + failovers + usage-limit waits.
- Tokens = in + out + cacheRead + cacheWrite summed from usage.jsonl by projectId (sub-agents and Auto-pick included).
- Quality tools pinned in bench/tools (ESLint 10, TS 6.0.3 because typescript-eslint needs <6.1, c8, jscpd). TS 6 is strict by default, so checkJs runs with strict off.
- A config is "better" only if guarded metrics (success, lint, types, review important, audit, UI) do not get worse AND tokens drop. Baseline per project = best success, then fewest tokens. Target: −30% tokens.
- Rejected: running in CI (it spends the user's subscription); zipping run folders (slow with node_modules; folders stay in %TEMP%/mindbase-bench).

Next: the user must OK the 27 baseline runs before research/baseline.md can be written.

## Relations
- part_of [[Foundation]]
