---
title: Verify the CLI in the installed Mindbase runtime
type: problem
tags: [windows, packaging, cli]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
The fix for [[Codex npm launcher opens a Windows console]] was missing from release/win-unpacked/resources/app/server/accounts.mjs. Two active CLI processes still had npm launcher parents. After syncing the module, Mindbase.exe with ELECTRON_RUN_AS_NODE=1 resolved the native executable and returned version 0.177.4. The running server caches imported modules until restart.
