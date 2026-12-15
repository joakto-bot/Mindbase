---
title: Native workbench navigation
type: decision
tags: [vscodium, desktop, layout]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
The desktop screenshot showed two sets of navigation controls because the embedded React app rendered its entire browser layout inside VSCodium. Let VSCodium own the permanent bars. Keep the browser layout independent so a saved Source Control panel cannot reappear at desktop startup. Mindbase tools such as Designer still need an on-demand panel.

Related to [[VSCodium as Mindbase application foundation]].
