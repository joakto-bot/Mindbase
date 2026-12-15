---
id: startup-double-load-and-white-flash-fixed
title: Startup double load and white flash fixed
type: problem
space: general
tags: [startup, theme, window-management]
status: active
importance: 4
confidence: medium
source: auto
session: 973e4536-6ab0-49a0-9488-a6423f7e4e87
created: "2026-12-15T18:07:34.233Z"
updated: "2026-12-15T18:07:34.233Z"
valid_from: 2026-12-15
---
Mindbase initially opened an empty editor, then restored the last project and reloaded the window. Resolve the last project before the first load and apply the saved theme before the first paint to prevent a white flash. Launching again from a shortcut focuses the existing window, while the explicit New Window command still creates another window.
