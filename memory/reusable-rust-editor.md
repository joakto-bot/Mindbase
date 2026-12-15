---
title: Reusable Rust Editor and native Mindbase
type: decision
tags: [rust, desktop, editor]
created: 2026-12-15
updated: 2026-12-15
source: ai
---

The user wants an engine usable in other projects. Following [[Rust editor isolation]], keep the UI and document library in ../rust-editor. The native app in ../mindbase-rust consumes it through a Cargo path dependency. Keep Mindbase project panels and AI connections out of the editor. Reuse the local server for chat so opening the second desktop does not duplicate schedulers or own a second session store.

Superseded by [[Standard Mindbase after the Rust experiment]]. All experimental launch commands were removed.
