---
id: benchmark-suite-error-codes-and-windows-symlink-handling
title: "Benchmark suite: error codes and Windows symlink handling"
type: decision
space: general
tags: [benchmark, http-status, windows, symlink, mindbase]
status: active
importance: 3
confidence: medium
source: auto
session: 025e2140-1170-4c90-b729-cc6f4879deed
created: "2026-12-13T06:22:40.893Z"
updated: "2026-12-13T06:22:40.893Z"
valid_from: 2026-12-13
---
In the crud contract, lending an already-lent tool or returning one that is not lent gives 400, not 409. DELETE accepts 204, and the tests also accept 200. On Windows, creating a file symlink can fail with EPERM, so the cli symlink test is skipped in that case, while the folder-link loop test still runs through a junction. Verify both the pass-on-reference check and the fail-on-empty check before reporting a benchmark project as done.
