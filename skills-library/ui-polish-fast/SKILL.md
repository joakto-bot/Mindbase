---
name: ui-polish-fast
description: Give a prototype a polished, coherent UI in about an hour: tokens, type scale, spacing, states, motion, and avoiding the generic AI look. Use during the polish phase or when the app looks unfinished.
metadata:
  pack: hackathon
  version: 1
---
# UI polish fast

## 15 minutes: tokens
- **Type**: one text face + optional display face; scale 12/14/16/20/28/40; body line-height 1.5.
- **Spacing**: 4-px base (4, 8, 12, 16, 24, 32, 48).
- **Colour**: background, surface, border, text, muted text, one accent, success/warn/danger. Check contrast (4.5:1 for text).
- **Radius and shadow**: pick one radius and one shadow and use them everywhere.

## 30 minutes: states on the demo path
- Loading: skeletons shaped like the content, not spinners everywhere.
- Empty: a sentence and one action ("No reports yet. Upload your first file.").
- Error: human text + retry.
- Success: a brief toast or inline confirmation.
- Disabled buttons explain why on hover.

## 15 minutes: details
- Align everything to the grid; equal paddings in cards.
- Consistent icon set and size.
- Motion: 150–200 ms ease-out on hover/press and on appearing content; nothing bounces.
- Favicon, page titles, a real logo mark (even a simple monogram).

## Anti "AI look" checklist
No default purple gradient hero, no glass cards on a blurred blob, no emoji as icons, no centered-everything layout, no "✨ AI-powered" badges, no identical three-card feature grid. Pick a point of view and commit to it.
