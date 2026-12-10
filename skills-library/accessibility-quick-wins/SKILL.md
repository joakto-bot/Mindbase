---
name: accessibility-quick-wins
description: Make a prototype accessible quickly: semantic HTML, keyboard use, focus, contrast, labels, alt text, reduced motion. Use during polish or when a11y/inclusion is a judging criterion.
metadata:
  pack: hackathon
  version: 1
---
# Accessibility quick wins

- Use real elements: `<button>`, `<a href>`, `<label for>`, headings in order, `<main>`, `<nav>`.
- Everything works with the keyboard: Tab order follows the layout, visible focus ring, Esc closes dialogs, Enter submits.
- Text contrast ≥ 4.5:1 (3:1 for large text and UI borders).
- Every input has a label; errors are announced (`aria-live="polite"`) and tied to the field (`aria-describedby`).
- Images have meaningful `alt`; decorative ones `alt=""`.
- Icon-only buttons get `aria-label`.
- Respect `prefers-reduced-motion`.
- Do not convey meaning by colour alone (add icons/text).
- Test: navigate the demo path with keyboard only; run Lighthouse or axe and fix criticals.

If inclusion is a theme, say what you did in the pitch: judges notice.
