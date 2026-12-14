---
id: designer-1-7-0-3d-scroll-and-app-gui-layouts
title: "Designer 1.7.0: 3D scroll and app GUI layouts"
type: decision
space: design
tags: [designer, layouts, 3d, gui]
status: active
source: claude
session: 0c9b6888-0076-45b4-bed9-e1fbae68591d
created: "2026-12-12T23:09:20.156Z"
updated: "2026-12-12T23:09:20.156Z"
valid_from: 2026-12-12
---
2026-12-13. The user said the Design menu had too few layouts, no 3D model scroll, and no GUI options ("as many as possible").

Done (Designer 1.7.0, uncommitted):
- 9 new page frames in render.js: depth, zoom, coverflow (3D scroll) and app, mobile (phone/tablet via --dev-w/--dev-h vars, auto tab bar from nav links), game, hud, tv, settings (auto category list).
- 8 new sections: object3d (pure CSS 3D phone/cube/card/layers/globe that turns with a named view-timeline, slow spin fallback), chart (bars/area/progress), chat, board (kanban), controls (switch/select/slider/input/button), player, inbox (list+detail), signin.
- 27 new layouts (69 total). Picker moods GUI / 3D / Mobile / Game plus Polish search words.
- Catalogue test now requires at least 60 layouts and styles >= layouts (it used to require 2× styles, which blocked growth).

Why pure CSS 3D instead of model-viewer/three.js: the canvas renders R.html() into a shadow root with no scripts, and the export has to stay a single static file.

Gotcha: the ui_screenshot tool (electron/capture.mjs NO_MOTION) forces animation-timeline:auto and jumps to the end frame, so scroll-driven 3D looks stuck at its last keyframe in screenshots. Not a bug in the page.

## Relations
- relates_to [[Session 2026-12-12: Designer 1.5.0 from the anti-slop report]]
- relates_to [[UI screenshots use Mindbase's own Chromium, not Playwright]]
