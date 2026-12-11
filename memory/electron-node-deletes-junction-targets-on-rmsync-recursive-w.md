---
id: electron-node-deletes-junction-targets-on-rmsync-recursive-w
title: Electron Node deletes junction targets on rmSync recursive (Windows)
type: problem
space: general
tags: [electron, windows, junction, rmSync, skillpack]
status: active
importance: 4
confidence: medium
source: auto
session: 4317b424-640a-46d3-a9d2-09aefa8b13aa
created: "2026-12-11T15:42:48.408Z"
updated: "2026-12-11T15:42:48.408Z"
valid_from: 2026-12-11
---
On Windows, the Node runtime bundled with Electron 24.23 follows directory junctions in rmSync({recursive: true}) and deletes the contents of the junction target. Node 26 does not. This broke Designer and Review & Status when SKILL.md files in the extension and library junctions were deleted at every chat start. Fix in server/catalog.mjs: unlink junctions with unlinkSync before rmSync. The same rmSync pattern remains in server/files.mjs:105 and is still unfixed.
