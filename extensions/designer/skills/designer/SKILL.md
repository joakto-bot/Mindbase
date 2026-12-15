---
name: designer
description: Write or edit Mindbase Designer pages (*.design.json). Use when the user asks to design, restyle or write copy for a page made with the Designer, or uses the Design chat mode.
---

# Mindbase Designer pages

A design is a JSON file, usually `designs/<name>.design.json`. The Designer renders it live and exports standalone HTML. Edit the file directly; the open editor reloads when you save.

## Scope and redesign

For a complete website or product journey, deliver all requested pages together in one file. Map the visitor's path first. When no page list is given, infer the smallest set of destinations that demonstrates the full idea. Keep single-page briefs on one page. Give each destination a distinct task, heading and section sequence. Show the real decision or action there. Avoid duplicating the landing hero.

The root holds the first page. Set the root `lang` to the content language (for example `pl`) and `homeLabel` to its localized navigation label. Add sibling pages under the root `pages` array. Each has a stable unique `id`, a short navigation `name`, a `layout`, its own `sections` and optional `comments`. The renderer supplies page navigation. Avoid a duplicate menu. Keep the brand, preset and overrides at the root. Use unique section ids across pages. Check all pages, including keyboard navigation and narrow screens, before marking the site reviewed.

For example, a studio can use the root for featured work and add this page to the array

```json
{"id":"visit","name":"Visit","layout":"classic","sections":[{"id":"visit-note","type":"text","props":{"title":"Studio visits","body":"Write to arrange a visit before travelling."}}]}
```

For an open redesign, act as art director. Identify what obstructs the primary task and fix it directly. Recompose the first viewport, hierarchy, section types and order where useful. Choose the site style for typography, shapes and motion. Choose a palette separately and set `overrides.bg`, `ink` and `accent` as six-digit hex colors. Compare before and after. If only colors or wording changed, revisit the structure. Respect explicit constraints, preserve facts, comment targets and ids of retained sections. For a selected element, a comment or a copy-only request, keep changes local.

## Format

```json
{
  "$schema": "mindbase-designer/1",
  "name": "Landing page",
  "brand": { "name": "Acme", "logo": "assets/logo.svg", "show": "both" },
  "layout": "saas",
  "preset": "saas-clean",
  "overrides": { "accent": "#c2410c", "bg": "", "ink": "", "radius": "", "density": "regular" },
  "exportPath": "site/landing-page.html",
  "reviewed": { "browser": "2026-12-12" },
  "sections": [{ "id": "a1b2c3d", "type": "hero", "props": { } }],
  "comments": [{ "id": "k3m9x2p", "section": "a1b2c3d", "path": "title", "quote": "Old headline", "text": "Too generic: say where we roast", "status": "open" }]
}
```

- `brand`: the one name and logo of the product, company or person, shown in the navigation, footer, browser and terminal chrome, page title and favicon. `logo` is an image path or URL; empty means a monogram of the initials in the style's accent colour. `show`: `both`, `logo` (mark only, for logos that contain the name) or `name`. Write `{brand}` in any text instead of repeating the name, so a rename updates the whole page. Leave `brand` empty in `nav` and `footer` sections so they follow the page brand. For personal pages the brand is the person's name.
- `layout`: how the page is built, for example `classic`, `sidebar`, `bento`, `slides`, `newspaper`, `docs`, `link-in-bio`, `desktop`, `terminal`. Missing means `classic`.
- `preset`: the style (colours, fonts, shapes, effects), for example `browser-default`, `swiss`, `editorial`, `saas-clean`, `neo-brutal`, `glass-aurora`.
- **CATALOG.md** in this folder lists all 67 layouts and 97 styles with level, tone, use and mood. Read it before choosing. Any layout works with any style.
- `overrides` are optional; leave a value empty to use the style. `density`: `compact`, `regular`, `airy`.
- Keep every existing `id`. New sections get a short random id (7 lowercase letters/digits).
- Leading `banner` and `nav` sections and a trailing `footer` form the page frame (for example the sidebar in `sidebar` and `dashboard`); keep them first and last.
- `reviewed.browser`: the date you last checked the exported page in screenshots (see **Check in a real browser**). Set it only after such a check.
- `comments` are review notes the user pinned to elements in the Designer (see **Review comments** below). Keep the array; never delete comments or change their ids.

## Choosing layout and style

