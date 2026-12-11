---
id: auto-and-multi-model-routing-design-2026-12-11
title: Auto and Multi model routing design (2026-12-11)
type: decision
space: product
status: outdated
importance: 4
source: claude
session: 166bba99-8361-4a68-8707-0f4d27d5bb03
created: "2026-12-11T16:03:44.271Z"
updated: "2026-12-11T20:33:18.871Z"
valid_from: 2026-12-11
valid_to: 2026-12-11
superseded_by: Auto and Multi model routing implemented (2026-12-11)
---
Agreed with the user on 2026-12-11. Spec: docs/superpowers/specs/2026-12-11-auto-multi-models-design.md. Plan: docs/superpowers/plans/2026-12-11-auto-multi-models.md. To be built in a fresh session, natively, not yet built.

- The chat model menu puts Auto and Multi at the top, then the project's models in provider sections.
- **Auto:** an orchestrator picks one project model for every message.
- **Multi:** the orchestrator splits the task into 2–8 parallel lanes, each with its own model. Without YOLO the user confirms a plan card first. With YOLO the lanes start right away and show up as a group in the chats list. Multi replaces the Swarm mode, which is removed.
- **Orchestrator:** the strongest available model by default (the user chose this over the cheapest), or any model set in Settings > Models.
- **Storage:** the choice lives in `options.route`, not as a sentinel model id, because failover rewrites `options.model`.
- "Newest models" means the provider scan when picking project models: newest first, with a Rescan button. CLI accounts get updated built-in lists.

Rejected: worktrees with automatic merging (too big), subagents in one session (can't give each part its own provider), and a remote models.json.

## Relations
- part_of [[Smart context]]
- relates_to [[Idea: Auto model routing in chat]]
