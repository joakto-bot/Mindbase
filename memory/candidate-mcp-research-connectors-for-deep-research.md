---
id: candidate-mcp-research-connectors-for-deep-research
title: Candidate MCP research connectors for Deep Research
type: resource
space: general
tags: [mcp, deep-research, connectors, research-agenda]
status: active
importance: 3
confidence: medium
source: auto
session: 5e856e8c-bce3-4cbb-88d9-7b100e27860e
created: "2026-12-10T16:42:59.746Z"
updated: "2026-12-10T16:42:59.746Z"
valid_from: 2026-12-10
---
On 2026-12-10 the user shared a screenshot of MCP connectors for academic research: Lacuna Research, alphaXiv, and OpenAlex. Mindbase currently injects only its own `memory` and optional `basic-memory` MCP servers via `--mcp-config` (server/sessions.mjs:257-259), and Deep Research searches only the web. The proposed first step is to add OpenAlex and alphaXiv to the Deep Research session config for research phase goal 2 (topics A-E), with Lacuna as optional because it requires login. This is a proposal, not an agreed decision, and endpoints or launch commands still need to be verified from each vendor's docs.
