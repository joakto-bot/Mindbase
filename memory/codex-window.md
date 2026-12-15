---
title: Codex npm launcher opens a Windows console
type: problem
tags: [windows, cli, codex]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
With codex-cli 0.177.4, the npm launcher starts a second process without windowsHide. Apply windowsHide directly to the native executable for chat and status checks. See [[Windows CLI runs without visible terminal windows]].
