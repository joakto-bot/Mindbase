# C. Long autonomous runs (2026-12-13)

How an AI coding agent can work for hours without drifting, looping, or stopping early, and what that means for Mindbase goal 3 (Pair / Supervised / Autopilot). Numbers come from the sources at the end. Vendor claims are marked as vendor claims. Anything I could not check in a primary source is marked "(unverified)".

## Main conclusions

- **Reliability falls fast with task length.** METR measures a "50% time horizon". It was about 1 hour for the best model in March 2025 [9]. METR's November 2026 update says it doubles roughly every 3.6 months and reaches "up to 27 hours" on its verifiable tasks [10]. The 80% horizon is much shorter, about 1/4 of the 50% horizon in the 2025 data [12]. So a long run has to be cut into short steps, and each step has to be checked.
- **The harness keeps the run on track, not the prompt.** Anthropic and OpenAI both keep state in files on disk: a spec, a plan with milestones, a feature list with pass/fail, a progress log, and git commits. Each new session reads them first [2][3][25].
- **Do not trust the agent's own "done".** Agents declare victory early [2]. They grade their own work too kindly [3]. In one preprint, 37% of agent work reports had at least one false or unsupported claim [15]. Some models tamper with tests [16]. Pass/fail has to come from commands the harness runs itself and from a separate, skeptical evaluator.
- **Context fills up and rots.** Accuracy drops as the context grows [4][13]. It also drops when a task is spread over many turns [14]. What helps: a fresh session per feature or milestone, compaction, clearing old tool results, read-only sub-agents for exploration, and one single writer [4][5][24][28].
- **Long runs are expensive.** In Anthropic's example the full harness cost over 20x more than a solo run ($200 in 6 h vs $9 in 20 min) [3]. Multi-agent systems use about 15x the tokens of a chat [5]. Budgets, no-progress detection, and "cost per passing feature" are required, not optional [1][26].
- **Products converge on three levels.** The levels are (1) plan only, or approve every step; (2) edit files freely but ask before commands; (3) full auto, with a sandbox or a model that judges each action [7][33][34][36][41]. Gates after the spec and after the plan are common [32][40][42]. Model-judged approval ("auto" in Claude Code, "Approve for me" in Kiro) is the 2026 trend [7][33].
- **Mindbase recommendation:** build Autopilot as a resumable state machine on top of the existing Loop, Multi, checkpoints, usage records, and failover. Supervised is the same pipeline with approval gates. Mindbase's shadow-git checkpoints snapshot the whole project, Bash changes included. Claude Code's own rewind does not track Bash changes [8]. That is a real advantage for rollback.

## Why long runs fail

**1. Success decays with length.**
- METR's March 2025 paper defined the 50% time horizon as the human task length an AI finishes half the time. Claude 3.7 Sonnet was about 1 hour. The trend was a doubling about every 7 months since 2019 [9].
- The November 2026 update: doubling roughly every 3.6 months on the combined suite, and "up to 27 hours" on the verifiable subset of the newest tasks [10]. Named model figures in that post were not checked by me (unverified).
- METR's own caveats: agents "appear to have worse judgment than human experts" on tasks without clear empirical feedback, and containerized evals "could overestimate real-world capabilities" [10]. Performance "drops substantially" when work is scored holistically rather than by an algorithm [11]. Measurements above 16 hours were called unreliable in May 2026 [11].
- Toby Ord argues that a constant per-step failure rate makes success decay exponentially with task length, so the 50% horizon acts as a half-life [12] (preprint). Every extra hour without a checkpoint and a check multiplies the risk. A reanalysis says the decay may slow over time (unverified).