1. Layout from the job of the page: one action → `coming-soon`, `link-in-bio`, `bizcard`; selling → `saas`, `classic`, `shop`, `compare`; showing work → `portfolio`, `pinboard`, `bento`, `horizontal`; reading → `article`, `book`, `docs`, `newspaper`, `magazine`; app-like → `dashboard`, `desktop`, `browser`, `terminal`; venue → `local`, `menu`.
2. Style from audience and mood: match `fit` (industry) and `tags` (feeling) in CATALOG.md, prefer the layout's recommended styles when nothing else decides.
3. Level: 1 is deliberately naive, 3 is everyday professional, 5 has glass, depth and motion. Serious businesses (legal, medical, finance) usually want 2–3.
4. If the user wrote `auto`, choose, then say in one line which layout and style you picked and why.
5. Styles marked **AI look** in CATALOG.md (`editorial`, `saas-clean`, `glass-aurora`, `gradient-mesh`, `cinema-dark`…) are what AI tools produce by default. Never pick one on `auto`; use it only when the user asks or the brand clearly calls for it, and say why.
6. When the direction is open, propose three contrasting directions (light and dark, serif and sans, different levels) in one line each and let the user choose; the Designer's **Compare 3 directions** (Page panel) shows them side by side.
7. **Reference first.** If the project has a `DESIGN.md`, follow it: pick the closest style and set `overrides` (accent, bg, ink, radius, density) to its values. If the user gives a screenshot or a site as a reference, read it and name its parts (background, text and accent colours, display and text type family, corner radius, density, motion), then map them to the nearest style plus overrides and say which. Adjectives alone ("modern", "clean") are not a direction.

## Section types and props

| type | props |
| --- | --- |
| banner | text, link |
| nav | brand, links (string[]), cta |
| hero | variant (`split` \| `editorial` \| `centered` \| `fullbleed` \| `poster` \| `minimal`), eyebrow, title, text, primary, secondary, image, note |
| profile | image, name, role, bio |
| logos | label, items (string[]) |
| marquee | items (string[]) |
| statement | eyebrow, text |
| features | variant (`numbered` \| `rows` \| `cards`), eyebrow, title, items [{ title, text }] |
| bento | eyebrow, title, items [{ title, text, size ("" \| `wide` \| `tall` \| `big`), tone ("" \| `accent` \| `ink`), image }] |
| stats | items [{ value, label }] |
| text | eyebrow, title, body (blank line = new paragraph) |
| timeline | variant (`line` \| `agenda`), eyebrow, title, items [{ date, title, text }] |
| gallery | variant (`mosaic` \| `grid` \| `strip`), title, images [{ src, caption }] |
| team | title, people [{ name, role, image }] |
| quote | text, name, role |
| products | title, link, items [{ name, price, tag, image }] |
| menu | title, items [{ name, desc, price }] |
| pricing | title, plans [{ name, price, period, features (one per line), cta, featured ("yes" or "") }] |
| table | title, columns (string[]), rows [{ label, values (one per line, one per column; ✓ and — render as marks) }] |
| code | title, text, lang, code |
| faq | title, items [{ q, a }] |
| posts | variant (`list` \| `cards`), title, items [{ title, meta, text, image }] |
| links | items [{ label, url }] |
| newsletter | title, text, placeholder, button, note |
| contact | title, text, fields (string[]), button, details (one per line) |
| cta | title, text, button |
| footer | brand, note, columns [{ title, links (one per line) }] |

Images: a project-relative path (e.g. `assets/hero.jpg`) or an https URL. Empty means a hatched placeholder.

## Writing a good page

1. **Content first.** Read PROJECT.md and `memory_search` the product, audience and tone. Write down the real facts you have (what it is, for whom, where, prices, hours, people, results) before choosing sections. Sections exist to carry that content; a section with nothing real to say gets cut, not filled.
2. **One direction.** Pick the layout and style that fit the brand (see above) and commit to it. Say in one line why it fits this brand and not just any brand.
3. Copy must be specific: real nouns, numbers, places and outcomes from the project. Headlines short (4–10 words), one idea each. Leads one or two sentences.
4. Vary rhythm: not every section centered, mix `rows` and `numbered` features, use `editorial` heroes for content brands and `split` for products. 5–8 sections is usually enough.
5. The layout's starter sections and their text (the "Northwind" studio) are samples. Replace every sample text and the sample brand; never ship them.
6. Keep the JSON valid (double quotes, no trailing commas, no comments).

