---
id: two-three-js-copies-broke-the-3d-memory-views
title: Two three.js copies broke the 3D memory views
type: problem
space: tech
tags: [3d, three.js, dependencies, memory-tab, solved]
status: active
importance: 3
confidence: certain
source: claude
session: 1875f8cc-e37f-49b4-bf50-bb81024de437
created: "2026-12-11T05:47:45.326Z"
updated: "2026-12-11T05:47:45.326Z"
valid_from: 2026-12-11
---
Found and fixed on 2026-12-10.

Symptom: every 3D memory layout (Space, Cone tree, Galaxy, Globe) drew nothing. The console showed "WARNING: Multiple instances of Three.js being imported" and then "Uncaught TypeError: object.intersectsFrustum is not a function" on every frame. The packaged app (release/win-unpacked) had the same error, so it was older than the memory view redesign.

Cause: package.json pinned `three` at ^0.170.0. 3d-force-graph 1.80 (used by react-force-graph-3d) needs three >=0.179, so npm gave it its own nested copy (0.187) while three-forcegraph and three-render-objects used the top-level 0.170. The renderer from one copy received scene objects from the other and called a method the older objects do not have.

Fix: raise the devDependency to `three ^0.187.0`. npm then dedupes to one copy (`npm ls three` shows 0.187.0 everywhere, the nested folder is gone from package-lock.json). Restart Vite with `--force`, because its pre-bundled dependency cache keeps the old copy. Side effect: the Space3D chunk shrank from 1,511 kB to 1,390 kB.

Rule: after any update of react-force-graph-3d, check `npm ls three` and keep the project's `three` inside the range 3d-force-graph asks for. The header comment in src/components/viz/Space3D.jsx says the same.

## Relations
- relates_to [[Memory and plan views: colour is the memory space]] found while testing the new 3D layouts
