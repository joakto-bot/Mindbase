---
title: Codex context meter
type: problem
tags: [codex, context]
created: 2026-12-14
updated: 2026-12-14
source: ai
---
Codex exec turn totals can include many repeated prompts. They produced a false 1508k (100%) reading. Keep totals for usage accounting and use the thread rollout's last_token_usage.total_tokens and model_context_window for the meter. Historical totals cannot reconstruct a snapshot. See [[Context, tokens and routing research written (E, 2026-12-13)]].
