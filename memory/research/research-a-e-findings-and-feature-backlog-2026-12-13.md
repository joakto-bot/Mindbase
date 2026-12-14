---
id: research-a-e-findings-and-feature-backlog-2026-12-13
title: Research A-E findings and feature backlog (2026-12-13)
type: research
space: research
tags: [research, backlog]
status: active
importance: 4
source: claude
session: 5a2157f1-6b4b-4a96-91da-9e196e4b05fb
created: "2026-12-13T06:27:35.842Z"
updated: "2026-12-13T06:27:35.842Z"
valid_from: 2026-12-13
---
Five reports written by parallel sub-agents on 2026-12-13: research/A-competitor-features.md, B-ai-code-quality.md, C-long-autonomous-runs.md, D-ui-quality-extra.md, E-context-tokens-routing.md. Merged and ranked (impact × ease) in research/feature-backlog.md.

Key findings that change plans:
- Only external checks (tests, tsc, lint) fix AI code reliably; agents game tests (edit/special-case them), so tests must be locked after "red" and test edits flagged (B).
- ~20% of package names suggested by models do not exist: a new-dependency registry gate is cheap and deterministic (B).
- LLM-generated AGENTS.md files lowered success; keep conventions short and human-written (B).
- Never trust the agent's own "done": harness-run commands decide pass/fail; state lives in files (spec, plan, features.json, progress, git) with a fresh session per feature (C).
- Products converge on 3 autonomy levels; Mindbase's plan matches (C, A).
- Biggest UI gap is behaviour (loading/empty/error/form states) and accessibility (axe), not looks (D).
- Auto routing hurts the prompt cache: it asks an orchestrator before every message and a model change restarts the CLI uncached → make routing sticky per task (E). See [[Auto routing breaks the prompt cache]].
- Policy risk: see [[Anthropic terms on third-party apps using a Claude subscription]].

Top 15 proposal is at the top of research/feature-backlog.md. The user still has to pick items before goals 3–7 are updated.

## Relations
- part_of [[Research]]
- derived_from [[Research agenda]]
