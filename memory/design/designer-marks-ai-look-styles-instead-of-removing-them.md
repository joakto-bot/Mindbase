---
id: designer-marks-ai-look-styles-instead-of-removing-them
title: Designer marks AI-look styles instead of removing them
type: decision
space: design
tags: [designer, anti-slop, styles]
status: active
importance: 3
source: claude
session: c3178591-699b-4872-a90f-5239b26e4923
created: "2026-12-12T15:13:36.377Z"
updated: "2026-12-12T15:13:36.377Z"
valid_from: 2026-12-12
---
Decided 2026-12-12 (Designer 1.5.0), second pass over the anti-slop report.

- Styles that match the looks AI tools default to keep existing but get an `ai` field with the reason (12: editorial, terracotta, saas-clean, cinema-dark, midnight, oled-dark, terminal, glass-aurora, gradient-mesh, bento-pro, liquid-chrome, newspaper).
- Effects of the mark: *AI look* badge in the picker, −6 in recommend(), never picked on `auto` (CATALOG.md + skill), an `ai-style` idea in the Design check unless the user set accent/bg overrides, never offered in Compare 3 directions, and no layout starts in one (terminal and newspaper layouts are exceptions: the look is the point there; the newspaper style has its own content-aware `newspaper-cosplay` rule instead).
- Rejected: deleting these styles (users and brands may want them on purpose; the report says they are fine when chosen deliberately) and a hard block (Design check stays advisory: ideas, not fixes).
- Contrast is different: grey or button text below WCAG AA is a `check`, unreadable body text a `fix`; the catalogue itself was fixed so no style ships with body/grey text below 4.5:1.

DESIGN.md export (ui/direction.js) is the first piece of the "design-direction step"; general web/app builds do not yet require it.

## Relations
- part_of [[Design quality]]
- relates_to [[Designer default style was the warm-editorial AI look]]
