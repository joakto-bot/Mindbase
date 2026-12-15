---
id: local-file-discovery-for-all-chat-models
title: Local file discovery for all chat models
type: decision
space: general
tags: [file-search, context, performance, local-search]
status: active
importance: 4
confidence: medium
source: auto
session: 282a78a3-8ee5-451b-906f-a07005694b0c
created: "2026-12-15T18:01:34.951Z"
updated: "2026-12-15T18:01:34.951Z"
valid_from: 2026-12-15
---
Mindbase uses cached local file search instead of a separate AI model to avoid additional inference costs and latency. It automatically suggests up to five relevant file paths based on the task, including Polish prompts. Ranking prioritizes UI code and styles over project memory notes for appearance-related requests. Tests measured approximately 120 ms for a cold search and 9 ms for a cached search.
