---
id: ai-chat-hidden-on-startup
title: AI chat hidden on startup
type: problem
space: general
tags: [startup, ai-chat, vscodium, regression]
status: active
importance: 3
confidence: medium
source: auto
session: 1566eed1-10d9-40a8-858d-23bd17228742
created: "2026-12-15T16:29:36.869Z"
updated: "2026-12-15T16:29:36.869Z"
valid_from: 2026-12-15
---
Startup logic intended to hide the empty VSCodium panel also disabled AI chat. The fix restores automatic AI chat opening while keeping the empty panel closed. Regression tests verify that the message input is visible both without a project and after opening one.
