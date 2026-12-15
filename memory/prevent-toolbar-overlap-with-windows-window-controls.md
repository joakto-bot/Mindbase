---
id: prevent-toolbar-overlap-with-windows-window-controls
title: Prevent toolbar overlap with Windows window controls
type: problem
space: general
tags: [electron, toolbar, windows, ui-testing]
status: active
importance: 3
confidence: medium
source: auto
session: 035e5d89-8296-486a-a1f3-5707d318836d
created: "2026-12-15T16:16:47.537Z"
updated: "2026-12-15T16:16:47.537Z"
valid_from: 2026-12-15
---
Mindbase toolbar icons overlapped the Windows window controls. Reserving dedicated space for the controls fixed the overlap, with a 17 px gap verified at four window widths. Electron briefly reports stale layout dimensions during resizing, so wait for the layout to stabilize before measuring.
