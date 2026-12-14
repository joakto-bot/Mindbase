# Feature backlog from research A–E (2026-12-13)

Merged from the "Backlog candidates" tables of the five reports, duplicates joined:

- A: [A-competitor-features.md](A-competitor-features.md)
- B: [B-ai-code-quality.md](B-ai-code-quality.md)
- C: [C-long-autonomous-runs.md](C-long-autonomous-runs.md)
- D: [D-ui-quality-anti-slop.md](D-ui-quality-anti-slop.md) and [D-ui-quality-extra.md](D-ui-quality-extra.md)
- E: [E-memory-and-agent-config.md](E-memory-and-agent-config.md) and [E-context-tokens-routing.md](E-context-tokens-routing.md)

**Score** = impact (1–5) × ease (S = 3, M = 2, L = 1). Sources point to the numbered sources in each report, for example C[2] = source 2 in report C. Goals: 3 Autonomy levels, 4 Code quality, 5 Non-AI look, 6 Smart context, 7 Public release.

## Top 15 (proposal for goals 3–7)

| # | Item | Impact | Effort | Score | Goal | Sources |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Check Anthropic's terms** for a third-party app on the user's Claude subscription (and for account rotation); state the rule in the docs and adjust failover if needed | 5 | S | 15 | 7 | A[80][81] |
| 2 | **Run budgets**: tokens, time, iterations and money, warning at 80%, graceful stop with a checkpoint | 5 | S | 15 | 3 | C[1][5][26], A[44][84] |
| 3 | **New-dependency gate**: the package exists, its age, downloads, typosquat distance; plus `npm audit` | 5 | S | 15 | 4 | B[3][4][5] |
| 4 | **axe-core inside `ui_screenshot`**: report accessibility violations with the screenshot | 5 | S | 15 | 4 | D[12][27] |
| 5 | **State and form rules** in the ui-quality skill, DESIGN.md and ui_check: loading, empty and error state for every data view, inline errors, input kept on failure, no double submit | 5 | S | 15 | 5 | D[28][5] |
| 6 | **Sticky Auto routing**: pick the model at the start of a task (not every message), use a fast model for the routing call, count the cost of a cache restart | 5 | S | 15 | 6 | E[2][9][26] |
| 7 | **No-progress detector**: the same failing test 3 times, no diff, repeated tool calls → stop, ask or switch model; at most 3 fix attempts per gate | 4 | S | 12 | 3 | C[19][20], A[57][62], B[12][17] |
| 8 | **Milestone checkpoints**: named checkpoint and git commit per feature, roll back and retry once | 4 | S | 12 | 3 | C[2][5][8] |
| 9 | **Always-ask list in Autopilot**: destructive, outward-facing, secrets, paid actions, scope change | 4 | S | 12 | 3 | C[7][39][41] |
| 10 | **Reviewer agent**: one reviewer with the checklist, file:line evidence, a filter that drops findings without evidence, a different model than the writer; a second reviewer only for risky diffs | 4 | S | 12 | 4 | B[41][42][44][45], A[48] |
| 11 | **Baseline ratchet + regression gate**: record existing failures, gate on "no new"; re-run tests of finished features before new work | 4 | S | 12 | 4 | B, C[25] |
| 12 | **Cache hit ratio and route log** in Token Usage: misses after a model switch or restart marked, each Auto/Multi pick stored with the task outcome | 4 | S | 12 | 6 | E[2][8][10][28] |
| 13 | **Auto-pick A/B**: cap 3 vs 8 skills, precision and recall on labelled tasks | 4 | S | 12 | 6 | E[15] |
| 14 | **Starter preset** for new projects: TypeScript strict, ESLint, a test runner, so gates have something to run | 4 | S | 12 | 7 | B[31] |
| 15 | **Pair / Supervised / Autopilot selector** per chat with a project default, mapped to permission modes, gates, review and budget | 5 | M | 10 | 3 | A[51][78], C[7][33][34] |

