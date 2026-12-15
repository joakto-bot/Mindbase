---
name: Mindbase
created: 2026-12-10
---
# Mindbase

## Main goal
Mindbase: a free desktop app (Windows) where you describe software and AI builds it: well-engineered code, a UI that doesn't look AI-made, with as much or as little hand-holding as you choose.

**Done when:** a new user installs Mindbase from a public GitHub release and finishes onboarding in under 10 minutes. In Autopilot, Mindbase builds all 3 benchmark projects, and each one passes its tests, lint and type checks, passes the code-review and "non-AI look" checklists, and uses at least 30% fewer tokens than the goal-1 baseline.

## Context
- For: developers and makers. Released free and public on GitHub, Windows first.
- Stack: VSCodium desktop workbench hosted by Electron, bundled Mindbase extension with React/Vite views, Node server, AI providers via CLI or API, SQLite + local embeddings for memory.
- Already built: chat modes (Plan, Loop, Deep Research), Auto and Multi model routing, Auto-pick of skills/plugins, per-project plugin sets, persistent memory, Designer, checkpoints, automations, VSCodium, GitHub sync (see README.md).
- Order of work: 1 → 2 → re-plan goals 3–7 from the research backlog → 3 → 4 → 5 → 6 → 7.
  - Measure first, so every change can be judged against numbers.
  - Research comes before building, so we build the best ideas, not just the first ones.

## Goals
- [~] Foundation and baseline
  - [x] First git commit and .gitignore; npm test in GitHub Actions (.github/workflows/test.yml: npm test + build on Windows; runs once the repo is on GitHub)
  - [x] Benchmark of 3 reference projects: landing page, CRUD web app, CLI/desktop tool (bench/projects: hidden acceptance tests + reference solutions)
  - [x] Benchmark script records tokens, time, success, picked skills/plugins, interventions (scripts/bench.mjs)
  - [x] Benchmark script records code quality: lint/type errors, coverage, review findings, duplication (+ npm audit, weak tests, ui_check, screenshot audit)
  - [ ] Baseline numbers saved in research/baseline.md
- [x] Big research: features and AI code quality
  - [x] A. Competitor features (Cursor, Windsurf, Cline/Roo, Aider, Devin, OpenHands, Copilot agent, Kiro, Lovable/Bolt/v0/Replit, Zed)
  - [x] B. Quality of AI-written code: typical failures and proven fixes
  - [x] C. Long autonomous runs: staying on track for hours
  - [x] D. Generated UI quality: why AI UIs look generic, how to make them distinctive (research/D-ui-quality-anti-slop.md, research/D-ui-quality-extra.md)
  - [x] E. Context, tokens and memory: caching, isolation, repo maps, model routing (research/E-memory-and-agent-config.md, research/E-context-tokens-routing.md)
  - [x] One report per topic with sources in research/
  - [x] research/feature-backlog.md ranked by impact × effort, mapped to goals
  - [x] Pick top items with the user and update goals 3–7 (top 15 of research/feature-backlog.md, 2026-12-13)
