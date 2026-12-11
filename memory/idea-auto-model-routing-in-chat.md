---
id: idea-auto-model-routing-in-chat
title: "Idea: Auto model routing in chat"
type: idea
space: general
tags: [mindbase, models, routing, auto, orchestrator]
status: active
importance: 3
confidence: medium
source: auto
session: 166bba99-8361-4a68-8707-0f4d27d5bb03
created: "2026-12-11T15:42:24.260Z"
updated: "2026-12-11T15:42:24.260Z"
valid_from: 2026-12-11
---
The user wants an Auto entry in the chat model picker. A router model (the orchestrator, either a shipped default or a user-chosen model) reads each new task and picks the best of the project's enabled models. Open question: route to one model per task, or split a task into parts for different models. Single-model routing is estimated at about a day on top of server/autopick.mjs. Not decided yet.
