---
title: Benchmark and Autopilot verification boundaries
type: decision
tags: [benchmark, routing, autopilot]
created: 2026-12-14
updated: 2026-12-14
source: ai
---

A repeated same-day benchmark previously replaced samples, and missing usage could appear cheaper. Keep each batch separate and compare only complete repetitions. The reference checks validate the measurement tools. They cannot establish token savings. The 27 paid runs remain separate from CI. See [[Benchmark suite design (goal 1)]].

Keep the Auto route through follow-ups to avoid restarting a model's cache. A one-message manual override must leave that route intact. Uncached input after a switch includes new text, so it only approximates restart overhead. See [[Auto routing breaks the prompt cache]].

Autopilot uses existing session persistence and shadow Git checkpoints. The isolated API test substitutes the AI provider to exercise pause, resume and review deterministically without spending a subscription. Live model judgment and desktop capture still require separate validation.
