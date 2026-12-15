---
id: codex-native-batch-file-reading
title: Codex native batch file reading
type: decision
space: general
tags: [codex, file-access, performance]
status: active
importance: 3
confidence: medium
source: auto
session: 282a78a3-8ee5-451b-906f-a07005694b0c
created: "2026-12-15T17:56:58.716Z"
updated: "2026-12-15T17:56:58.716Z"
valid_from: 2026-12-15
---
Mindbase added native file reading to Codex to avoid PowerShell startup overhead. Codex can read up to eight files at once or retrieve selected line ranges. Other models receive instructions to prefer native file tools.
