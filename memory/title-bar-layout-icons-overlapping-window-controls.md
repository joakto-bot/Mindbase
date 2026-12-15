---
id: title-bar-layout-icons-overlapping-window-controls
title: Title bar layout icons overlapping window controls
type: problem
space: general
tags: [title-bar, layout, regression-testing]
status: active
importance: 3
confidence: medium
source: auto
session: 035e5d89-8296-486a-a1f3-5707d318836d
created: "2026-12-15T16:13:22.230Z"
updated: "2026-12-15T16:13:22.230Z"
valid_from: 2026-12-15
---
Layout icons overlapped the window controls because the regression test checked reserved width but ignored its position. The fix ensures a 10 px gap and tests actual icon positions.
