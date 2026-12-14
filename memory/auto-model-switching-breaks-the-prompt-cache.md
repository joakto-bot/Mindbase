---
id: auto-model-switching-breaks-the-prompt-cache
title: Auto model switching breaks the prompt cache
type: knowledge
space: general
tags: [mindbase, auto-routing, prompt-caching, cost]
status: outdated
importance: 4
confidence: medium
source: auto
session: 677af684-1886-4f48-b276-d737d62dccc4
created: "2026-12-13T01:30:30.000Z"
updated: "2026-12-13T06:27:54.475Z"
valid_from: 2026-12-13
---
In Mindbase, Auto routing can change the model between messages. When the model changes, the CLI restarts and the new model reads the whole chat history without cache, so cost rises. Sticky routing (keep the model for a chat unless there is a strong reason) and using a fast model for the routing call are the suggested fixes. The cost effect was inferred from docs and code reading, not measured; a benchmark run is needed.
