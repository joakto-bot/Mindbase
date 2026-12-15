---
title: Rust editor isolation
type: decision
tags: [rust, editor, desktop]
created: 2026-12-15
updated: 2026-12-15
source: ai
---

The user wants the Rust editor engine in a separate project. Keep ../mindbase-rust independently testable while [[VSCodium desktop host and local webviews]] remains the production architecture. The bundled VSCodium distribution is a compiled dependency. The eframe prototype exercises a new document engine independently of Node and the web workbench. Its tests do not establish extension compatibility or performance gains.
