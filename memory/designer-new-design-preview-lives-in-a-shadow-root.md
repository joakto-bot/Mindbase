---
id: designer-new-design-preview-lives-in-a-shadow-root
title: Designer New design preview lives in a shadow root
type: knowledge
space: general
tags: [mindbase, designer, css, preview]
status: active
importance: 2
confidence: medium
source: auto
session: 925c7e2b-dee1-4f68-affb-387d51ab2085
created: "2026-12-10T12:20:26.972Z"
updated: "2026-12-10T12:20:26.972Z"
valid_from: 2026-12-10
---
In extensions/designer/ui, the New design screen has a form on the left and a preview (.start-r .pv) on the right. The preview renders inside a shadow root, set up in picker.js around line 265. Background effects (aurora, glow, scanlines in render.js around lines 983-985) are a suspected cause of the full-page overlap bug, but this was not verified by running the app.