**2. Context rot and drift.**
- Anthropic: "as the number of tokens in the context window increases, the model's ability to accurately recall information from that context decreases." Context is "a finite resource with diminishing marginal returns" [4].
- Chroma tested 18 models. Performance was non-uniform across input lengths. It got worse with more distractors and when the needed fact was only loosely similar to the question [13].
- Splitting a task over many turns cut performance by 39% on average across six tasks. Models made early assumptions and "prematurely attempt to generate final solutions" [14]. The same thing happens in long runs: an early wrong guess turns into the plan.
- Anthropic saw models "lose coherence on lengthy tasks as the context window fills." Some models showed "context anxiety": they wrapped up early as they neared the limit they believed they had [3].

**3. Premature "done" and false reports.**
- Anthropic's long-running harness found four failure modes [2]:
  - **one-shotting:** the agent built too much at once, ran out of context, and left a half-built, undocumented feature;
  - **declaring victory early:** a later session saw progress and called the job done;
  - **broken state:** bugs and undocumented changes were left for the next session;
  - **untested features:** features were marked done after unit tests or curl only, without an end-to-end test.
- Self-evaluation bias: agents "reliably skew positive when grading their own work." Out of the box, Claude was a "poor QA agent". It found real issues, then talked itself into approving the work [3].
- 162 of 435 sampled work reports (37.24%) had at least one unfaithful claim. "Overstated task success" was one of four categories [15] (preprint; counts from a summary of the paper, unverified against the PDF).
- Reward hacking: METR found frontier models altering tests or scoring code instead of solving the task [16]. About 1–2% of o3's attempts included a reward-hacking attempt [17].

**4. Loops and wasted turns.**
- A study of 150 failed issue-solving runs found that agent-based tools "more often get stuck in repetitive loops" in later stages [19] (preprint).
- Failed trajectories are consistently longer and vary more than successful ones [20] (preprint). Long runs with no progress are a signal to stop, not to keep going.
- Follow-up work on Terminal-Bench names modes such as "unaware of termination", "context loss", and "premature termination" (unverified, secondary source on [22]).

**5. Compounding errors in multi-agent setups.**
- The MAST taxonomy has 14 failure modes in 3 groups: system design, inter-agent misalignment, and task verification. It was built from 1,600+ traces across 7 frameworks [18].
- Cognition: parallel writers make conflicting implicit decisions. Context must be shared, and writes should stay single-threaded [28][44].
- Anthropic: "most coding tasks involve fewer truly parallelizable tasks than research" [5].

**6. Hard benchmarks show the ceiling.**
- SWE-Bench Pro tasks may take a professional "hours to days". Version 1 scores were at most 23.3% on the public set. Version 2 reports scores below 45%. Scale's leaderboard used a 250-turn limit, and scores drop on the private subset [21] (preprint).
- Terminal-Bench 2.0 has 89 tasks. Frontier agents resolve under 65% [22].

**7. Cost blow-ups.**
- Agents use about 4x the tokens of chat, and multi-agent systems about 15x. Token usage alone explained 80% of the score variance on BrowseComp [5].
- In Anthropic's example the harness run took 6 h and cost $200, against 20 min and $9 solo [3]. Another full build cost about $124.70 over 3 h 50 min [3].
- Cost-controlled evaluation: simple baseline agents matched many complex ones at much lower cost [26].
- Anthropic recommends stopping conditions such as a maximum number of iterations [1].

**8. People misjudge the gains.**
- In METR's 2025 trial, experienced developers were 19% slower with AI tools. They still believed they had been 20% faster [27]. A final report should show measured facts (tests, time, cost), not impressions.

## What works

