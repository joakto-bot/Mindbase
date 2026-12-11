---
id: nvidia-api-speaks-only-the-openai-protocol-not-anthropic
title: "NVIDIA API speaks only the OpenAI protocol, not Anthropic"
type: knowledge
space: tech
status: active
confidence: certain
source: claude
session: e55b54d1-bd97-4422-81e5-fd059072ef6f
created: "2026-12-11T15:38:23.241Z"
updated: "2026-12-11T15:51:20.335Z"
valid_from: 2026-12-11
---
Checked 2026-12-11 with the user's key. integrate.api.nvidia.com/v1 has /v1/models (33 models) and /v1/chat/completions (OpenAI format, works, e.g. moonshotai/kimi-k3.1-pro). /v1/messages answers 404 "model not found" for every model, so the Anthropic Messages API is not there. Claude Code needs that API, so the "Custom endpoint" provider cannot run NVIDIA directly. It needs a translating proxy (LiteLLM) or a future OpenAI-compatible provider kind in Mindbase.

Also fixed the same day: a custom base URL pasted with a trailing /v1 is now cut back (baseOf in server/providers.mjs), because Claude Code and the model list add /v1 themselves. Before the fix the model list came back empty.

## Relations
- relates_to [[One account per provider app; a second Claude account needs its own config dir]]

Solved the same day: new provider kind "openai" (OpenAI-compatible API). processEnv points Claude Code at Mindbase's own server (/llm/<provider id>, auth with a per-process BRIDGE_TOKEN), and server/openai-bridge.mjs translates Anthropic Messages (streaming, tool_use/tool_result, images) to /chat/completions and back. The base URL is stored as the provider gives it (with /v1). Thinking/reasoning content is dropped. Tested with claude -p through NVIDIA: kimi-k3.1-pro and nemotron-3.5-lightning answered and used the Read tool. The user's "nvidia" provider was switched from custom to openai (backup ~/.mindbase/providers.json.bak-2026-12-11).
