---
id: auto-routing-breaks-the-prompt-cache
title: Auto routing breaks the prompt cache
type: problem
space: tech
tags: [tokens, caching, routing, goal-6]
status: active
importance: 4
confidence: likely
source: claude
session: 5a2157f1-6b4b-4a96-91da-9e196e4b05fb
created: "2026-12-13T06:27:39.874Z"
updated: "2026-12-13T06:27:52.872Z"
valid_from: 2026-12-13
---
Found by research E (2026-12-13, research/E-context-tokens-routing.md), not yet measured. Each model has its own prompt cache. Auto asks an orchestrator (Opus by default) before every message (server/sessions.mjs autoRoute, server/router.mjs orchestratorEntry), and a model change restarts the CLI with --resume, so the new model reads the whole history uncached. In coding agents ~98% of input tokens are cache reads, so lost cache costs more than any prompt trimming saves.

Proposed fix (backlog #6): route at task start and on a new task only, use a fast model for the routing call, give the router the switching cost; show cache hit ratio per chat in Token Usage. Verify with the benchmark ([[Benchmark suite design (goal 1)]]) before and after.

## Relations
- part_of [[Smart context]]
- relates_to [[Research A-E findings and feature backlog (2026-12-13)]]
- supersedes [[Auto model switching breaks the prompt cache]]
