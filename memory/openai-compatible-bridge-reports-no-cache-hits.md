---
id: openai-compatible-bridge-reports-no-cache-hits
title: OpenAI-compatible bridge reports no cache hits
type: problem
space: general
tags: [mindbase, token-usage, openai-bridge, caching]
status: active
importance: 3
confidence: medium
source: auto
session: 677af684-1886-4f48-b276-d737d62dccc4
created: "2026-12-13T01:30:30.043Z"
updated: "2026-12-13T01:30:30.043Z"
valid_from: 2026-12-13
---
The OpenAI-compatible bridge (server/openai-bridge.mjs) does not report cached input tokens. As a result, Token Usage (server/usage.mjs) shows too much input for OpenAI and DeepSeek accounts. Cache hit ratio should be added to Token Usage and the bridge should pass cached token counts through. Found by reading code during research on 2026-12-13.
