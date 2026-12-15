---
id: codex-context-usage-counter
title: Codex context usage counter
type: problem
space: general
tags: [codex, context-window, token-usage]
status: active
importance: 4
confidence: medium
source: auto
session: d4da7d37-8d12-48f5-ba32-721a20831c07
created: "2026-12-15T14:01:59.717Z"
updated: "2026-12-15T14:01:59.717Z"
valid_from: 2026-12-15
---
Mindbase incorrectly calculated context usage by summing tokens across Codex calls and dividing by a fixed 200,000-token limit. The fix uses the latest token usage and actual model context window reported in the local Codex session log. Cumulative usage does not represent current context occupancy.
