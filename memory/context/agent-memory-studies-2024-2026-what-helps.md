---
id: agent-memory-studies-2024-2026-what-helps
title: "Agent memory studies 2024-2026: what helps"
type: research
space: context
tags: [memory, research, agents, skills, reviewer]
status: active
importance: 4
confidence: likely
source: claude
session: 1875f8cc-e37f-49b4-bf50-bb81024de437
created: "2026-12-10T22:49:02.893Z"
updated: "2026-12-10T22:49:02.893Z"
valid_from: 2026-12-10
---
Findings from the report the user shared on 2026-12-10, mostly preprints. The report read the papers through automatic summaries, so check a number in the paper before quoting it. Digest and full original text: research/E-memory-and-agent-config.md. Also summarised in docs/MEMORY-RESEARCH.md.

- [finding] Short, current, well-chosen memory helps; having memory is not enough. With only the needed fragments GPT-4o got 87.0%, with a whole ~115k-token history 60.6% (Wu 2024).
- [finding] Stale memory is the most common failure: 16 of 25 analysed errors came from old information never forgotten (Uddin 2026).
- [finding] Append small entries, never rewrite everything: ACE 42.4 → 59.4, while one full rewrite (18,282 → 122 tokens) fell below no memory (Zhang 2025).
- [finding] For action tasks load few entries: 5 instead of 1 cost ~7 points (Huang 2026). Lessons the agent picks itself can hurt (Zhu 2026: 34.3% curated vs 22.2% self-picked vs 26.3% none).
- [finding] 2–3 human-curated skills +19.0 pp, 4 or more +10.1 pp, model-written skills −8 to −11.5 pp (Li 2026).
- [finding] Generated AGENTS.md / CLAUDE.md did not help and cost 20–23% more; human-written +2.4 pp, not significant (Gloaguen 2026).
- [finding] A separate reviewer in a fresh context is the most repeatable gain: +3.9 to +9.5 pp at 1.00–1.25× the cost (Zhang 2026).
- [finding] Trim old tool results first, summarise later; it matters most with small windows (Fan 2026). Multi-agent pays only on tasks that split cleanly (Kim 2025).

What it means for Mindbase, to measure on the goal-1 benchmark (10 tasks × 3 runs, with and without one change) before anything becomes a default:
- Auto-pick allows up to 8 skills (server/autopick.mjs); try a cap of 3.
- Learned skills (server/skilllearn.mjs) are model-written; compare with and without.
- A `lesson` kind (situation, what worked, date, source; only when a test or a result confirms it), loaded 1–2 at a time for action tasks.
- A monthly review of stale notes; the Freshness layout's "Review first" list feeds it. Cleanup stays per-note proposals, never one big merge.
- The reviewer agent of goal 4 is backed by the strongest evidence; for GUI work give it screenshots.

## Relations
- part_of [[Smart context]]
- relates_to [[Research agenda]] topic E: context, tokens and memory
