---
id: benchmark-suite-hidden-acceptance-test-conventions
title: "Benchmark suite: hidden acceptance test conventions"
type: decision
space: general
tags: [benchmark, testing, acceptance-tests, mindbase]
status: active
importance: 3
confidence: medium
source: auto
session: 025e2140-1170-4c90-b729-cc6f4879deed
created: "2026-12-13T06:22:40.848Z"
updated: "2026-12-13T06:22:40.848Z"
valid_from: 2026-12-13
---
Each bench project under bench/projects/<name>/ has task.md, bench.json, content/, reference/, and acceptance/*.test.mjs. The acceptance tests use only node:test and node:assert, resolve the project root as process.cwd(), and run with `node --test acceptance/`. Every test must finish within 30 s, and child processes are killed in after(). The crud seed content is copied to <project>/content/seed.json, and the tests also accept seed.json at the root. The cli project has no content/ folder. Setting DATA_FILE is optional in the crud task, but tests use it to get a fresh data file.
