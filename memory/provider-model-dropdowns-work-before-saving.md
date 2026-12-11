---
id: provider-model-dropdowns-work-before-saving
title: Provider model dropdowns work before saving
type: problem
space: general
tags: [providers, models, ui, api]
status: active
importance: 3
confidence: medium
source: auto
session: e55b54d1-bd97-4422-81e5-fd059072ef6f
created: "2026-12-11T15:13:59.709Z"
updated: "2026-12-11T15:13:59.709Z"
valid_from: 2026-12-11
---
In the Models screen, the Opus, Sonnet and Haiku fields (which model answers when the chat picks that tier) showed plain text inputs for a new, unsaved provider, so users had to type model ids by hand. The model list was only fetched for saved providers. The fix adds previewModels in server/providers.mjs and POST /api/providers/preview-models in server/index.mjs, which lists models from a draft (OpenRouter public list, Ollama local models, or a custom /v1/models endpoint). Src/components/Models.jsx refetches when the kind, URL or key changes, debounced, and falls back to text inputs if the list fails.
