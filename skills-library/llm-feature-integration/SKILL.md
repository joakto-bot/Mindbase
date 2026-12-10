---
name: llm-feature-integration
description: Add an AI feature to an app with the Claude API (or another LLM): streaming, structured JSON output, tool use, prompt design, cost and latency control, fallbacks. Use when building any LLM-powered feature into a product.
metadata:
  pack: hackathon
  version: 1
---
# LLM feature integration

## Design the feature
- One job per call: "classify", "extract fields", "draft reply", "summarize with citations". Compose calls in code.
- Define the output shape first (JSON schema or a typed object) and validate it.
- Decide what the user sees while waiting (stream tokens, or progress steps).

## Implementation checklist
1. Server-side only. The API key never reaches the browser.
2. Use the official SDK (`@anthropic-ai/sdk`, `anthropic` for Python). Check current model IDs in the docs; use a fast model for simple steps and a stronger one for hard reasoning.
3. Stream responses to the UI for anything that takes more than ~1 s.
4. Structured output: ask for JSON matching a schema, or use tool use with an input schema, then validate (zod/pydantic). Retry once on invalid output.
5. Put stable instructions and examples in the system prompt; keep user data in the user turn. Use prompt caching for long, repeated context.
6. Set `max_tokens`, timeouts, and a per-user rate limit.
7. Log prompts, outputs, latency and token usage for debugging (without secrets).

## Prompt pattern
- Role and goal in one line.
- Rules as a short list.
- 1–3 input/output examples for the format.
- The input, clearly delimited (XML tags work well with Claude).
- "If the input lacks X, return {\"error\": ...}" so failures are explicit.

## Quality and safety
- Test with 10 real-looking inputs including edge cases; save them as fixtures.
- Ground answers in provided data and show sources when facts matter.
- For demos, cache good outputs (see demo-resilience) so a slow API never kills the moment.
