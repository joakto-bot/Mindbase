---
id: scope-and-plan-v1
title: Scope and plan v1
type: decision
space: general
tags: [scope, plan, roadmap]
status: active
importance: 5
confidence: certain
source: claude
session: 742f6796-f1b3-4082-873d-1b31d3a328f5
created: "2026-12-10T09:55:16.542Z"
updated: "2026-12-10T09:55:16.542Z"
valid_from: 2026-12-10
---
Agreed with the user on 2026-12-10.

**Decisions**
- Audience: **free public release** (GitHub, Windows first). Not a personal-only tool and not a paid product.
- "Looks non-AI" applies to **the sites and apps Mindbase builds**, not only Mindbase's own UI.
- Autonomy: support **all three levels**: Pair, Supervised and Autopilot.
- **Big research before building** (the user asked for this in the revision): research both features that would make the app better and ways to improve the code the AI writes.
- The quality of AI-written code is its own goal, separate from visual design.
- Order: [[Foundation]] → [[Research]] → re-plan goals from the backlog → [[Autonomy]] → [[Code quality]] → [[Design quality]] → [[Smart context]] → [[Release]].

**Why**
- The user named no concrete pain points, so we measure a baseline first and let the numbers decide.
- Most of the original goals (auto plugins, on/off plugins, memory, styles) already exist in some form (see [[Existing features map]]). The value is in making them measurably better, not rebuilding them.

**Rejected**
- A personal-only tool.
- A paid product.
- Building features before researching.
- Treating "non-AI look" as being about the app's own UI only.

## Relations
- part_of [[PROJECT]]
