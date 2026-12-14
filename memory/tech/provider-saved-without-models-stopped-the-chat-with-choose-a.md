---
id: provider-saved-without-models-stopped-the-chat-with-choose-a
title: Provider saved without models stopped the chat with Choose a model
type: problem
space: tech
tags: [providers, deepseek, openai-bridge]
status: active
source: claude
session: dc3a779a-3a9b-4df3-8319-5c35016c10ed
created: "2026-12-12T14:51:15.121Z"
updated: "2026-12-12T14:51:15.121Z"
valid_from: 2026-12-12
---
2026-12-12: "DeepSeek doesn't work". The DeepSeek account (OpenAI-compatible kind, https://api.deepseek.com) was saved with empty Main/Strong/Fast models, so processEnv threw "Choose a model for the provider deepseek". The key, the model list (deepseek-flash, deepseek-v4-pro) and the bridge, tool calls included, all worked when tested directly.

Fix: autoModels() in server/providers.mjs puts the newest listed model into every role when all three are empty. It runs on saveProvider and in processEnv, and the result is saved to providers.json. If the list can't be fetched (wrong key, offline), the models stay empty and the old error still shows.

Related: [[Provider model dropdowns work before saving]], [[NVIDIA API speaks only the OpenAI protocol, not Anthropic]].

## Relations
- part_of [[Provider model dropdowns work before saving]]
