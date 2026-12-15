---
title: Desktop first paint
type: problem
tags: [startup, electron, theme]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
Restoring the project from renderer storage opened an empty workspace before navigating to the folder. Resolve it in Electron before navigation. Windows can show a maximized window early, so wait for the themed view before maximizing. During concurrent packaging the 12 second fallback fired before the view was ready. The 45 second fallback leaves room for slow starts. See [[Show AI chat on desktop startup]].
