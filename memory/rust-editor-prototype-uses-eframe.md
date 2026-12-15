---
id: rust-editor-prototype-uses-eframe
title: Rust editor prototype uses eframe
type: decision
space: general
tags: [rust, eframe, vscodium, architecture]
status: active
importance: 4
confidence: medium
source: auto
session: b09f893d-959c-44b3-9b0d-c93d33aba7b0
created: "2026-12-15T18:18:12.660Z"
updated: "2026-12-15T18:18:12.660Z"
valid_from: 2026-12-15
---
The standalone Mindbase Rust editor uses eframe instead of the previously proposed Tauri to test the engine without Electron or Node.js. Mindbase downloads prebuilt VSCodium binaries and does not contain the full editor source, so the Rust project is an independent implementation.
