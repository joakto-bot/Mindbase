---
name: Mindbase
created: 2026-12-10
---
# Mindbase

## Main goal
Mindbase: a free desktop app (Windows) where you describe software and Claude builds it: well-engineered code, a UI that doesn't look AI-made, with as much or as little hand-holding as you choose.

**Done when:** a new user installs Mindbase from a public GitHub release and finishes onboarding in under 10 minutes. In Autopilot, Mindbase builds all 3 benchmark projects, and each one passes its tests, lint and type checks, passes the code-review and "non-AI look" checklists, and uses at least 30% fewer tokens than the goal-1 baseline.

## Context
- For: developers and makers. Released free and public on GitHub, Windows first.
- Stack: Electron, React/Vite, Node server, Claude Code CLI (the user's own subscription), SQLite + local embeddings for memory.
- Already built: chat modes (Plan, Loop, Deep Research, Swarm), Auto-pick of skills/plugins, per-project plugin sets, persistent memory, Designer, checkpoints, automations, VSCodium, GitHub sync (see README.md).
- Order of work: 1 → 2 → re-plan goals 3–7 from the research backlog → 3 → 4 → 5 → 6 → 7.
  - Measure first, so every change can be judged against numbers.
  - Research comes before building, so we build the best ideas, not just the first ones.

## Goals
- [ ] Foundation and baseline
  - [ ] First git commit and .gitignore; npm test in GitHub Actions
  - [ ] Benchmark of 3 reference projects: landing page, CRUD web app, CLI/desktop tool
  - [ ] Benchmark script records tokens, time, success, picked skills/plugins, interventions
  - [ ] Benchmark script records code quality: lint/type errors, coverage, review findings, duplication
  - [ ] Baseline numbers saved in research/baseline.md
- [ ] Big research: features and AI code quality
  - [ ] A. Competitor features (Cursor, Windsurf, Cline/Roo, Aider, Devin, OpenHands, Copilot agent, Kiro, Lovable/Bolt/v0/Replit, Zed)
  - [ ] B. Quality of AI-written code: typical failures and proven fixes
  - [ ] C. Long autonomous runs: staying on track for hours
  - [ ] D. Generated UI quality: why AI UIs look generic, how to make them distinctive
  - [ ] E. Context, tokens and memory: caching, isolation, repo maps, model routing
  - [ ] One report per topic with sources in research/
  - [ ] research/feature-backlog.md ranked by impact × effort, mapped to goals
  - [ ] Pick top items with the user and update goals 3–7
- [ ] Autonomy levels: Pair / Supervised / Autopilot
  - [ ] Level selector in the chat toolbar and per project
  - [ ] Autopilot pipeline: spec → plan → implement → test → review → fix (built on Loop, Swarm, checkpoints)
  - [ ] Supervised: approval gates after spec/plan and each milestone
  - [ ] Safety: token/time/iteration budgets, stop button, checkpoint per milestone, final report
- [ ] Code quality of what the AI writes
  - [ ] Quality gates after every change: lint, type check, tests must pass
  - [ ] Test-first by default in Autopilot; coverage and "tests really assert" checks
  - [ ] Reviewer agent with a checklist: correctness, security, duplication, over-engineering
  - [ ] Project conventions file + repo map; live docs lookup against hallucinated APIs
  - [ ] Security and dependency scan before commit
  - [ ] Extra items from research backlog (B)
- [ ] Output that doesn't look AI-made (sites and apps)
  - [ ] Anti-pattern checklist (generic gradients, emoji bullets, hero with three cards, filler copy…)
  - [ ] Mandatory design-direction step before any UI code
  - [ ] Design-taste skill for web/app builds; more Designer styles
  - [ ] Playwright screenshot review loop against the checklist
  - [ ] Extra items from research backlog (D)
- [ ] Smart context: plugins, tokens and memory
  - [ ] Measure and tune Auto-pick; "always on" / "never" toggles in the chat
  - [~] Cost per turn and per task in the UI (Settings → Token Usage done); model routing per step
  - [ ] Context trimming and prompt caching
  - [ ] Memory recall test set, less auto-capture noise, Autopilot lessons learned
  - [ ] Keep only changes that improve the benchmark
- [ ] Public release
  - [ ] Onboarding wizard: Claude CLI + sign-in check, first project template
  - [ ] App UI polish, auto-update, GitHub Releases
  - [ ] Docs and a Mindbase landing page built by Mindbase itself (dogfood)

## Tasks
- [x] Agree on the scope and plan with Claude
- [x] Goal 1: first commit (baseline)
- [ ] Goal 1: CI for npm test (GitHub Actions)
- [x] Token usage statistics in Settings → Token Usage (goal 6)
- [ ] Goal 1: spec the benchmark suite and its quality metrics
- [ ] Goal 2: run Deep Research on topics A–E (in parallel)

## Log
- 2026-12-10: Project created in Mindbase.
- 2026-12-10: Scope agreed. Plan refined into 7 goals, including a big research phase and an AI code-quality goal.
- 2026-12-10: First git commit. Added token usage statistics (Settings → Token Usage, ~/.mindbase/usage.jsonl).
