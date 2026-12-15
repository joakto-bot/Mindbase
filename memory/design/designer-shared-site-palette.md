---
title: "Designer shared site palette and page scope"
type: decision
tags: [designer, ai, palette]
created: 2026-12-14
updated: 2026-12-14
source: ai
---

The user wants to see a complete site in one pass and choose site style separately from color. Keep the first page at the root so earlier designs remain editable. Group sibling pages in the same file so AI can update the journey in one save and undo covers the site. Keep feedback local to each page as in [[Designer comments live in the design file]].

The old request templates restricted broad redesigns to the existing layout and style. Grant structural freedom on broad requests while keeping pinned feedback local. A full palette must also replace secondary accents and derive surfaces, muted text and button foregrounds. Otherwise a site style change can silently bring back the previous colors.
