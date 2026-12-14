---
id: proposed-autopilot-pipeline-reuses-loop-multi-and-checkpoint
title: "Proposed Autopilot pipeline reuses Loop, Multi and checkpoints"
type: idea
space: general
tags: [autopilot, supervised, design, goal-3]
status: active
importance: 3
confidence: medium
source: auto
session: ffff9413-6ea3-4c4e-8b25-e097608bbb67
created: "2026-12-13T01:28:21.749Z"
updated: "2026-12-13T01:28:21.749Z"
valid_from: 2026-12-13
---
The proposed Autopilot is a resumable pipeline: spec, plan, init, implement, test, review, fix, milestone, final. It would build on the existing Loop, Multi, checkpoints and account failover. Each run would write its state to .mindbase/runs/<id>/. Supervised would be the same pipeline with approval gates after spec, plan and each milestone. This is a proposal from research and has not been agreed or built.