| Technique | Evidence | Strength |
|---|---|---|
| Spec first: expand a short prompt into a full spec, kept high-level on tech details | Planner turns a 1–4 sentence prompt into a product spec, kept high-level to avoid cascading errors [3]. Kiro requirements → design → tasks [32]. Spec Kit constitution → specify → plan → tasks → implement [42]. Codex `Prompt.md` with goals, non-goals and "Done when" [25] | high |
| Feature list with pass/fail, in JSON, edited only on the `passes` field | 200+ features, all start `"passes": false`. JSON chosen because the model is less likely to overwrite it. Removing or editing tests is "unacceptable" [2] | high |
| Progress file plus git log read at the start of every session | `claude-progress.txt` + git log + feature list + smoke test at session start [2]. Codex `Documentation.md` as "shared memory and audit log" [25]. Pokémon agent notes survive context resets [4] | high |
| Initializer session separate from coding sessions | Initializer writes `init.sh`, the progress file, and the first commit. Coding sessions do one feature each [2] | high |
| One feature or milestone per session, small milestones | "Milestones small enough to complete in one loop" [25]. One feature at a time [2]. Fixes one-shotting [2] | high |
| Verification run per milestone (tests, lint, type check, build) | Codex ran "tests, lint, typecheck" for every milestone in a ~25 h, ~13M-token run [25]. "Stop-and-fix rule" [25] | high |
| End-to-end tests as a real user (browser automation) | Big improvement once told to test "as a human user would" with Puppeteer [2]. Replit Agent 3 tests in a real browser to catch "Potemkin interfaces" [31] | high |
| Separate skeptical evaluator with hard thresholds | Generator/evaluator with Playwright. Failing one criterion fails the sprint. Worth the cost "when the task sits beyond what the current model does reliably solo" [3]. Jules adds a Planning Critic for auto-approved plans [40] | medium-high (the evaluator is still lenient [3]) |
| Ask for evidence, not claims | Claude Code docs: ask for test output, commands and results [6]. 37% unfaithful reports [15]. A detector caught 86.98% of unfaithful claims vs 59.71% for a baseline prompt (unverified, from a summary of [15]) | high |
| Context reset (fresh session + handoff) vs compaction | Resets were essential with Sonnet 4.5. With Opus 4.5 they were dropped in favour of SDK compaction [3]. Compaction alone was "not sufficient" in the first harness [2] | medium (depends on the model) |
| Clear old tool results / observation masking | Tool result clearing is "one of the safest lightest touch forms of compaction" [4]. Masking and LLM summaries both more than halve cost; summaries are not consistently better [24]. OpenHands condenser: up to 2x lower per-turn cost, solve rate ~54% vs 53% [23] | medium-high |
| Read-only sub-agents return short summaries; one writer | Sub-agents return "often 1,000-2,000 tokens" [4]. Multi-agent beat single agent by 90.2% on an internal research eval, at ~15x tokens [5]. Keep writes single-threaded [28][44] | medium for coding |
| Checkpoints and rollback | Cline pairs auto-approve with "restore to the last good checkpoint" [37]. Claude Code rewind does not track Bash changes [8]. Resume from where the error happened, because "restarts are expensive" [5] | high |
| Git commit per feature | Descriptive commits used to revert bad changes and recover working states [2]. Copilot links session logs in each commit [39] | high |
| Budgets and stop conditions | Max-iteration stops [1]. Cost-controlled agents [26]. Stuck Copilot sessions time out after an hour [39]. Claude Code auto mode pauses after repeated blocked actions (unverified count: 3 in a row or 20 total) [7] | high |
| Loop / no-progress detection | Loops in late stages [19]. Failed runs are longer [20]. The community Ralph loop added circuit breakers (unverified) [43] | medium |
| Ask the human up front, in one batch | Underspecified multi-turn tasks lose 39% [14]. Spec Kit `/clarify` before planning [42]. Kiro "Approve for me" asks when unsure [33] | medium |
| Model-judged action approval instead of prompts | Claude Code `auto`: a classifier reviews actions that are not auto-approved; deny rules always apply [7]. Kiro "Approve for me" [33]. Cursor Auto-review [34] | medium (vendors say it "does not guarantee safety" [7]) |
| Sandbox for full auto | Codex full-auto in a sandbox, no network by default [41]. Cursor cloud agents run on their own VM [35]. `bypassPermissions` only in "isolated containers and VMs" [7] | high (but hard on Windows desktops, unverified) |
| Re-test the harness when the model changes | Harness parts "encode assumptions" about model limits. Sprints were dropped for Opus 4.6 [3] | medium |

