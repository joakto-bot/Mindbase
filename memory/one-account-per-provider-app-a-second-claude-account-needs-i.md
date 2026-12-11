---
id: one-account-per-provider-app-a-second-claude-account-needs-i
title: "One account per provider app; a second Claude account needs its own config dir"
type: knowledge
space: general
tags: [mindbase, providers, claude-cli, prompt-cache]
status: active
importance: 3
confidence: medium
source: auto
session: 29a274bc-eb98-454b-92ff-b6452ec392ad
created: "2026-12-11T10:30:56.140Z"
updated: "2026-12-11T10:30:56.140Z"
valid_from: 2026-12-11
---
Each app (Claude, Codex, etc.) can have only one account configured, set up in server/providers.mjs:63. A second Claude account would need its own CLAUDE_CONFIG_DIR. Plugins and skills from ~/.claude must be linked into that directory, or the second account won't see them. Prompt cache belongs to an account, so the first turn on a new account reads the full context without cache.
