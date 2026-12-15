---
id: chat-image-thumbnails-preserve-the-ai-attachment-list
title: Chat image thumbnails preserve the AI attachment list
type: decision
space: general
tags: [chat, attachments, images, history]
status: active
importance: 3
confidence: medium
source: auto
session: 839ba44b-17e2-402b-9700-714c7e2d87a4
created: "2026-12-15T15:04:04.849Z"
updated: "2026-12-15T15:04:04.849Z"
valid_from: 2026-12-15
---
Mindbase appends a “Files I am referring to” list to messages sent to AI. Chat rendering replaces image references with thumbnails above the message while preserving the original text for the model. This also supports existing conversation history without rewriting stored messages.
