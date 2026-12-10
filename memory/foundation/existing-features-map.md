---
id: existing-features-map
title: Existing features map
type: knowledge
space: foundation
tags: [inventory, baseline]
status: active
importance: 4
source: claude
session: 742f6796-f1b3-4082-873d-1b31d3a328f5
created: "2026-12-10T09:55:21.346Z"
updated: "2026-12-10T09:55:21.346Z"
valid_from: 2026-12-10
---
State on 2026-12-10, before the roadmap work. The user's original goals were already partly built:

| Original goal | Where it already exists |
| --- | --- |
| Automatic plugins | Auto-pick, `server/autopick.mjs`: a fast model picks ≤8 library skills and ≤4 installed plugins per task |
| On/off plugins | per-project sets and presets (`server/catalog.mjs`, Settings → AI Plugins & Skills) |
| Persistent memory | `memory-engine/` (SQLite, BM25 + e5-small embeddings), `session_search`, USER.md, auto-capture (`server/autocapture.mjs`) |
| Good-looking interface | 10 interface styles; Designer extension with 5 page styles (`extensions/designer`) |
| Automated development | Plan, Loop, Deep Research and Swarm chat modes (`src/workbench/Workbench.jsx`), checkpoints, automations |
| Saving tokens | only partly: Auto-pick loads just the skills each task needs |

Other facts:
- The repo had **zero git commits** at the start.
- There are 8 `*.test.mjs` files; run them with `npm test`.
- Windows is the only tested platform.

## Relations
- part_of [[Foundation]]
- relates_to [[Scope and plan v1]]
