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
- Already built: chat modes (Plan, Loop, Deep Research), Auto and Multi model routing, Auto-pick of skills/plugins, per-project plugin sets, persistent memory, Designer, checkpoints, automations, VSCodium, GitHub sync (see README.md).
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
- [~] Big research: features and AI code quality
  - [ ] A. Competitor features (Cursor, Windsurf, Cline/Roo, Aider, Devin, OpenHands, Copilot agent, Kiro, Lovable/Bolt/v0/Replit, Zed)
  - [ ] B. Quality of AI-written code: typical failures and proven fixes
  - [ ] C. Long autonomous runs: staying on track for hours
  - [~] D. Generated UI quality: why AI UIs look generic, how to make them distinctive (digest of the shared report: research/D-ui-quality-anti-slop.md)
  - [~] E. Context, tokens and memory: caching, isolation, repo maps, model routing (memory and agent setup done: research/E-memory-and-agent-config.md; caching, repo maps, routing to do)
  - [~] One report per topic with sources in research/ (D, E)
  - [ ] research/feature-backlog.md ranked by impact × effort, mapped to goals
  - [ ] Pick top items with the user and update goals 3–7
- [ ] Autonomy levels: Pair / Supervised / Autopilot
  - [ ] Level selector in the chat toolbar and per project
  - [ ] Autopilot pipeline: spec → plan → implement → test → review → fix (built on Loop, Multi, checkpoints)
  - [ ] Supervised: approval gates after spec/plan and each milestone
  - [ ] Safety: token/time/iteration budgets, stop button, checkpoint per milestone, final report
- [ ] Code quality of what the AI writes
  - [ ] Quality gates after every change: lint, type check, tests must pass
  - [ ] Test-first by default in Autopilot; coverage and "tests really assert" checks
  - [ ] Reviewer agent with a checklist: correctness, security, duplication, over-engineering
  - [ ] Project conventions file + repo map; live docs lookup against hallucinated APIs
  - [ ] Security and dependency scan before commit
  - [ ] Extra items from research backlog (B)
- [~] Output that doesn't look AI-made (sites and apps)
  - [~] Anti-pattern checklist (generic gradients, emoji bullets, hero with three cards, filler copy…) (Designer: Design check + skill list done; general web/app builds to do)
  - [x] Designer: comments pinned to elements, resolved by Claude in one request
  - [ ] Mandatory design-direction step before any UI code
  - [ ] Design-taste skill for web/app builds; more Designer styles
  - [ ] Playwright screenshot review loop against the checklist
  - [ ] Extra items from research backlog (D)
- [ ] Smart context: plugins, tokens and memory
  - [ ] Measure and tune Auto-pick; "always on" / "never" toggles in the chat
  - [x] Cost per turn and per task in the UI (Settings → Token Usage done); model routing per step (Auto picks a model per message, Multi per part)
  - [ ] Context trimming and prompt caching
  - [ ] Memory recall test set, less auto-capture noise, Autopilot lessons learned
  - [ ] Keep only changes that improve the benchmark
- [~] Public release
  - [ ] Onboarding wizard: Claude CLI + sign-in check, first project template
  - [~] App UI polish, auto-update, GitHub Releases (memory and plan views redone)
  - [ ] Docs and a Mindbase landing page built by Mindbase itself (dogfood)

## Tasks
- [x] Agree on the scope and plan with Claude
- [x] Goal 1: first commit (baseline)
- [ ] Goal 1: CI for npm test (GitHub Actions)
- [x] Token usage statistics in Settings → Token Usage (goal 6)
- [ ] Goal 1: spec the benchmark suite and its quality metrics
- [x] Designer: design check, element comments, Swiss as the classic default (goal 5)
- [ ] Goal 2: run Deep Research on topics A–E (in parallel)
- [x] Goal 2: research E (memory part) from the shared report → research/E-memory-and-agent-config.md, docs/MEMORY-RESEARCH.md
- [x] Memory tab and plan redone: subtle palette, colour = memory space, 15 layouts in 2D and 3D (goal 7)
- [x] Fix the 3D memory views: one copy of three.js

## Log
- 2026-12-10: Project created in Mindbase.
- 2026-12-10: Scope agreed. Plan refined into 7 goals, including a big research phase and an AI code-quality goal.
- 2026-12-10: First git commit. Added token usage statistics (Settings → Token Usage, ~/.mindbase/usage.jsonl).
- 2026-12-10: Designer 1.4.0: comments pinned to elements and sent to Claude in one request, a deterministic Design check (anti-slop rules from the research), an "Avoid the AI look" list in the designer skill, and Swiss instead of warm editorial as the classic default.
- 2026-12-10: Memory research (agent memory and setup studies 2024–2026) saved in research/E-memory-and-agent-config.md and docs/MEMORY-RESEARCH.md. Memory tab and plan redone: a subtle palette where colour = memory space, 15 layouts (maps, networks, 3D, time, lists), the plan as roadmap, board and map. Fixed the 3D views, which two copies of three.js had broken.
- 2026-12-11: Account failover and plan handoff (spec 2026-12-11): extra Claude/Codex accounts with their own login folder, a fallback order in Settings, automatic switch at the limit with the conversation carried over (full or summary), waiting for the reset that survives a restart, per-account limits in Token Usage, and a new project's approved plan executed in a fresh chat.
- 2026-12-11: Provider model lists load in the form before saving; model roles named Main/Strong/Fast instead of Opus/Sonnet/Haiku; new "OpenAI-compatible API" provider kind with a built-in Anthropic↔OpenAI bridge (server/openai-bridge.mjs), so NVIDIA, Groq, DeepSeek etc. work without a proxy.
- 2026-12-11: Auto/Multi model routing, sectioned model menu, Swarm replaced by Multi, newest-first provider scan.
- 2026-12-12: Multi: when all lanes finish, the orchestrator summarizes their work in the Multi chat (plan card: summarizing → done).
