---
title: Windows caption button spacing
type: problem
tags: [desktop, windows, vscodium]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
The layout toolbar overlapped native window buttons despite a correctly sized spacer. The spacer must remain last in the right-hand flex row. Check the rightmost visible action against the actual Windows overlay boundary, since width alone missed the overlap. Related to [[Mindbase top menus]].