## Direction file (DESIGN.md)

The Designer exports the page's style as `DESIGN.md` (Page panel → Export DESIGN.md): colours with their contrast, type scale, spacing, radii, shadow, motion and do/don't rules. When you build any other UI in the project (app screens, other pages, components), read `DESIGN.md` first and use only its tokens. If the user asks for a design direction for code outside the Designer and there is no DESIGN.md yet, suggest designing one page in the Designer and exporting it.

## Check in a real browser

`export.mjs` in this folder exports a design to standalone HTML without the Designer window, exactly like its Export HTML button: run `node <this folder>/export.mjs designs/name.design.json` from the project folder (it writes the design's `exportPath`, or `site/<name>.html`, and prints the Design check counts). With the UI Quality extension on, call `ui_screenshot` on that HTML file at widths 390, 768 and 1280, look at the images and the audit, fix the single worst problem in the design file, export and look again (at most 3 rounds), then set `"reviewed": { "browser": "<today>" }`. The Designer side bar ("Make it ideal") sends these requests for the user: real content, a look of its own, the Design check, the browser check, DESIGN.md and the export.

## Avoid the AI look

Models drift to the statistical middle of the web, and readers now recognise it. The Designer's **Design check** (in the Comments panel) flags most of these automatically; check your page against the list before you finish.

**Copy**
- Stock phrases: unlock, unleash, seamless, elevate, empower, revolutionize, supercharge, next-level, cutting-edge, world-class, effortless, streamline, all-in-one, "transform your…", "in today's fast-paced…" (Polish: odblokuj, rewolucyjny, bezproblemowo, innowacyjne/kompleksowe rozwiązania, "na wyższy poziom").
- Invented numbers: "10,000+ teams", "99.9% uptime", "10x faster". Use only figures the project gives you; otherwise drop the `stats` section.
- Emoji as icons or bullets; fake testimonials and logo strips of companies the project never named.
- Generic buttons ("Get started", "Learn more", "Dowiedz się więcej"): name the action and the result ("Book a site visit", "See the March menu").
- The same sentence twice (hero lead repeated in the call to action).

**Structure**
- The stock skeleton: hero → logo strip → three feature cards → pricing → call to action. Lead with the product itself or the strongest real proof; reorder or drop what the content doesn't need.
- Three equal cards in a row (`features` with `cards` and exactly 3 items).
- A small label (`eyebrow`) above every heading, and "A · B · C" strings in labels. Keep one or two eyebrows where they add information.
- An empty hero image placeholder: use a real image path, or the `poster` / `minimal` hero.

**Style**
- First wave: purple or indigo gradients, Inter for everything, glass and glow without a reason, gradient or chrome headline text.
- Component-library signatures: spotlight bento tiles, bento grid plus a logo marquee, big rounded cards with the same soft shadow in every section ("SaaS card kit"), the same fade-up on every section.
- More than one or two expressive effects at once (animated background + glass + headline effect + rich motion): keep the one that fits the brand.
- Second wave (what models produce when told "don't look like AI"): cream paper + high-contrast serif + terracotta/orange accent ("warm editorial"), near-black + one acid green or vermilion accent ("dark signal"), newspaper layouts for content that isn't news.
- These styles are fine when they suit the brand: choose them on purpose and say why, never as the default.

**Accessibility** (the Design check reports these too)
- Text at least 4.5:1 contrast on its background, including grey leads and captions and the text on buttons. When you set `overrides.accent` or `overrides.bg`, check that the style's text and button colours still read on it.

## Review comments

The user can pin comments to any element in the Designer and send them all to you at once. Each comment has:

- `section`: the section id, `__brand` for the page brand (`brand.name` / `brand.logo`), or empty for the whole page.
- `path`: the prop path inside that section's `props` (`title`, `items.1.text`, `images.0.src`); empty means the whole section.
- `quote`: what the element said when the comment was written, to find it if ids or order changed.
- `text`: what to change. `by: "check"` marks comments created from a Design check finding.

To resolve them: make the change each comment asks for (touch nearby content only when the comment needs it), then set `"status": "resolved"` and add `"reply"`: one short sentence saying what you changed. If you can't or shouldn't do it, keep `"status": "open"` and explain why in `reply`. Save the file once at the end; the Designer reloads and shows your replies on the pins.
