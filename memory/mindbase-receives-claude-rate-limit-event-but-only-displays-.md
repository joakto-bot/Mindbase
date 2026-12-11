---
id: mindbase-receives-claude-rate-limit-event-but-only-displays-
title: Mindbase receives Claude rate_limit_event but only displays it
type: knowledge
space: general
tags: [mindbase, claude-cli, rate-limit, sessions]
status: active
importance: 3
confidence: medium
source: auto
session: 29a274bc-eb98-454b-92ff-b6452ec392ad
created: "2026-12-11T10:30:56.062Z"
updated: "2026-12-11T10:30:56.062Z"
valid_from: 2026-12-11
---
The Claude CLI sends a rate_limit_event with usage data during a session. Mindbase receives it in server/sessions.mjs:433 but only shows it in the UI. Because the event arrives before a turn is cut off, a provider switch could happen between turns instead of in the middle of one. Nothing switches yet.
