---
title: VSCodium New Window in Electron
type: problem
tags: [desktop, vscodium]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
File → New Window bypasses the Mindbase IPC command. The web workbench requests /?ew=true on its own origin, which Electron silently denied. Route that request to a managed window and keep other popups blocked. When upgrading VSCodium, run scripts/smoke-new-window.mjs to verify the menu still sends this URL. Related to [[Mindbase top menus]].
