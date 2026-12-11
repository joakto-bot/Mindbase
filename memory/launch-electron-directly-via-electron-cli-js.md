---
id: launch-electron-directly-via-electron-cli-js
title: Launch Electron directly via electron/cli.js
type: knowledge
space: general
tags: [electron, testing, windows]
status: active
importance: 3
confidence: medium
source: auto
session: 4317b424-640a-46d3-a9d2-09aefa8b13aa
created: "2026-12-11T15:42:48.451Z"
updated: "2026-12-11T15:42:48.451Z"
valid_from: 2026-12-11
---
The Electron .bin shim script fails with exit code 127 on this machine. Start the app by running electron/cli.js directly with Node. Playwright cannot drive it here because Chrome is not installed at the default path.
