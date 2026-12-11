---
id: timeline-shaking-caused-by-scrollbar-toggle-loop-in-charts-j
title: Timeline shaking caused by scrollbar toggle loop in Charts.jsx
type: problem
space: general
tags: [timeline, charts, layout, scrollbar, resize-loop]
status: active
importance: 3
confidence: medium
source: auto
session: df75c79e-5919-4410-91b8-f788ad476132
created: "2026-12-11T15:33:01.275Z"
updated: "2026-12-11T15:33:01.275Z"
valid_from: 2026-12-11
---
The timeline chart in Mindbase shook because it was drawn exactly as tall as its container plus a few pixels of gap. That overflow showed a scrollbar, which narrowed the box, so the chart re-measured, the scrollbar disappeared, and the cycle repeated. The fix in src/components/viz/Charts.jsx:50 removes the extra gap and always reserves space for the scrollbar, so it cannot toggle. The trade-off is an empty strip on the right even when nothing scrolls. The fix compiles but has not been checked in the running app.
