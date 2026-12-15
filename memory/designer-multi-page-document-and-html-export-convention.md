---
id: designer-multi-page-document-and-html-export-convention
title: Designer multi-page document and HTML export convention
type: decision
space: general
tags: [designer, multi-page, html-export]
status: active
importance: 4
confidence: medium
source: auto
session: 38995a4c-a564-406f-aa47-4811550c0f89
created: "2026-12-14T22:22:56.859Z"
updated: "2026-12-14T22:22:56.859Z"
valid_from: 2026-12-14
---
The root document represents the first page, labeled homeLabel or Home. The optional pages array contains additional pages with their own id, name, layout, sections and comments, inheriting the root brand, preset and overrides. D.exportHtml exports the entire design as one standalone responsive HTML file with accessible navigation and safe anchors, preserving single-page compatibility. This lets users present a complete site concept with a consistent theme.
