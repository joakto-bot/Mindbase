---
id: claude-cli-result-usage-semantics
title: Claude CLI result usage semantics
type: knowledge
space: context
tags: [tokens, cli, usage, cost]
status: active
importance: 4
confidence: certain
source: claude
session: 742f6796-f1b3-4082-873d-1b31d3a328f5
created: "2026-12-10T12:12:50.772Z"
updated: "2026-12-10T12:12:50.772Z"
valid_from: 2026-12-10
---
This was checked on 2026-12-10 against a live two-turn `claude -p --input-format stream-json` process.

The `result` event has three usage fields, and they count different things:
- `usage` covers **only the last turn**.
- `modelUsage` (per model: inputTokens, outputTokens, cacheReadInputTokens, cacheCreationInputTokens, costUSD) is a **running total for the whole process**.
- `total_cost_usd` is also a **running total for the whole process**.

To get one chat turn, subtract the previous `modelUsage` snapshot of the same process. When the process restarts, reset the snapshot. `server/usage.mjs` `turnModels()` does this, and `sessions.mjs` stores `s.modelSnap`.

One-shot `--output-format json` calls are a single run, so their `modelUsage` is the whole cost of the call.

What the dollars mean on the Claude subscription: `costUSD` is the price the same work would have at **API list prices** (`costBasis: "list"`). The user is **not billed** per token. What really limits them is the plan's 5-hour and weekly windows (`rate_limit_event`).

The Token Usage page in Settings is built on this; see [[Smart context]].

## Relations
- part_of [[Smart context]]
