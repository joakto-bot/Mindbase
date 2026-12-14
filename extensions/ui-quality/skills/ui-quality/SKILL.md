---
name: ui-quality
description: Use before writing or restyling any user interface (web page, web app screen, component, Electron/Tauri window) in HTML, CSS, React, Vue, Svelte or similar. Sets the design direction (DESIGN.md) first, keeps the result from looking AI-made, and checks it with ui_check and real screenshots before calling it done.
---

# UI quality: a direction first, then build, then look at it

Models drift to the statistical middle of the web: Inter, purple gradients, hero + three cards, the same fade-up everywhere. Readers recognise that look. A skill alone does not fix it; what works is **one concrete direction with numbers**, **real content**, and **looking at the result** in a real browser. Follow the three phases in order. Do not skip phase 1 because the task "is just a small screen".

Tools (Mindbase `ui-quality` MCP server; if they are missing, do the same steps by hand):
- `ui_direction`: returns the project's DESIGN.md, or tells you it is missing and gives the template.
- `ui_check`: deterministic scan of the source files for AI-look patterns and accessibility basics, with file:line.
- `ui_screenshot`: renders a local URL (`http://localhost:…`) or a project HTML file in Mindbase's built-in Chromium at several widths, returns the screenshots plus an audit (horizontal overflow, low-contrast text, fonts in use, small tap targets, images without alt, console errors).

## Phase 1: direction (before any UI code)

