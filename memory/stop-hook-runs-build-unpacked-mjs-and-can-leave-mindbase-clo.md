---
id: stop-hook-runs-build-unpacked-mjs-and-can-leave-mindbase-clo
title: Stop hook runs build-unpacked.mjs and can leave Mindbase closed
type: problem
space: general
tags: [mindbase, build, hook, windows, electron]
status: active
importance: 4
confidence: medium
source: auto
session: e60d4a78-5be0-4bb7-a788-96a064d232b7
created: "2026-12-11T15:54:40.815Z"
updated: "2026-12-11T15:54:40.815Z"
valid_from: 2026-12-11
supersedes: [build-unpacked.mjs spawned visible PowerShell windows]
---
The Stop hook in .claude/settings.local.json runs `node scripts/build-unpacked.mjs --background` after every Claude reply. If the code is newer than release/win-unpacked, the script rebuilds, force-kills Mindbase processes from win-unpacked (Stop-Process -Force), swaps the folder, and relaunches. Its spawnSync calls lack windowsHide, which causes the flashing cmd windows. If the folder swap fails (seen 2026-12-10 15:53: EBUSY on moving win-unpacked aside), the app stays closed and is not relaunched. Possible fixes, not yet applied: windowsHide, relaunch after a failed swap, skip closing when a chat session is open, or build only manually.

Reason for change: updated automatically from a later chat
