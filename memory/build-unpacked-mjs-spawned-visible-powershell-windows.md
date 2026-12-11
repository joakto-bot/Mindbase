---
id: build-unpacked-mjs-spawned-visible-powershell-windows
title: build-unpacked.mjs spawned visible PowerShell windows
type: problem
space: general
tags: [build, windows, powershell, scripts/build-unpacked.mjs]
status: outdated
importance: 3
confidence: medium
source: auto
session: 78b9326d-33cc-4d12-87b9-3a4508640f4a
created: "2026-12-11T11:00:14.781Z"
updated: "2026-12-11T15:54:40.852Z"
valid_from: 2026-12-11
valid_to: 2026-12-11
superseded_by: Stop hook runs build-unpacked.mjs and can leave Mindbase closed
---
The build script scripts/build-unpacked.mjs closes a running Mindbase from release/win-unpacked before rebuilding. It polled with one visible PowerShell process per check and one per 0.5 s sleep, so roughly 48 windows flashed on screen per build. The fix hides the PowerShell window for the check and kill steps, and moves all waiting into Node so no extra process starts. The server already launches its child processes with hidden windows, so only the build script had this problem. A full build was not run during the fix because it would close an open Mindbase.
