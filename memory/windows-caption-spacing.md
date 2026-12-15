---
title: Windows caption button spacing
type: problem
tags: [desktop, windows, vscodium]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
The user still saw overlap after reordering the caption spacer. Reserve the Windows caption area outside the entire toolbar, with a minimum clearance even when overlay geometry is stale. During resizing the viewport and title bar can update at different times. Wait for the target width and measure the rightmost action against the actual Windows overlay boundary. Related to [[Mindbase top menus]].
