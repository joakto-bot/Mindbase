---
title: Mindbase top menus
type: decision
tags: [desktop, vscodium, menus]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
The user wants Mindbase actions alongside File and Edit, visible without opening a sidebar. Use the existing VSCodium menu bar. The web build defaults to compact navigation and its top-level menu registry is internal. When updating VSCodium, check the build integration and test an actual menu click in Electron. Keep the searchable picker for dynamic extension actions.

Related to [[Mindbase features must remain visible in VSCodium]].
