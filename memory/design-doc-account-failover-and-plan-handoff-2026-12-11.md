---
id: design-doc-account-failover-and-plan-handoff-2026-12-11
title: "Design doc: account failover and plan handoff (2026-12-11)"
type: decision
space: general
tags: [account-failover, design, handoff, settings]
status: outdated
importance: 4
confidence: medium
source: auto
session: 29a274bc-eb98-454b-92ff-b6452ec392ad
created: "2026-12-11T10:42:08.271Z"
updated: "2026-12-11T10:56:10.589Z"
valid_from: 2026-12-11
valid_to: 2026-12-11
supersedes: ["Proposed: account fallback queue with wait-for-limit-reset"]
superseded_by: Account failover and plan handoff implemented (2026-12-11)
---
A written design lives at docs/superpowers/specs/2026-12-11-account-failover-and-plan-handoff-design.md. It is not committed and still needs the user's approval. Failover is temporary: between turns, once usage reaches 95% (configurable), the chat moves to the next account, and it returns to the main account at the next turn after that account's limit resets. Quick chat and background tasks (Auto-pick, auto-notes) follow the account the chat is currently on. When the reset time is unknown, retries run after 30 min, then 60 min, then every 2 h. Plan-then-fresh-session works only when planning runs on Claude. Adding a second account for the same app shows a one-sentence ToS warning and does not block. The context handoff setting (full conversation vs. summary) defaults to full conversation. Open: a second login per app is confirmed only for Claude and Codex, not yet for Gemini, Copilot, or Qwen.

Reason for change: updated automatically from a later chat
