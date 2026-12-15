---
id: mindbase-top-menus
title: Mindbase top menus
type: decision
tags: [desktop, vscodium, menus]
status: outdated
source: ai
created: 2026-12-15
updated: "2026-12-15T16:11:07.602Z"
valid_to: 2026-12-15
superseded_by: Unified VSCodium title bar without Mindbase menu
---
The user wants Mindbase actions alongside File and Edit, visible without opening a sidebar. Use the existing VSCodium menu bar. The web build defaults to compact navigation and its top-level menu registry is internal. When updating VSCodium, check the build integration and test an actual menu click in Electron. Keep the searchable picker for dynamic extension actions.

The user later requested a single row with Windows caption buttons and no separate Mindbase top menu. Keep Project and AI beside File and Edit. Other tools remain accessible through the native sidebar and picker.

Related to [[Mindbase features must remain visible in VSCodium]].
