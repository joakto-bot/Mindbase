---
id: claude-plugins-installed-globally-disabled-per-project
title: "Claude plugins installed globally, disabled per project"
type: decision
space: general
tags: [plugins, claude-code, agent-reach, setup]
status: active
importance: 3
confidence: medium
source: auto
session: f9d26fc8-2158-44c3-8086-bd10779f2e77
created: "2026-12-13T01:27:59.637Z"
updated: "2026-12-13T01:27:59.637Z"
valid_from: 2026-12-13
---
Installed 16 Claude Code plugins via the Claude CLI, all disabled by default like the existing plugins, so each project enables its own in Mindbase. Agent Reach is a Python CLI plus a skill, not a Claude plugin; it was installed with uv in safe mode, and its setup also copied the skill into Codex, Copilot and Hermes. The "unslop" name covers several projects, and the UI variant was chosen because it fits Mindbase. The installed plugins have not been exercised yet.
