# DESIGN.md: <product or brand>

The visual direction for every page, screen and component of this project. Use these values, not new ones. When something is not covered here, extend it in the same spirit and add it to this file.

**Direction:** <one named style, e.g. "Swiss International", "Windows 98 dialogs (98.css)", "Tufte handout", "Neo-brutalist"> and why it fits this brand, not just any brand.
**References:** <2–5 concrete references: a style library, a site, a printed object, a screenshot in the repo>
**Signature:** <the one distinctive element people will remember, e.g. halftone photos, a ruled index, a striped title bar>

## Colour

| token | value | use |
|---|---|---|
| `--bg` | `#______` | page background |
| `--surface` | `#______` | panels, inputs, code |
| `--ink` | `#______` | headings and body text (≥ 4.5:1 on bg) |
| `--muted` | `#______` | secondary text (≥ 4.5:1 on bg) |
| `--line` | `#______` | rules, borders |
| `--accent` | `#______` | the one highlight: primary actions, links |
| `--accent-ink` | `#______` | text on the accent (≥ 4.5:1) |

Light or dark: <which>. The accent appears at most once or twice per screen.

## Type

- **Display:** <family> (<serif / sans / mono>), weight <n>, letter-spacing <em>, <case>. Load from <source>.
- **Text:** <family>, <px> px, line-height <n>.
- **Scale:** h1 <px>, h2 <px>, h3 <px>, lead <px>, text <px>, labels <px>.
- Headlines 4–10 words. Text columns 45–75 characters.

## Space and shape

- **Spacing steps:** 4, 8, 12, 16, 24, 32, 48, 64, 96 px. Nothing in between.
- **Content width:** max <px>; gutters <px> (<px> on phones).
- **Radius:** <only these values, e.g. 0 / 4 / 8> px.
- **Borders:** <width and colour>.
- **Shadow:** <one level, or none>.

## Motion

- <none / hover only / one signature motion>. Durations <ms>. Easing <curve>.
- Different sections never share the same entrance. Respect `prefers-reduced-motion`.

## Rules

**Do**
- Real content first: names, numbers, places and actions from the project. A section with nothing real to say is cut.
- Only the tokens above.
- Check every screen at 390, 768 and 1280 px in a real browser.
- Visible focus on everything interactive; labels on inputs; hit targets ≥ 44 px.

**Don’t**
- Stock copy (unlock, seamless, elevate…), emoji as icons, invented numbers, generic buttons.
- Hero → logo strip → three cards → pricing → CTA by default; three equal cards; a label above every heading.
- Purple gradients, Inter for everything, glass without a reason, gradient text, one fade-up everywhere, big rounded cards with one soft shadow.
- Cream + serif + terracotta, near-black + one acid accent, newspaper layouts for non-news content, unless this file names them as the direction.
