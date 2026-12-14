---
title: Independent project windows
type: decision
tags: [electron, projects]
created: 2026-12-14
updated: 2026-12-14
source: ai
---

The user wants VS Code-style parallel work on different projects. Keep one Electron main process so the scheduler and chat gateway run once. Each window keeps its project in the URL because shared local storage alone would reopen the most recently selected project in every reloaded window. See [[Testing Designer UI with the project's Electron]].
