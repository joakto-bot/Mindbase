---
title: Rust desktop benchmark baseline
type: knowledge
tags: [rust, performance, desktop]
created: 2026-12-15
updated: 2026-12-15
source: ai
---

The integrated mode keeps both Electron and Node. Four launches per mode showed no clear startup or memory savings. The independent editor from [[Rust editor isolation]] omits services, so its smaller footprint cannot be counted as a migration gain. Use the paired benchmarks in research/rust-performance-2026-12-15.md when replacing services. Compare a release build before drawing conclusions about search.
