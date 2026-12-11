---
id: model-switch-restarts-cli-with-resume
title: Model switch restarts CLI with --resume
type: knowledge
space: general
tags: [mindbase, cli, resume, autopick, models]
status: active
importance: 3
confidence: medium
source: auto
session: 166bba99-8361-4a68-8707-0f4d27d5bb03
created: "2026-12-11T15:42:24.316Z"
updated: "2026-12-11T15:42:24.316Z"
valid_from: 2026-12-11
---
In Mindbase, changing the chat model restarts the CLI process with --resume, so switching between turns is cheap. A switch in the middle of a running turn is not possible. server/autopick.mjs already runs a fast model before each turn to pick skills and plugins, and model Auto would reuse that mechanism.
