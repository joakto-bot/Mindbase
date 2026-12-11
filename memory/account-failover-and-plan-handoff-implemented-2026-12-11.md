---
id: account-failover-and-plan-handoff-implemented-2026-12-11
title: Account failover and plan handoff implemented (2026-12-11)
type: decision
space: general
tags: [failover, accounts, limits, plan-handoff]
status: active
importance: 4
source: claude
session: 86768e44-944f-4ab7-8542-71c238699d45
created: "2026-12-11T10:56:10.554Z"
updated: "2026-12-11T10:56:10.554Z"
valid_from: 2026-12-11
supersedes: ["Design doc: account failover and plan handoff (2026-12-11)"]
---
Implemented from docs/superpowers/specs/2026-12-11-account-failover-and-plan-handoff-design.md (see its "Builder notes").

- Logic lives in server/failover.mjs: LIMIT_PATTERNS table, parseReset, per-account limit state (providers-meta.json "limits"), pickEntry (the chat's own model first, then settings failover.queue), wakeTime, and copying a Claude session file between config dirs. Tests: server/failover.test.mjs.
- Extra accounts are possible only for Claude Code (CLAUDE_CONFIG_DIR) and Codex (CODEX_HOME). Their ids look like subscription-2 and their login folders are ~/.mindbase/accounts/<id>. A Claude folder gets junctions to ~/.claude plugins, skills, agents and commands.
- In sessions.mjs: chooseAccount runs before each turn, failoverAfterLimit runs on a limit result, synthetic message or stderr, and startWaiting/resumeWaiting handle waits (status 'waiting', re-armed by startFailover on server start). s.home holds the chat's own model while a fallback answers.
- Plan handoff: the kickoff chat has planKickoff. Approving ExitPlanMode answers deny with an "approved, only save the plan" message plus set_permission_mode. After that turn, handoffPlan opens "Execute plan" and the server broadcasts openChat.
- Not verified live: a real limit hit, and the handoff in the running app.

Why Codex conversations are not moved between accounts: whether `codex resume` can find a session in another CODEX_HOME is unverified, so a second Codex account gets the transcript as text.

Reason for change: The user approved the spec by asking to execute it; it is now implemented.