## Full list by goal

### 3. Autonomy levels

| Item | Impact | Effort | Score | Sources |
| --- | --- | --- | --- | --- |
| Run budgets with 80% warning and graceful stop | 5 | S | 15 | C[1][5][26] |
| No-progress / stuck-loop detector, fix-loop cap | 4 | S | 12 | C[19][20], A[57] |
| Milestone checkpoints + commit per feature + rollback-and-retry | 4 | S | 12 | C[2][5][8] |
| Always-ask list in Autopilot | 4 | S | 12 | C[7][39][41] |
| Level selector Pair / Supervised / Autopilot | 5 | M | 10 | A[51], C[7] |
| Plan stage: `plan.md` + `features.json` (pass/fail + evidence); the harness rejects edits to feature descriptions | 5 | M | 10 | C[2][25] |
| Fresh session per feature with a fixed start routine (progress.md, git log, smoke test) | 5 | M | 10 | C[2][4] |
| Final `report.md` with evidence links and a claims check | 5 | M | 10 | C[15][26], D[24] |
| Test-first step: criteria → tests → confirm red → lock → implement | 5 | M | 10 | B[27][28] |
| Diff-size budget per step (warn above 400 lines), split milestones | 3 | S | 9 | B[46][47] |
| Spec stage sized to the task; clarifying questions as options; `spec.md` with "Done when" | 4 | M | 8 | C[3][14][42], A[50][52] |
| Supervised gate cards (spec, plan, milestone): Approve / Edit / Redo / Stop; per-file accept or reject | 4 | M | 8 | C[32][40], A[51] |
| Multi gating: lead decides single vs delegate; read-only exploring sub-agents, one writer; reports under ~2K tokens | 4 | M | 8 | E[3][17][18], C[5][28] |
| UI critic sub-agent with a rubric; keep every round and offer the best | 4 | M | 8 | D[19][20][21] |
| Git worktree per writing sub-agent, then merge | 3 | M | 6 | A[9][91] |
| Resumable run state machine (`run.json`) on top of Loop; resume after an account limit | 5 | L | 5 | C[2][3][5][25] |
| Pick an element in the running app's preview, comment, send to the chat (reuse Designer comments) | 5 | L | 5 | A[4][19][63], D[30] |
| Autocompact threshold experiment on long runs | 2 | S | 6 | E[3][11] |

### 4. Code quality

| Item | Impact | Effort | Score | Sources |
| --- | --- | --- | --- | --- |
| New-dependency gate + `npm audit` | 5 | S | 15 | B[3][4][5] |
| axe-core in `ui_screenshot` | 5 | S | 15 | D[12][27] |
| Reviewer agent with evidence filter, different model | 4 | S | 12 | B[41][44][45] |
| Baseline ratchet + regression gate | 4 | S | 12 | B, C[25] |
| Gate runner: ESLint + incremental `tsc` + tests after each change; top errors fed back; pass/fail decided by the harness, never by the agent's claim | 5 | M | 10 | B[29][30][31], C[2][6][15], A[48] |
| Test lock + anti-cheat diff rules (test edits, `.skip`, fewer asserts, `@ts-ignore`, empty `catch`, hard-coded expected values) | 5 | M | 10 | B[16][17][18] |
| Security gate before commit and publish: secrets scan of the staged diff, `.env` ignored, auth and database access rules | 5 | M | 10 | B[9][10], A[42][59] |
| `ui_screenshot` actions (click, type, Tab, submit, failed request) and a click-through of the main flows | 5 | M | 10 | D[28][19], A[55] |
| Duplication and dead-code checks (jscpd, knip) on changed files | 3 | S | 9 | B[1][2][11] |
| Short secure-coding prefix in the build prompt | 3 | S | 9 | B[34][35] |
| Debug mode: hypotheses, temporary logs, reproduce, fix, remove logs | 3 | S | 9 | A[6] |
| Dark mode, reduced motion and large-text screenshots | 3 | S | 9 | D[5] |
| "Tests really assert": diff coverage + Stryker mutation score on changed functions | 4 | M | 8 | B[22][24][26] |
| Quality strip in the chat, plain-language red flags, quality report | 4 | M | 8 | B[12][15] |
| Optional Semgrep on changed files | 2 | M | 4 | B[7][33] |
| Escalation cascade: cheap model first, strong model when tests fail; architect/editor pairing | 3 | L | 3 | E[29][30][31] |

