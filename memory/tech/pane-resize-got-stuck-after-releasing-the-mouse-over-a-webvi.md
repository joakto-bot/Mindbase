---
id: pane-resize-got-stuck-after-releasing-the-mouse-over-a-webvi
title: Pane resize got stuck after releasing the mouse over a webview
type: problem
space: tech
tags: [ui, electron, webview]
status: active
source: claude
session: 8160c1f5-3ce0-4e83-b1e8-51f0e075b553
created: "2026-12-12T22:44:35.948Z"
updated: "2026-12-12T22:44:35.948Z"
valid_from: 2026-12-12
---
2026-12-12: the user said they could not stop resizing panes. Cause: Sash in src/workbench/parts.jsx listened for pointerup only on window. When the mouse was released over a webview or iframe (preview, Designer), the guest page got the event, so the drag never ended. Fix: setPointerCapture on the sash. The drag now also ends on pointercancel, blur, lostpointercapture, or a move with buttons===0. While dragging, body.sash-dragging sets pointer-events:none on webview and iframe (workbench.css).

## Relations
- part_of [[PROJECT]]
