---
id: unpacked-build-waits-until-no-chat-is-running
title: Unpacked build waits until no chat is running
type: decision
space: general
status: active
source: claude
session: 84d5278e-d7bb-4662-9ebd-1c93f04e06e4
created: "2026-12-11T16:05:46.503Z"
updated: "2026-12-11T16:05:46.503Z"
valid_from: 2026-12-11
---
Asked by the user 2026-12-11: chats must not rebuild/restart the app while other agents are working, because the restart killed them. Done: scripts/build-unpacked.mjs now calls waitForIdle() before building and again before closing the app. It polls GET /api/state (field running = sessions in running/permission status) until 0 twice in a row, up to 6 h; the lock stays held meanwhile so other Stop hooks skip. The server writes ~/.mindbase/server.json {port,pid} at start so the script finds the port (fallback 4317). `--now` skips the wait. Rejected: skipping the build when busy (nobody would build later). Related: [[Stop hook runs build-unpacked.mjs and can leave Mindbase closed]]. Note: a chat waiting on a permission prompt counts as running and delays the build.

## Relations
- part_of [[Stop hook runs build-unpacked.mjs and can leave Mindbase closed]]
