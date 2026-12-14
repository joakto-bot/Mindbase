---
title: Project tasks in Plan and background CLI interactions
type: decision
tags: [planning, cli, windows]
created: 2026-12-14
updated: 2026-12-14
source: ai
---

The user wants to save tasks while planning and avoid separate Windows console windows. Read-only providers cannot directly write PROJECT.md, so Mindbase accepts a turn-specific list of new tasks from the lead after success. This keeps code editing separate from planning and complements [[Account failover and plan handoff implemented (2026-12-11)]].

Account flows can require keyboard input. A private ConPTY lets the user respond from Models without a separate console. Browser login can still open.
