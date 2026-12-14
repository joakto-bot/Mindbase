---
id: auto-and-multi-model-routing-implemented-2026-12-11
title: Auto and Multi model routing implemented (2026-12-11)
type: decision
space: product
tags: [model-routing, chat, auto, multi, orchestrator]
status: outdated
importance: 4
source: claude
session: e6d4a366-a818-4fe5-bbab-4fb762c0e66e
created: "2026-12-11T20:33:18.814Z"
updated: "2026-12-12T23:25:32.869Z"
valid_from: 2026-12-11
valid_to: 2026-12-12
supersedes: [Auto and Multi model routing design (2026-12-11)]
superseded_by: Multi is a lead agent with sub-agents (2026-12-13)
---
Built 2026-12-11 from docs/superpowers/specs/2026-12-11-auto-multi-models-design.md, branch feat/auto-multi-models. Part of [[Smart context]].

Decisions:
- The routing choice is stored as `options.route = 'auto' | 'multi' | null`, never as a sentinel model id, because failover (`chooseAccount`) and `processEnv` read `options.model`. A failover switch keeps the route.
- The orchestrator is a setting, `models.orchestrator` (Settings > Models, top panel). `null` = strongest available: Opus on the Claude subscription, else the first project model. It is called once per Auto message and once per Multi task; its usage is logged with source `router` and the orchestrator's provider.
- Auto and Multi only ever pick from `project.config.models`. A bad answer or a failed call adds a warn note in the chat and the turn runs on the current model (or the project default if the current one is not a project model).
- A model picked from the "Auto →" line answers only the next message (`options.autoOnce`); a model picked in the composer's menu leaves Auto.
- Multi replaced the Swarm mode. The orchestrator splits the task into 2–8 parts, shown as a plan card in the parent chat (edit task and model per part). Not YOLO: Run/Cancel. YOLO: starts at once. Each part becomes a lane chat (`s.group`, `s.lane`, `s.parent`). With one project model there is no orchestrator call. An empty Multi message uses the open PROJECT.md tasks.
- Plan card status changes are appended to the transcript as a new line with the same item id; `getTranscript` and the UI keep the latest version.
- Provider scan lists newest models first (`sortNewest`), with a per-provider Rescan button. Codex/Gemini/Copilot/Qwen have no model API; their lists are hard-coded, with "default" first.
- The skills auto-pick pill is now labelled "Skills" so it does not clash with the model menu's "Auto".

Rejected: a sentinel model id for Auto (breaks failover), worktrees and a merge step for Multi (too big for v1), subagents in one Claude session (cannot use a different provider per part).

Not checked live: Run starting lanes and YOLO auto-start (each needs a signed-in AI turn).

Reason for change: The design was built on branch feat/auto-multi-models; the note now records what was built and the decisions taken while building.
- part_of [[Smart context]]
