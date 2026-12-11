---
id: design-overlay-bug-pseudo-element-hypothesis-ruled-out
title: "Design overlay bug: pseudo-element hypothesis ruled out"
type: problem
space: general
tags: [mindbase, design, styles, open-bug]
status: active
importance: 2
confidence: medium
source: auto
session: 925c7e2b-dee1-4f68-affb-387d51ab2085
created: "2026-12-10T16:21:02.621Z"
updated: "2026-12-10T16:21:02.621Z"
valid_from: 2026-12-10
---
A report says a design covers the page on the "New design" screen. Rendering the `glass-aurora` and `cyberpunk` styles in Edge outside Mindbase showed the content fully visible, so their `::before`/`::after` overlays are not the cause. Remaining suspects are the shadow-root preview in `picker.js:265` and the `.drawer` panel, but neither has evidence yet. To reproduce, the user needs to share a screenshot, which screen it is, the style chosen, and any console error (F12).