### 5. Non-AI look

| Item | Impact | Effort | Score | Sources |
| --- | --- | --- | --- | --- |
| State and form rules (loading, empty, error, validation) | 5 | S | 15 | D[28][5] |
| DESIGN.md compatible with the public design.md format, DTCG token export | 3 | S | 9 | D[10][11] |
| Off-token check: colours, fonts, radii, spacing not in DESIGN.md | 4 | M | 8 | D[1][2][10], A[65] |
| Desktop GUI checklist: resizing, shortcuts, context menus, system theme, high contrast | 3 | M | 6 | D[17][18] |

### 6. Smart context

| Item | Impact | Effort | Score | Sources |
| --- | --- | --- | --- | --- |
| Sticky Auto routing, fast routing model | 5 | S | 15 | E[2][9][26] |
| Cache hit ratio + route log in Token Usage | 4 | S | 12 | E[2][8][28] |
| Auto-pick A/B with labelled tasks | 4 | S | 12 | E[15] |
| OpenAI bridge: map `cached_tokens` / DeepSeek cache hits to cache reads; stable `prompt_cache_key` | 3 | S | 9 | E[4][6][8] |
| Hook that trims long test/build output to head + tail | 3 | S | 9 | E[3][13] |
| Conventions file helper: at most 60 lines, written or confirmed by the user | 3 | S | 9 | B[38][39] |
| Cost per stage and per passing feature; estimate before Autopilot | 3 | S | 9 | C[5][26], A[44][70] |
| 1-hour cache option for Anthropic API-key accounts | 3 | S | 9 | E[1][2] |
| Memory recall test set (recall@k, MRR) | 4 | M | 8 | E (memory report) |
| Import the project's design system into DESIGN.md | 4 | M | 8 | D[29][31][32] |
| UI benchmark: same tasks with and without the design skill | 4 | M | 8 | D[22][23] |
| Short answers from Mindbase's own MCP tools | 2 | S | 6 | E[11][14] |
| Observation masking in the bridge for small-window models | 3 | M | 6 | E[12][13] |
| Selective docs lookup only on a failed import or type error | 3 | M | 6 | B[36][37] |
| On-demand repo map / embedding code search for repos over ~1,000 files | 2 | L | 2 | E[21][23] |

### 7. Public release

| Item | Impact | Effort | Score | Sources |
| --- | --- | --- | --- | --- |
| Check Anthropic's terms; state them in the docs | 5 | S | 15 | A[80][81] |
| Starter preset (TS strict, ESLint, tests) | 4 | S | 12 | B[31] |
| Onboarding wizard: CLI install and sign-in check, template, first build in a preview | 5 | M | 10 | A[80] |
| Auto-update from GitHub Releases | 3 | S | 9 | A |
| Docs: autonomy levels and safe defaults; how Mindbase saves tokens | 3 | S | 9 | C[7][39], E[1][2] |
| Check Mindbase's own UI with axe, ui_check and the state rules | 3 | S | 9 | D[27] |
| Publish button (static host), only after the security gate | 4 | L | 4 | A[55][60] |

## Already covered by goal 1

The benchmark suite (docs/superpowers/specs/2026-12-13-benchmark-suite-design.md, `scripts/bench.mjs`) covers "benchmark harness with success + usage per variant" (E), "record gate results per benchmark run" (B) and "small benchmark to re-test when models change" (C).

## Next step

The user picks the top items; then goals 3–7 in PROJECT.md are updated.
