---
id: embedded-mindbase-uses-vscodium-navigation
title: Embedded Mindbase uses VSCodium navigation
type: decision
space: general
tags: [vscodium, embedded-view, ui, chat]
status: active
importance: 4
confidence: medium
source: auto
session: 035e5d89-8296-486a-a1f3-5707d318836d
created: "2026-12-15T15:52:08.940Z"
updated: "2026-12-15T15:52:08.940Z"
valid_from: 2026-12-15
---
The embedded Mindbase view duplicated VSCodium's navigation and reduced available chat space. Keep VSCodium's native navigation and omit the embedded menu, activity bar, status bar and redundant Welcome tab. A regression test verifies that the chat view occupies the full available height.