1. Call `ui_direction`. If DESIGN.md exists, it is the law: use its tokens exactly and skip to phase 2.
2. **Content first.** Read PROJECT.md and search the memory for the product, audience and tone. Write down the real facts (what it is, for whom, names, prices, numbers, actions). Screens exist to carry that content; a section with nothing real gets cut, not filled.
3. **Three contrasting directions.** Propose three, one line each: a named style from the map below, 4–6 hex colours, two typefaces, radius, density, motion, the one signature element, and why it fits *this* brand. Make them differ (light and dark, serif and sans, quiet and loud). Let the user choose (ask with options); if the user asked you to decide or works in Autopilot, pick one and say why in one line.
4. **Write DESIGN.md** in the project root from `DESIGN.template.md` (in this skill's folder) with real numbers. In projects with the Mindbase Designer, designing one page there and using *Export DESIGN.md* gives the same file.
5. If the user gives a screenshot or site as reference, name its parts (background, text, accent colours; display and text type; radius; density; motion) and put them into DESIGN.md. Adjectives alone ("modern", "clean", "premium") are not a direction.

### Style map (simple → advanced)

Name one of these (or a real-world source) instead of adjectives. A style library with character beats a description.

| style | look | library or source |
|---|---|---|
| Raw 1996 HTML | default Times, blue underlined links, tables, `<hr>` | no CSS |
| Classless document | narrow ~65ch column, system font, semantic HTML only | Simple.css, Water.css, Pico |
| Book / paper | serif, sidenotes, numbered sections | Tufte CSS, LaTeX.css |
| Terminal / DOS | mono, character grid, box borders, 16 colours | TuiCss, WebTUI |
| Mac System 6 | 1-bit, striped title bars | system.css |
| Windows 98 / XP / 7 | bevels, title bars, Tahoma, Luna, Aero | 98.css, XP.css, 7.css |
| 8-bit | pixel type, thick borders | NES.css |
| Swiss / International | strict grid, flush-left grotesk, one red | own CSS grid |
| Neo-brutalist | 2–3px black borders, hard offset shadows, flat fills | own CSS |
| Cold editorial | white, black high-contrast serif, one photo full-bleed | own CSS |
| Product minimal | tight type, hairlines, dense data | a DESIGN.md from awesome-design-md as proportions, not as a brand skin |
| Kinetic type | text as the main element, scroll-driven motion | GSAP + ScrollTrigger, CSS scroll timelines |
| Halftone / dither | monochrome texture instead of a gradient | Paper Shaders (halftone, dithering), CSS |
| 3D / WebGL | one bespoke object tied to the product | Three.js / React Three Fiber |

Before adding any library: check its licence and install it from the original repository. Never `curl | sh`.

## Phase 2: build

- Put the DESIGN.md tokens in one place (CSS custom properties, or the Tailwind theme) and use nothing else. With shadcn/ui or another kit, override its tokens; its defaults *are* the generic look.
- Copy: specific nouns, places, numbers and outcomes from the project. Headlines 4–10 words. No invented figures, no fake testimonials or logos.
- Layout: lead with the product itself or the strongest real proof. Vary rhythm; not everything centred, not every list in cards.
- One expressive technique per page at most (a texture, a motion, a 3D object), chosen for the brand.

**Avoid the AI look**
- Copy: unlock, unleash, seamless, elevate, empower, revolutionize, supercharge, next-level, cutting-edge, world-class, effortless, streamline, all-in-one, "in today's fast-paced…" (Polish: odblokuj, rewolucyjny, bezproblemowo, innowacyjne/kompleksowe rozwiązania); "10,000+ teams", "99.9%", "10x"; emoji as icons; "Get started" / "Learn more".
- Structure: hero → pill badge → two buttons → logo strip → three feature cards → pricing → CTA; three equal cards; a small uppercase label above every heading; "A · B · C" strings; icons in pale rounded tiles above headings; cards with a thick coloured left border; cards inside cards.
- First-wave style: purple/indigo gradients, Inter or Roboto for everything, glassmorphism without a photo behind it, gradient text, neon glow, `rounded-2xl` + the same soft shadow on everything, the same fade-up on every section, spotlight/beams/bento + logo marquee from component libraries.
- Second wave (what models do when told "don't look like AI"): cream paper (~#F4F1EA) + contrast serif + terracotta (~#D97757); near-black + one acid green or vermilion accent; newspaper layouts for content that is not news; spaced small caps above every heading; mono only in tiny labels.
- These are fine when DESIGN.md names them as the direction on purpose; never as the default.

**Accessibility basics**: text ≥ 4.5:1 contrast (grey text and button text too), visible `:focus-visible` on everything interactive, real `<button>`/`<a>` instead of clickable divs, labels on inputs, `alt` on images, hit targets ≥ 44px on touch, `prefers-reduced-motion` respected, no horizontal scroll at 390px.

## Phase 3: check (before you say it is done)

1. `ui_check` (or `node <this skill's folder>/ui-check.mjs <src folder>`). Fix every **fix**, verify every **check**, and for each **idea** either change it or say why it is deliberate.
2. Start the dev server (or build the HTML) and call `ui_screenshot` with the URL or file at widths 390, 768 and 1280. Look at the images, not only the audit. Use `screen: 1, 2…` for lower parts of the page, or `full: true` for an overview.
3. Critique like a designer against DESIGN.md: does it follow the tokens, is the hierarchy clear in one glance, does anything look like the lists above, does it fit the brand? Name the **single worst problem**, fix only that, screenshot again. Up to three rounds unless the user asks for more.
4. Report in a few lines: the direction, what the checks found and what you changed, and anything left as a deliberate choice.

**CI gate (offer once per project):** copy `ui-check.mjs` from this skill's folder to `scripts/ui-check.mjs`, add `"lint:ui": "node scripts/ui-check.mjs src"` to package.json (exit code 1 on any *fix* finding; `--fail-on check` is stricter), and run it in CI next to lint and tests. It has no dependencies.

## Not web?

For Qt/QML, Flutter, SwiftUI, egui, Textual/Ratatui/Bubble Tea and other toolkits, phases 1 and 2 still apply: DESIGN.md holds the tokens in that toolkit's terms (palette, type, spacing, radius), the same AI-look list applies, and the check is the toolkit's own screenshot or snapshot test (for TUIs, at 80×24 and in 16 colours). Electron and Tauri apps are web pages: use `ui_screenshot` on their dev server URL.
