---
id: session-2026-12-12-ui-quality-extension-goal-5-for-general-b
title: "Session 2026-12-12: UI Quality extension (goal 5 for general builds)"
type: session
space: design
tags: [session, ui-quality]
status: active
source: claude
session: c3178591-699b-4872-a90f-5239b26e4923
created: "2026-12-12T15:28:15.190Z"
updated: "2026-12-12T15:28:15.190Z"
valid_from: 2026-12-12
---
After Designer 1.5.0 the user said "do all of it": finish goal 5 for web/app builds outside the Designer.

**Done (uncommitted)**
- New bundled extension extensions/ui-quality: skill `ui-quality` (direction → build → check, style map, AI-look list, DESIGN.template.md), checker `ui-check.mjs` (module + CLI, CI gate), MCP server `ui-mcp.mjs` with ui_direction / ui_check / ui_screenshot, chat mode Build UI, three commands. Added to the Website and Large project presets.
- Server: extensions may declare `mcpServers`; sessions.mjs starts them and auto-allows those with autoAllow; /api/ui/shot + server/uishot.mjs; MINDBASE_URL env; electron/capture.mjs passed to startServer as `capture`.
- Tests: scripts/ui-check.test.mjs (rules, CLI, MCP smoke), server/uishot.test.mjs (targets, widths, manifest validation). npm test 113/113. End-to-end capture verified in Electron. See [[UI screenshots use Mindbase's own Chromium, not Playwright]].

**Next**
- Try it in the real app after the unpacked rebuild (turn UI Quality on in a project, run Build UI).
- Autopilot (goal 3) should require phase 1 and phase 3 for UI work.
- Maybe a Designer button that screenshots its exported page through the same tool.

Part of [[Design quality]].

## Relations
- part_of [[Design quality]]