- [~] Autonomy levels: Pair / Supervised / Autopilot
  - [~] Level selector in the chat toolbar and per project, mapped to permission modes, gates, review and budget (#15)
  - [x] P2 Autopilot pipeline: spec → plan → implement → test → review → fix (built on Loop, Multi, checkpoints)
  - [x] Supervised: approval gates after spec/plan and each milestone
  - [~] Safety: token/time/iteration budgets, stop button, checkpoint per milestone, final report
  - [~] Run budgets: tokens, time, iterations, money; warning at 80%, graceful stop with a checkpoint (backlog #2)
  - [~] No-progress detector: same failing test 3×, no diff, repeated tool calls → stop, ask or switch model; max 3 fix attempts per gate (#7)
  - [~] Milestone checkpoints: named checkpoint + git commit per feature, roll back and retry once (#8)
  - [~] Always-ask list in Autopilot: destructive, outward-facing, secrets, paid actions, scope change (#9)
- [~] Code quality of what the AI writes
  - [~] Quality gates after every change: lint, type check, tests must pass
  - [~] Test-first by default in Autopilot; coverage and "tests really assert" checks
  - [x] P2 Reviewer agent with a checklist: correctness, security, duplication, over-engineering; file:line evidence, evidence filter, a different model than the writer (#10)
  - [ ] Project conventions file + repo map; live docs lookup against hallucinated APIs
  - [ ] Security and dependency scan before commit
  - [ ] New-dependency gate: package exists, age, downloads, typosquat distance; npm audit (#3)
  - [ ] Baseline ratchet (gate on "no new" failures) + regression gate (re-run finished features' tests) (#11)
  - [ ] axe-core accessibility audit inside ui_screenshot (#4)
- [~] Output that doesn't look AI-made (sites and apps)
  - [x] Anti-pattern checklist (generic gradients, emoji bullets, hero with three cards, filler copy…) (Designer: Design check; general builds: UI Quality ui_check, also a CI gate)
  - [x] Designer: comments pinned to elements, resolved by AI in one request
  - [x] Mandatory design-direction step before any UI code (UI Quality skill phase 1 + ui_direction; Designer exports DESIGN.md; enforce in Autopilot when it exists)
  - [x] Design-taste skill for web/app builds; more Designer styles (ui-quality skill; 97 Designer styles with AI-look marks; Compare 3 directions)
  - [x] Screenshot review loop against the checklist (ui_screenshot in Mindbase's own Chromium instead of Playwright, with an in-page audit)
  - [ ] State and form rules in the ui-quality skill, DESIGN.md and ui_check: loading, empty, error states; inline errors; input kept; no double submit (#5)
- [~] Smart context: plugins, tokens and memory
  - [ ] Measure and tune Auto-pick; "always on" / "never" toggles in the chat; A/B cap 3 vs 8 skills on labelled tasks (#13)
  - [x] Cost per turn and per task in the UI (Settings → Token Usage done); model routing per step (Auto picks a model per message, Multi per part)
  - [~] P1 Context trimming and prompt caching (task-aware memory brief and bridge cache accounting implemented, token savings unmeasured)
  - [~] P1 Sticky Auto routing and fast default router implemented. Measure incremental cache restart cost beyond observed fresh input (#6)
  - [x] Cache hit ratio per chat and a route log (pick + outcome) in Token Usage (#12)
  - [ ] Memory recall test set, less auto-capture noise, Autopilot lessons learned
  - [ ] Keep only changes that improve the benchmark
- [~] Public release
  - [ ] Check Anthropic's terms for a third-party app on the user's subscription and for account rotation; state the rule in the docs (#1)
  - [ ] Onboarding wizard: AI CLI + sign-in check, first project template
  - [ ] Starter preset for new projects: TypeScript strict, ESLint, a test runner (#14)
  - [~] App UI polish, auto-update, GitHub Releases (memory and plan views redone)
  - [ ] Docs and a Mindbase landing page built by Mindbase itself (dogfood)

## Tasks
- [x] Show image attachments above sent messages with enlargement and clipboard copy
- [x] Collapse Multi agents under their conversation in AI Chats
- [x] Active file context, selection actions and large text attachments in chat
- [x] Designer multi-page workflow, independent palettes and AI redesign
- [x] Allow project task additions in Plan and other project modes and run account CLIs in the background
- [x] Publish the GitHub overview, topics and user guide
- [x] Isolate chat drafts, protect pending sends and recover chat history after reconnect
- [x] Enforce Autopilot budgets after blocked turns and on resume
- [x] Restore Multi delegation for ChatGPT projects
- [x] Handle skill picker failures and keep Send now manual
- [x] Open multiple projects in independent desktop windows
- [x] P0 Fix benchmark measurements and preserve every run
- [x] P1 E2E tests and sessions.mjs decomposition alongside Smart context goals
- [x] P2 Resume, Checkpoint Timeline, optional Visual QA, duplicate-note archiving and diagnostics
- [x] Connect ChatGPT and show the full project model catalog
- [x] Agree on the scope and plan with AI
- [x] Goal 1: first commit (baseline)
- [x] Goal 1: CI for npm test (GitHub Actions)
- [x] Token usage statistics in Settings → Token Usage (goal 6)
- [x] Goal 1: spec the benchmark suite and its quality metrics (docs/superpowers/specs/2026-12-13-benchmark-suite-design.md; built: scripts/bench.mjs, bench-report.mjs, bench/)
- [x] Designer: design check, element comments, Swiss as the classic default (goal 5)
- [x] Goal 2: run Deep Research on topics A–E (in parallel)
- [x] Goal 2: research E (memory part) from the shared report → research/E-memory-and-agent-config.md, docs/MEMORY-RESEARCH.md
- [x] Memory tab and plan redone: subtle palette, colour = memory space, 15 layouts in 2D and 3D (goal 7)
- [x] Fix the 3D memory views: one copy of three.js
- [~] P0 Push to GitHub and verify CI (origin/main synced with joakto-bot/Mindbase, CI pending)
- [!] Goal 1: measure the baseline and write research/baseline.md. Stopped at the user's request. Do not start additional AI sessions in solo mode.
- [x] Goal 2: pick the top backlog items with the user and update goals 3–7

## Log
- 2026-12-15: Kept one native tab strip, closed right panels at startup and verified 23 px of caption clearance at four widths in Electron.
- 2026-12-15: Removed the Mindbase top menu and integrated Windows caption buttons into the VSCodium menu bar. Verified the reserved space and AI menu in Electron.
- 2026-12-15: Added Project, AI and Mindbase to the VSCodium menu bar and project actions to File. Verified opening AI Accounts and Models through the menu in Electron.
- 2026-12-15: Connected the native VSCodium sidebar and searchable picker to Mindbase commands and extension views. Verified Token Usage, project switching and native file opening in Electron.
- 2026-12-15: Removed duplicate navigation and the extra Welcome tab in the embedded desktop view. Added an Electron layout check.
- 2026-12-15: Added native VSCodium tools, chats and projects views. Built the Windows package and verified the activity bar and file contents against staged resources.
- 2026-12-15: Made VSCodium the desktop workbench, bundled the Mindbase panel and AI editor commands, and verified project switching and native file contents in Electron.
- 2026-12-15: Added image previews and copying to chat history while preserving file references for AI.
- 2026-12-14: Added Designer 1.8 multi-page editing, shared palettes and linked export. Verified a three-page AI trial at three widths in Electron.
- 2026-12-14: Nested Multi agents under their chats and kept agent titles searchable.
- 2026-12-14: Added project task saving across modes and moved CLI account operations into background jobs with optional in-app input.
- 2026-12-14: Updated GitHub About and topics, rewrote the README and moved the detailed guide to docs/GUIDE.md.
- 2026-12-14: Improved chat drafts, attachment handling, reconnect recovery and project switching. Build, 152 tests and Electron chat smoke checks passed.
- 2026-12-14: Fixed Autopilot budget checks after blocked turns and on resume. All 145 tests passed.
- 2026-12-14: Trimmed startup memory, fixed Windows BOM parsing and Polish context recall. Full benchmark savings still unmeasured.
- 2026-12-14: Restored normal queuing for progress questions. Only Send now promotes a queued message.
- 2026-12-14: Stopped repeated failed skill picks, hid raw CLI errors and prioritized short progress questions in ordinary chats.
- 2026-12-14: Verified all nine visible Codex models in the running server after adding seven missing IDs. Desktop rebuild queued for idle.
- 2026-12-14: Updated Codex workspace permissions and ChatGPT routing for Auto and memory capture. Stopped the benchmark before the first result.
- 2026-12-14: Added Supervised approvals, writer budgets, named attempt snapshots and no-progress pauses. Verified via isolated API and Vite build.
- 2026-12-14: P2 Autopilot and three repair attempts, independent diff review, Resume, timeline, Visual QA, task-based memory recall, duplicate archiving and diagnostics. Tested with simulated AI.
- 2026-12-14: P1 cache accounting, sticky Auto, per-chat telemetry, prompt extraction and isolated API test.
- 2026-12-14: P0 isolated benchmark batches, protected reports, expanded metrics and updated Windows CI. No Git remote configured.
- 2026-12-14: Improved ChatGPT sign-in, read visible models per Codex account and removed the project picker limit.
- 2026-12-10: Project created in Mindbase.
- 2026-12-10: Scope agreed. Plan refined into 7 goals, including a big research phase and an AI code-quality goal.
- 2026-12-10: First git commit. Added token usage statistics (Settings → Token Usage, ~/.mindbase/usage.jsonl).
- 2026-12-10: Designer 1.4.0: comments pinned to elements and sent to AI in one request, a deterministic Design check (anti-slop rules from the research), an "Avoid the AI look" list in the designer skill, and Swiss instead of warm editorial as the classic default.
- 2026-12-10: Memory research (agent memory and setup studies 2024–2026) saved in research/E-memory-and-agent-config.md and docs/MEMORY-RESEARCH.md. Memory tab and plan redone: a subtle palette where colour = memory space, 15 layouts (maps, networks, 3D, time, lists), the plan as roadmap, board and map. Fixed the 3D views, which two copies of three.js had broken.
- 2026-12-11: Account failover and plan handoff (spec 2026-12-11): extra AI accounts with their own login folder, a fallback order in Settings, automatic switch at the limit with the conversation carried over (full or summary), waiting for the reset that survives a restart, per-account limits in Token Usage, and a new project's approved plan executed in a fresh chat.
- 2026-12-11: Provider model lists load in the form before saving; model roles named Main/Strong/Fast instead of Opus/Sonnet/Haiku; new "OpenAI-compatible API" provider kind with a built-in Anthropic↔OpenAI bridge (server/openai-bridge.mjs), so NVIDIA, Groq, DeepSeek etc. work without a proxy.
- 2026-12-11: Auto/Multi model routing, sectioned model menu, Swarm replaced by Multi, newest-first provider scan.
- 2026-12-12: Multi: when all lanes finish, the orchestrator summarizes their work in the Multi chat (plan card: summarizing → done).
- 2026-12-12: Designer 1.5.0 from the anti-slop report: AI-look marks on 12 styles, 6 new styles, contrast and 6 new design-check rules, varied reveals and focus outlines, Compare 3 directions, DESIGN.md export.
- 2026-12-12: UI Quality extension: ui-quality skill (direction → build → check), MCP tools ui_direction / ui_check / ui_screenshot (offscreen Chromium capture with overflow, contrast, font, tap-target and console audit), ui-check.mjs as a CI gate; extensions can now ship MCP servers.
- 2026-12-12: Designer 1.6.0: "Make it ideal" checklist in the Designer side bar (real content, own look, Design check, browser screenshots, DESIGN.md, export; per-step buttons and Do all steps with AI), progress per design in the list, headless export.mjs for the AI screenshot loop, extensions can turn on another extension (project.useExtension).
- 2026-12-12: Designer 1.6.2: side bar keeps only Start design; styles/layouts/search live on the editor start screen (no duplicate).
- 2026-12-13: Designer 1.7.0: 27 new layouts (69 total): 3D scroll (phone/card/cube/globe/layers object, depth, zoom, 3D carousel) and app GUIs (desktop window, mail, chat, kanban, player, mobile, tablet, settings, game menu, HUD, TV, sign-in, analytics, retro OS, TUI); 8 new sections; GUI/3D/Mobile/Game filters.
- 2026-12-13: Multi rebuilt as a normal lead agent (orchestrator model) with an agents MCP server (agent_models/start/wait/send/stop): sub-agents are chats on any project model; an idle lead gets their reports as a new message; Settings > Models: sub-agents can start sub-agents (No / 1 / 2 levels) and how many run at once.
- 2026-12-13: CI workflow (npm test + build on Windows). Benchmark suite spec and build: 3 projects (landing, crud, cli) with hidden acceptance tests and reference solutions, scripts/bench.mjs runner (cost, time, success, picks, interventions, lint, types, coverage, review, duplication, audit, UI look), bench-report.mjs. Research A–E reports (5 parallel sub-agents) and research/feature-backlog.md.
- 2026-12-14: Local verification passed 140 tests, 19 benchmark checks with metrics enabled and the production build. GitHub destination and subscription approval pending.
- 2026-12-14: Added separate project windows sharing one server. Verified the production build and a three-window Electron smoke test.
- 2026-12-14: Enabled Codex leads in Multi and fixed Windows npm shim detection. All 143 tests passed.
- 2026-12-14: Unified assistant labels as AI across Designer, the workbench, notifications and user guides.
- 2026-12-14: Fixed Codex chat context usage and window percentage. Verified with a local rollout, 155 tests and production build.
- 2026-12-14: Fixed local Markdown image previews in live and saved chat replies. Verified the logo PNG through the project server.
- 2026-12-14: Applied the selected purple Layers logo to Mindbase, Windows icons, embedded editor and GitHub README.
- 2026-12-14: Rewrote the project description around shared Markdown memory across AI models and checked GitHub contributor attribution.
- 2026-12-14: Added removable active file context, selection actions and large text paste attachments. All 161 tests passed.
- 2026-12-14: Compared 12 GitHub repositories and added the validated github-repo skill to the Mindbase library.
- 2026-12-14: Restricted Multi leads, agents, retries and tool selection to configured project models. All 162 tests passed.
- 2026-12-14: Upgraded github-repo to v2 for repository creation and tested its README checker on Mindbase and a broken fixture.