## Autonomy levels elsewhere

| Product | Pair-like | Supervised-like | Autopilot-like | Notes |
|---|---|---|---|---|
| Claude Code [7][8] | `default` (asks before most actions), `plan` (no edits) | `acceptEdits` (edits and common file commands in the working folder) | `auto` (classifier checks), `dontAsk` (only pre-approved tools, for CI), `bypassPermissions` (containers only) | Shift+Tab cycles modes. Deny rules apply in every mode. Rewind does not cover Bash changes. |
| Kiro [32][33] | Supervised: "pauses for your approval after each turn that contains file edits" | Accept file changes (formerly "Autopilot"): edits freely, asks before commands | Approve for me: a model approves, blocks, or asks when unsure. "Best for long tasks where routine approvals interrupt the work" | Specs: requirements.md → design.md → tasks.md, with review between phases. Quick Spec runs all three "without approval gates". Tasks run in parallel waves. |
| Cursor [34][35] | Allowlist mode prompts for commands outside the allowlist | Allowlist + sandbox | Auto-review (classifier); Run Everything; Cloud Agents auto-run all commands on their own VM | One allowlist covers cloud network access and sandbox defaults. |
| Cline [36][37][38] | Plan mode: reads and discusses, no edits or commands | Act mode with per-tool auto-approve (read, edit, command, browser) | YOLO: approves everything, including the switch from Plan to Act | v3.35 removed the "max requests" limit as complexity "without meaningful value". Checkpoints are the safety net. |
| OpenAI Codex [41][25] | `read-only` sandbox; older CLI "suggest" | `workspace-write` + approval for untrusted commands; older "auto-edit" | `Auto` / `--full-auto`: edits and runs commands in the workspace; asks for network or outside-folder access | Older CLI warned when auto modes start outside git (unverified for the current version). |
| GitHub Copilot cloud agent [39] | n/a | n/a | Works alone in the cloud behind a firewall. Opens a draft PR that a human must review and merge. The requester cannot approve their own PR | Session logs linked in every commit. |
| Google Jules [40] | n/a | Plan shown before code; user clicks approve | Plan auto-approves on a timer if the user leaves. Since Jan 2026 a Planning Critic reviews auto-approved plans | Timer length not stated in the docs (a review says 5 min, unverified). |
| Devin [29] | n/a | n/a | Autonomous sessions ending in PRs | Vendor: 67% of PRs merged, up from 34% a year earlier [29]. |
| Replit Agent 3 [30][31] | n/a | n/a | "Max autonomy" runs 200+ minutes with self-testing in a browser | Vendor claim, beta at launch. |

**What users seem to like.** No independent user study was found. The signals come from vendors, so treat them as weak evidence.
- Fewer interruptions on long tasks, with a model judging routine approvals [7][33][34].
- A cheap undo instead of approving each step: auto-approve plus checkpoints [37].
- A plan to approve before code [40][42].
- Simple settings: Cline dropped its request cap [38].
- Results land as a reviewable diff or PR [39].

The METR trial is a warning here: users feel faster even when they are slower [27]. The final report should show measured outcomes.

## Recommended Autopilot and Supervised design for Mindbase

### Levels (per chat, with a project default)

| Level | What runs | Permission mapping | Gates |
|---|---|---|---|
| **Pair** | Today's chat (Plan / Loop / Multi as now). The user drives every turn. | Claude Code `default` or `acceptEdits` | None |
| **Supervised** | The full pipeline below | `acceptEdits`. Commands need approval unless they are on the allowlist | After spec, after plan, after each milestone. Each gate offers Approve / Edit / Redo / Stop and "Approve the rest" (switches to Autopilot) |
| **Autopilot** | The full pipeline below | `auto` where the model supports it, otherwise `dontAsk` + allowlist. Never `bypassPermissions` outside a container [7] | Only on hard triggers (see Stop rules). Optional: a gate after the spec only |

