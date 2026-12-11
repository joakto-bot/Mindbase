---
id: testing-designer-ui-with-the-project-s-electron
title: "Testing Designer UI with the project's Electron"
type: knowledge
space: tech
tags: [testing, electron, designer, playwright, vite, screenshots]
status: active
importance: 3
source: claude
session: 200166c4-c18b-4d89-84ed-ea5e5025bac1
created: "2026-12-10T17:14:38.074Z"
updated: "2026-12-11T05:47:49.140Z"
valid_from: 2026-12-10
---
On this machine the Playwright MCP fails: it looks for Chrome at the default path and Chrome is not installed. Working alternative: drive the webview with the project's own Electron (`node_modules/.bin/electron script.cjs`), which is the same Chromium Mindbase runs.

How: a tiny static server serves `extensions/designer/ui/*` and `server/ext-api/*`, plus an index.html that stubs `window.mindbase` (ready, fs.read/write/files/url, ui.*, chat.send, on/emit). The driver loads it in a BrowserWindow, clicks with `webContents.sendInputEvent`, reads state with `executeJavaScript` and saves `capturePage()` screenshots.

Gotcha: use `webPreferences: { offscreen: true }`. A plain hidden window (`show: false`) produces no animation frames, so CSS transitions (the canvas frame animates its width) never finish and layout-dependent measurements are wrong.

Related: [[Designer comments live in the design file]].

Added 2026-12-10 (testing the memory and plan views):
- The same works for the whole app, not only Designer. Run the Vite dev server (`npx vite --port 5173 --strictPort --host 127.0.0.1`); it proxies /api and /ws to the running Mindbase on 4317, and the server accepts host and origin on :5173. Do not start a second Mindbase server for tests: it would run the scheduler, git sync and gateway a second time.
- The app on 4317 is the packaged release/win-unpacked build with its own copy of dist, so repo changes show there only after `npm run dist:dir`.
- `capturePage()` in a hidden window returns stale frames and misses popovers; offscreen fixes that too. Also inject CSS that turns animations off, or cards that fade in from opacity 0 are captured invisible.
- To set localStorage (view, layout, open tabs) before the app reads it, first load a static file from the same origin (e.g. favicon.svg), write the keys, then load `#p=<project id>`. Loading the same URL with only a new hash does not reload the page.
