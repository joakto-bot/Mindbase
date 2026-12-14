---
id: research-agenda
title: Research agenda
type: idea
space: research
tags: [research, backlog]
status: active
importance: 4
source: claude
session: 742f6796-f1b3-4082-873d-1b31d3a328f5
created: "2026-12-10T09:55:26.590Z"
updated: "2026-12-13T06:27:56.269Z"
valid_from: 2026-12-10
---
This is the plan for goal 2, the big research phase. Topics:
- **A. Competitor features:** Cursor, Windsurf, Cline/Roo, Aider, Devin, OpenHands, Copilot agent, Kiro, Lovable/Bolt/v0/Replit Agent, Zed. What users love and hate, and what Mindbase lacks.
- **B. Quality of AI-written code:** the typical failures (hallucinated APIs, duplication, over-engineering, dead code, weak tests, security holes) and the fixes proven to work (TDD, spec-first, verification loops, critic agents, repo maps, live docs, small diffs). Feeds [[Code quality]].
- **C. Long autonomous runs:** planning, checkpoints, self-evals, SWE-bench lessons, budgets. Feeds [[Autonomy]].
- **D. Generated UI quality:** why AI UIs look generic and how to make them distinctive. Feeds [[Design quality]].
- **E. Context, tokens and memory:** prompt caching, subagent isolation, repo maps, model routing, agent memory. Feeds [[Smart context]].

**Deliverables**
- One report per topic, with sources, in `research/`.
- `research/feature-backlog.md`: each item has an impact (1–5), an effort (S/M/L), a target goal and a source.
- The user picks the top items, and then `PROJECT.md` goals 3–7 are updated.

## Relations
- part_of [[Research]]
- derived_from [[Scope and plan v1]]

**Status 2026-12-13:** all five reports done and merged into research/feature-backlog.md (see [[Research A-E findings and feature backlog (2026-12-13)]]). Left: the user picks the top items, then goals 3–7 are updated.