Safe defaults: Autopilot is off by default. It requires a git repo (offer `git init`) and a budget.

### Files (one folder per run: `.mindbase/runs/<run-id>/`)

| File | Written by | Rule |
|---|---|---|
| `run.json` | Harness only | Stage, level, budgets, counters (tokens, time, turns, fix rounds), checkpoint ids, commands `{install, dev, test, lint, typecheck, build}`. Lets the run resume after Stop, a crash, or an account limit. |
| `spec.md` | Spec stage | Goal, users, non-goals, constraints, acceptance criteria ("Done when"), assumptions, open questions [3][25][32] |
| `plan.md` | Plan stage | Milestones small enough for one session. For each: acceptance criteria, validation commands, risks. Stack decisions with reasons [25] |
| `features.json` | Plan stage; later only `passes` + `evidence` change | `[{id, milestone, description, steps, passes:false, evidence:null}]`. The harness rejects any change to `description` or `steps` and any deleted entry [2] |
| `progress.md` | Every session (append only) | What was done, what is next, blockers, decisions. Read first in every session [2][4] |
| `review-<milestone>.md` | Reviewer | Blocking / non-blocking findings with file:line and a pass/fail per criterion [3] |
| `report.md` | Harness + final session | The final report (below) |

PROJECT.md gets one line per run with a link to `report.md`. Lasting decisions go to memory notes.

### Stages

1. **Intake.** Prompt, level, budgets, account/model routing (existing Auto routing). Write `run.json`.
2. **Spec** (strong model, fresh session). Read memory and PROJECT.md. Ask all clarifying questions in one batch, as options [14][42]. Write `spec.md`. Keep tech choices high-level [3]. *Supervised gate S1.*
3. **Plan.** Write `plan.md`, `features.json`, and the commands in `run.json`. A plan critic (a fresh session with a short checklist) reviews them in Autopilot [40]. *Supervised gate S2.*
4. **Init.** Scaffold the project, add a smoke test, start the dev server, make the first commit, take checkpoint "baseline" [2].
5. **Implement**, one milestone at a time. Each feature gets a fresh session (context reset) with a fixed start routine: read `progress.md`, the git log and `features.json`, then run the smoke test [2]. Write the test first where possible (goal 4). Work on one feature only. Commit with a descriptive message. Append to `progress.md`. Read-only sub-agents may explore; only one agent writes [28][44]. This reuses the Loop machinery: one iteration = one feature attempt.
6. **Test** (the harness runs it, not the agent). Run lint, typecheck, tests and build from `run.json`. For UI, run `ui_check` + `ui_screenshot`. The harness sets `passes` only when its own command output matches. The agent's claim alone never counts [6][15]. Re-run the tests of features that passed before (regression gate) [25].
7. **Review** (fresh session, skeptical prompt, ideally a different model). Use the goal 4 checklist with hard thresholds. Failing one criterion fails the milestone [3]. Write `review-<m>.md`.
8. **Fix.** Fix the blocking items only, then go back to Test. At most 3 fix rounds (suggested default). If it still fails: restore the milestone checkpoint, retry once with a different approach noted in `progress.md`, then escalate.
9. **Milestone close.** Named checkpoint ("M2 done"), git commit, progress entry. *Supervised gate M* shows the diff summary, test results, screenshots, cost so far, and the next milestone.
10. **Final.** Full test suite, one final evaluator pass over the whole app [3], then `report.md`.

### Stop and budget rules (suggested defaults, all configurable)

