---
id: ui-screenshots-use-mindbase-s-own-chromium-not-playwright
title: "UI screenshots use Mindbase's own Chromium, not Playwright"
type: decision
space: design
tags: [ui-quality, screenshots, electron, mcp]
status: active
importance: 3
source: claude
session: c3178591-699b-4872-a90f-5239b26e4923
created: "2026-12-12T15:28:10.196Z"
updated: "2026-12-12T15:28:10.196Z"
valid_from: 2026-12-12
---
Decided 2026-12-12 while building the UI Quality extension (goal 5 screenshot loop).

- `ui_screenshot` (MCP tool in extensions/ui-quality/tools/ui-mcp.mjs) POSTs to `/api/ui/shot`; server/uishot.mjs validates the target and electron/capture.mjs renders it in an offscreen, sandboxed BrowserWindow with an in-memory session, then runs an in-page audit (overflow, contrast over solid backgrounds, fonts, tap targets, alt, same animation, console errors, failed requests).
- Why not Playwright: it needs a separate Chrome download (the Playwright MCP already fails on this machine because Chrome is missing) and is not shipped to users. Electron's Chromium is always there.
- Targets: only localhost / 127.0.0.1 / [::1] URLs (never Mindbase's own port) or .html files inside a registered project. The capture session's file: handler serves files only from that project folder, so the tool is safe to auto-allow.
- Plain `npm run server` has no capture hook: the tool answers that it needs the desktop app.
- Extensions can now declare `mcpServers` (script + autoAllow); sessions.mjs starts them like the memory engine with MINDBASE_URL. See docs/EXTENSIONS.md.

Gotchas found: a non-default Electron session cannot load file: URLs until you `protocol.handle('file')` on it (isProtocolHandled('file') returns true anyway); and an Electron test script quits when its last window closes, which looks like a failing second capture: add `app.on('window-all-closed', () => {})`.

## Relations
- part_of [[Design quality]]
- relates_to [[Testing Designer UI with the project's Electron]]
