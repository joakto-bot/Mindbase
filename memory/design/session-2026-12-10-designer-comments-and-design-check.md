---
id: session-2026-12-10-designer-comments-and-design-check
title: "Session 2026-12-10: Designer comments and design check"
type: session
space: design
tags: [session, designer]
status: active
importance: 3
source: claude
session: 200166c4-c18b-4d89-84ed-ea5e5025bac1
created: "2026-12-10T17:14:59.072Z"
updated: "2026-12-10T17:14:59.072Z"
valid_from: 2026-12-10
---
The user shared a research report on AI-made UIs ("AI slop") and asked to improve our design and to add comments on individual elements that Claude then fixes.

**Done (Designer 1.4.0)**
- Comment mode (toolbar or C): click any text, image or section to pin a note; numbered pins on the canvas; a Comments panel with edit/resolve/delete; "Send N comments to Claude" in one chat request; Claude resolves each with a reply shown on the pin. See [[Designer comments live in the design file]].
- Design check (ui/review.js): deterministic anti-slop rules, findings pinnable as comments. Tests in scripts/designer-review.test.mjs; npm test 60/60 green.
- designer skill: content-first steps, "Avoid the AI look" list (first and second wave), comment protocol. Ask Claude and Design mode prompts use the same rules.
- Classic layout now starts in Swiss, see [[Designer default style was the warm-editorial AI look]].
- Digest of the report saved as research/D-ui-quality-anti-slop.md.

**Learned**
- The default `editorial` style was itself the second-wave slop palette.
- Playwright MCP has no Chrome here; the project's Electron with offscreen rendering works as a test driver, see [[Testing Designer UI with the project's Electron]].

**Next**
- Not yet tried by the user inside the real Mindbase app (only the harness). Check the round trip with a real Claude turn.
- Goal 5: DESIGN.md direction step and a screenshot review loop for general web/app builds; consider Impeccable `detect` as a CI gate.

Part of [[Design quality]].

## Relations
- part_of [[Design quality]]
