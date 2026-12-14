---
id: session-2026-12-13-ci-benchmark-suite-research-a-e
title: "Session 2026-12-13: CI, benchmark suite, research A-E"
type: session
space: foundation
tags: [session, goal-1, goal-2]
status: active
importance: 3
source: claude
session: 5a2157f1-6b4b-4a96-91da-9e196e4b05fb
created: "2026-12-13T06:28:01.477Z"
updated: "2026-12-13T06:28:01.477Z"
valid_from: 2026-12-13
---
The user said "finish all tasks" (the open items in PROJECT.md ## Tasks).

Done
- CI: .github/workflows/test.yml (windows-latest, Node 26, ELECTRON_SKIP_BINARY_DOWNLOAD, npm ci → npm test → npm run build). Verified locally, also with an empty home folder. No git remote yet, so it has not run on GitHub.
- Benchmark: spec + build, see [[Benchmark suite design (goal 1)]]. npm test now 131 tests, all pass.
- Research A–E by 5 parallel sub-agents + one sub-agent for the crud/cli bench projects; backlog merged: [[Research A-E findings and feature backlog (2026-12-13)]].

Learned
- A nested `node --test` inside a test inherits NODE_TEST_CONTEXT and speaks the runner protocol instead of TAP: delete it from the child env.
- On Windows, .cmd tools need shell: true; with a path containing a space ("site maker") the command must be one quoted string.
- Sub-agents wrote memory notes although told not to; merged the duplicates.

Next
- User OK to run the 27 baseline runs (spends subscription) → research/baseline.md.
- User picks backlog items → update goals 3–7.
- Push to GitHub so CI runs.

## Relations
- part_of [[Foundation]]
