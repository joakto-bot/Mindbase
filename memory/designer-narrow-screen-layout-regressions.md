---
id: designer-narrow-screen-layout-regressions
title: Designer narrow-screen layout regressions
type: problem
space: general
tags: [designer, responsive, electron, testing]
status: active
importance: 3
confidence: medium
source: auto
session: 6b3e7819-15a9-45d7-bcdd-2f06fb5c7a88
created: "2026-12-15T19:33:47.841Z"
updated: "2026-12-15T19:33:47.841Z"
valid_from: 2026-12-15
---
At 360px wide, page tabs lost most of their space and style comparison squeezed three previews into one screen. Fixed narrow-screen navigation, long page names and comparison previews. Added regression checks and verified the UI in Electron at 360px and 1300px.
