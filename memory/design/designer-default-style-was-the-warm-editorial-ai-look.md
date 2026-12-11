---
id: designer-default-style-was-the-warm-editorial-ai-look
title: Designer default style was the warm-editorial AI look
type: knowledge
space: design
tags: [designer, anti-slop, styles]
status: active
importance: 3
source: claude
session: 200166c4-c18b-4d89-84ed-ea5e5025bac1
created: "2026-12-10T17:14:33.884Z"
updated: "2026-12-10T17:14:33.884Z"
valid_from: 2026-12-10
---
Until 2026-12-10 every new Classic design started in the `editorial` style: cream `#f4f1ea`, a serif display face and an orange `#c2410c` accent. That is exactly the "warm editorial" cluster that the UI research names as the second wave of AI slop (what models produce when told not to look like AI).

Change: the classic layout's recommended styles now start with `swiss` (catalog-layouts.js), so the start screen defaults to Swiss. `R.DEFAULT_STYLE` stays `editorial` only as the fallback for old files without a preset, to keep their look.

The Design check (ui/review.js) flags the warm-editorial palette as an "idea" finding (japandi, editorial, community, terracotta, parallax-story match it). These styles stay available: choosing them on purpose is fine.

Part of [[Design quality]]. See [[Designer comments live in the design file]].

## Relations
- part_of [[Design quality]]
