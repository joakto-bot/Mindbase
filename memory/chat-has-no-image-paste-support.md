---
id: chat-has-no-image-paste-support
title: Chat has no image paste support
type: knowledge
space: general
tags: [mindbase, chat, ui, paste, images]
status: outdated
importance: 3
confidence: medium
source: auto
session: 925c7e2b-dee1-4f68-affb-387d51ab2085
created: "2026-12-10T12:20:26.944Z"
updated: "2026-12-10T16:21:02.598Z"
valid_from: 2026-12-10
valid_to: 2026-12-10
superseded_by: Chat image paste via saved project files
---
The Mindbase chat input in src has no onPaste or clipboardData handling, so pasting screenshots into the chat does not work. Adding it needs changes in the UI and in how the server passes messages to Claude CLI. This was found by searching the code and was not yet implemented or tested.