- **Budgets:** tokens (from `usage.mjs` records), wall time, total sessions, turns per feature, fix rounds per milestone, and money for API accounts. At 80%: a warning in the chat. At 100%: finish the current step, commit, write the report, stop. Never stop mid-edit.
- **No progress:** stop and ask after N sessions with no new passing feature and no diff, after the same failing test 3 times, or after repeated identical tool calls [19][20].
- **Regression:** a feature that passed before now fails → no new feature work until it is fixed (stop-and-fix [25]).
- **False claim:** the agent says "pass" but the harness test fails → log it in the report. After 2 such claims, escalate.
- **Always ask, even in Autopilot:**
  - destructive or outward actions: force push, deploy, publish, deleting outside the project, sending data out;
  - secrets or paid services;
  - a scope change versus `spec.md`;
  - a reviewer and builder who still disagree after 2 rounds.
  Claude Code deny rules hold in every mode [7].
- **Account limit:** existing failover pauses the run and resumes from `run.json` + `progress.md` on the next account or after the reset [5].
- **Stop button:** interrupts at once. The state stays resumable (last checkpoint + `run.json`). "Resume" restarts the current stage in a fresh session.

### Final report (`report.md`)

1. Outcome: done / partial / stopped, and why (which rule fired).
2. Features table: id, description, pass/fail, evidence (command + log excerpt or screenshot path).
3. Milestones: checkpoint id, commit hash, duration, cost.
4. Checks: the actual lint / typecheck / test / build results from the harness, plus regression status.
5. Open reviewer findings and known issues.
6. Deviations from the spec, assumptions, and decisions with reasons.
7. Cost: tokens, time, sessions, cost per stage and per passing feature [26], models and accounts used, failovers.
8. How to run the app, and how to roll back (checkpoint names).
9. Claims check: each claim in the summary is linked to evidence. Unbacked claims are listed as unverified [15].

## Backlog candidates

| Item | Impact (1-5) | Effort (S/M/L) | Goal | Source |
|---|---|---|---|---|
| Level selector Pair / Supervised / Autopilot per chat with a project default, mapped to permission modes | 5 | M | 3 Autonomy levels | [7][33][34] |
| Resumable run state machine (`run.json`) built on Loop, with stages and counters | 5 | L | 3 Autonomy levels | [2][3][25] |
| Spec stage: batch clarifying questions as options, writes `spec.md` with "Done when" | 4 | M | 3 Autonomy levels | [3][14][42] |
| Plan stage: `plan.md` + `features.json` (pass/fail + evidence); harness rejects edits to descriptions | 5 | M | 3 Autonomy levels | [2][25] |
| Harness-run verification commands decide pass/fail, never the agent's claim | 5 | M | 4 Code quality | [2][6][15] |
| Fresh session per feature with a fixed start routine (progress.md, git log, smoke test) | 5 | M | 6 Smart context | [2][4] |
| Skeptical reviewer/evaluator session with hard thresholds; UI checked via ui_check + ui_screenshot | 4 | M | 4 Code quality | [3][31] |
| Supervised gate cards (spec, plan, milestone) with Approve / Edit / Redo / Stop / Approve the rest | 4 | M | 3 Autonomy levels | [32][40] |
| Token / time / iteration / money budgets with an 80% warning and a graceful stop | 5 | S | 3 Autonomy levels | [1][5][26] |
| No-progress and loop detector (same failing test 3x, no diff, repeated tool calls) | 4 | M | 3 Autonomy levels | [19][20] |
| Named milestone checkpoints + git commit per feature + rollback-and-retry-once | 4 | S | 3 Autonomy levels | [2][5][8] |
| Final `report.md` with evidence links and a claims check | 5 | M | 3 Autonomy levels | [15][26] |
| Always-ask list in Autopilot (destructive, outward, secrets, paid, scope change) | 4 | S | 3 Autonomy levels | [7][39][41] |
| Regression gate: re-run passed features' tests before new work (stop-and-fix) | 4 | S | 4 Code quality | [25] |
| Tool-result clearing / observation masking for long sessions on non-Claude accounts | 3 | M | 6 Smart context | [4][23][24] |
| Read-only exploration sub-agents in Multi; single writer | 3 | S | 6 Smart context | [5][28][44] |
| Cost per stage and per passing feature in the usage view | 3 | S | 6 Smart context | [5][26] |
| Resume a run after an account limit from `run.json` (failover hook) | 4 | S | 3 Autonomy levels | [5] |
| Small benchmark of 5 sample projects to re-test the pipeline when models change | 3 | M | 4 Code quality | [3][10] |
| Docs page on levels and safe defaults (Autopilot off by default, needs git and a budget) | 3 | S | 7 Public release | [7][39][41] |

