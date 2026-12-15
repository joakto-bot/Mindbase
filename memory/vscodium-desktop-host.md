---
title: VSCodium desktop host and local webviews
type: decision
tags: [vscodium, desktop, webviews]
created: 2026-12-15
updated: 2026-12-15
source: ai
---

The user chose [[VSCodium as Mindbase application foundation]]. Keep a single desktop backend for scheduling, notifications and chat across windows. Use the pinned local VSCodium web workbench with a bundled workspace extension so the same project registry, Designer documents and AI state remain usable without maintaining a source fork. React tools share a retained panel. Ordinary source files belong to VSCodium.

Cold-start testing found that the default webview bootstrap depended on a remote CDN. Serve the pinned bootstrap locally using the separate hashed localhost origin for each webview. Keep the workbench frame policy and the bootstrap endpoint in sync when upgrading. Windows can lock Machine settings during a folder switch, so initialize them before the server starts. Verify with npm run build followed by npm run test:desktop.
