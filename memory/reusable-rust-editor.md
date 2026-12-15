---
title: Reusable Rust Editor and native Mindbase
type: decision
tags: [rust, desktop, editor]
created: 2026-12-15
updated: 2026-12-15
source: ai
---

The user wants an engine usable in other projects. Following [[Rust editor isolation]], keep the UI and document library in ../rust-editor. The native app in ../mindbase-rust consumes it through a Cargo path dependency. Keep Mindbase project panels and AI connections out of the editor. Reuse the local server for chat so opening the second desktop does not duplicate schedulers or own a second session store.

Use npm run app:native for the embedded Rust UI and npm run app:editor for just the editor. The older app:rust mode in [[Rust desktop benchmark baseline]] still runs the VSCodium workbench.