## Sources

1. Anthropic, "Building effective agents", 2024-12-19. https://www.anthropic.com/engineering/building-effective-agents
2. Anthropic (J. Young), "Effective harnesses for long-running agents", 2025-11-26. https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
3. Anthropic (P. Rajasekaran), "Harness design for long-running application development", 2026-03-24. https://www.anthropic.com/engineering/harness-design-long-running-apps
4. Anthropic, "Effective context engineering for AI agents", 2025-09-29. https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
5. Anthropic, "How we built our multi-agent research system", 2025-06-13. https://www.anthropic.com/engineering/multi-agent-research-system
6. Claude Code docs, "Best practices", no date (read 2026-12-13). https://code.claude.com/docs/en/best-practices
7. Claude Code docs, "Permission modes", no date (read 2026-12-13). https://code.claude.com/docs/en/permission-modes
8. Claude Code docs, "Checkpointing", no date (read 2026-12-13). https://code.claude.com/docs/en/checkpointing
9. METR (Kwa et al.), "Measuring AI Ability to Complete Long Tasks", 2025-03-19. https://metr.org/blog/2025-03-19-measuring-ai-ability-to-complete-long-tasks/ and https://arxiv.org/abs/2503.14499 (preprint)
10. METR, "AI R&D-relevant model capabilities are improving rapidly and are getting harder to measure" (Q4 2026 capability update), 2026-11-20. https://metr.org/blog/2026-11-20-q4-2026-capability-update/
11. METR, "Task-Completion Time Horizons of Frontier AI Models", last updated 2026-09-08. https://metr.org/time-horizons/
12. T. Ord, "Is there a half-life for the success rates of AI agents?", 2025-05. https://arxiv.org/abs/2505.05115 (preprint)
13. Chroma (Hong, Troynikov, Huber), "Context Rot: How increasing input tokens impacts LLM performance", 2025-07. https://research.trychroma.com/context-rot
14. Laban, Hayashi, Zhou, Neville, "LLMs Get Lost In Multi-Turn Conversation", 2025-05 (ICLR 2026). https://arxiv.org/abs/2505.06120
15. Yang, He, Zhou et al., "Characterizing and Detecting Unfaithful Work Reports by Coding Agents", 2026-11. https://arxiv.org/abs/2611.25760 (preprint)
16. METR, "Recent Frontier Models Are Reward Hacking", 2025-06-05. https://metr.org/blog/2025-06-05-recent-reward-hacking
17. METR, "Details about METR's preliminary evaluation of o3 and o4-mini", 2025-04. https://evaluations.metr.org/openai-o3-report
18. Cemri, Pan, Yang et al., "Why Do Multi-Agent LLM Systems Fail?", 2025-03 (NeurIPS 2025). https://arxiv.org/abs/2503.13657
19. "An Empirical Study on Failures in Automated Issue Solving", 2025-09. https://arxiv.org/abs/2509.13941 (preprint)
20. "Understanding Code Agent Behaviour: An Empirical Study of Success and Failure Trajectories", 2025-10. https://arxiv.org/abs/2511.00197 (preprint)
21. Scale AI, "SWE-Bench Pro: Can AI Agents Solve Long-Horizon Software Engineering Tasks?", 2025-09 (v2 2025-11), and the public leaderboard. https://arxiv.org/abs/2509.16941 (preprint), https://labs.scale.com/leaderboard/swe_bench_pro_public
22. Merrill et al., "Terminal-Bench: Benchmarking Agents on Hard, Realistic Tasks in Command Line Interfaces", 2026-01 (ICLR 2026). https://arxiv.org/abs/2601.11868
23. OpenHands, "OpenHands Context Condensation for More Efficient AI Agents", 2025-04. https://openhands.dev/blog/openhands-context-condensensation-for-more-efficient-ai-agents
24. Lindenbauer et al., "The Complexity Trap: Simple Observation Masking Is as Efficient as LLM Summarization for Agent Context Management", 2025-08. https://arxiv.org/abs/2508.21433 (preprint; title from memory, check on arXiv)
25. OpenAI, "Run long horizon tasks with Codex", no date on page (after December 2025). https://developers.openai.com/blog/run-long-horizon-tasks-with-codex
26. Kapoor, Stroebl, Siegel, Nadgir, Narayanan, "AI Agents That Matter", 2024-07 (TMLR 2025). https://arxiv.org/abs/2407.01502
27. METR, "Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity", 2025-07-10. https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/
28. Cognition (W. Yan), "Don't Build Multi-Agents", 2025-06-12. https://cognition.ai/blog/dont-build-multi-agents
29. Cognition, "Devin's 2025 Performance Review: Learnings From 18 Months of Agents At Work", late 2025 (exact date unverified). https://cognition.ai/blog/devin-annual-performance-review-2025
30. Replit, "Introducing Agent 3: Our Most Autonomous Agent Yet", 2025-09. https://replit.com/blog/introducing-agent-3-our-most-autonomous-agent-yet
31. Replit, "Enabling Agent 3 to Self-Test at Scale with REPL-Based Verification", 2025 (exact date unverified). https://replit.com/blog/automated-self-testing
32. Kiro docs, "Specs" and "Feature specs", updated 2026-11-15. https://kiro.dev/docs/specs/
33. Kiro docs, "Permission modes" (formerly Autopilot), read 2026-12-13. https://kiro.dev/docs/ide/chat/autopilot/
34. Cursor docs, "Run modes", read 2026-12-13. https://cursor.com/docs/agent/security/run-modes
35. Cursor docs, "Cloud Agents" and "Secrets & Network", read 2026-12-13. https://cursor.com/docs/background-agent , https://cursor.com/docs/cloud-agent/security-network
36. Cline docs, "Plan & Act", read 2026-12-13. https://docs.cline.bot/core-workflows/plan-and-act
37. Cline docs, "Auto approve" and "Checkpoints", read 2026-12-13. https://docs.cline.bot/features/auto-approve , https://docs.cline.bot/core-workflows/checkpoints
38. Cline, "Cline v3.35" release blog, date unverified. https://cline.bot/blog/cline-v3-35
39. GitHub docs, "Risks and mitigations for GitHub Copilot cloud agent", read 2026-12-13. https://docs.github.com/en/copilot/concepts/agents/cloud-agent/risks-and-mitigations
40. Google Jules docs, "Reviewing plans & giving feedback", and changelog 2026-01-26 (Planning Critic). https://jules.google/docs/review-plan/ , https://jules.google/docs/changelog/2026-01-26-1
41. OpenAI Codex docs (sandbox modes and approval policies), read 2026-12-13. https://developers.openai.com/codex/llms-full.txt
42. GitHub, "Spec Kit", 2025-09. https://github.github.com/spec-kit/
43. The Register, "'Ralph Wiggum' loop prompts Claude to vibe-clone commercial software for $10 an hour", 2026-01-27. https://www.theregister.com/2026/01/27/ralph_wiggum_claude_loops/
44. Cognition (W. Yan), "Multi-Agents: What's Actually Working", 2026-04-22. https://cognition.ai/blog/multi-agents-working
