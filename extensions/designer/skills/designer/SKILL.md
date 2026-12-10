---
name: designer
description: Write or edit Mindbase Designer pages (*.design.json). Use when the user asks to design, restyle or write copy for a page made with the Designer, or uses the Design chat mode.
---

# Mindbase Designer pages

A design is a JSON file, usually `designs/<name>.design.json`. The Designer renders it live and exports standalone HTML. Edit the file directly; the open editor reloads when you save.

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
  "sections": [{ "id": "a1b2c3d", "type": "hero", "props": { } }]
}
```

- `brand`: the one name and logo of the product, company or person, shown in the navigation, footer, browser and terminal chrome, page title and favicon. `logo` is an image path or URL; empty means a monogram of the initials in the style's accent colour. `show`: `both`, `logo` (mark only, for logos that contain the name) or `name`. Write `{brand}` in any text instead of repeating the name, so a rename updates the whole page. Leave `brand` empty in `nav` and `footer` sections so they follow the page brand. For personal pages the brand is the person's name.
- `layout`: how the page is built, for example `classic`, `sidebar`, `bento`, `slides`, `newspaper`, `docs`, `link-in-bio`, `desktop`, `terminal`. Missing means `classic`.
- `preset`: the style (colours, fonts, shapes, effects), for example `browser-default`, `swiss`, `editorial`, `saas-clean`, `neo-brutal`, `glass-aurora`.
- **CATALOG.md** in this folder lists all 42 layouts and 91 styles with level, tone, use and mood. Read it before choosing. Any layout works with any style.
- `overrides` are optional; leave a value empty to use the style. `density`: `compact`, `regular`, `airy`.
- Keep every existing `id`. New sections get a short random id (7 lowercase letters/digits).
- Leading `banner` and `nav` sections and a trailing `footer` form the page frame (for example the sidebar in `sidebar` and `dashboard`); keep them first and last.

## Choosing layout and style

1. Layout from the job of the page: one action → `coming-soon`, `link-in-bio`, `bizcard`; selling → `saas`, `classic`, `shop`, `compare`; showing work → `portfolio`, `pinboard`, `bento`, `horizontal`; reading → `article`, `book`, `docs`, `newspaper`, `magazine`; app-like → `dashboard`, `desktop`, `browser`, `terminal`; venue → `local`, `menu`.
2. Style from audience and mood: match `fit` (industry) and `tags` (feeling) in CATALOG.md, prefer the layout's recommended styles when nothing else decides.
3. Level: 1 is deliberately naive, 3 is everyday professional, 5 has glass, depth and motion. Serious businesses (legal, medical, finance) usually want 2–3.
4. If the user wrote `auto`, choose, then say in one line which layout and style you picked and why.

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

1. Read PROJECT.md and `memory_search` the product, audience and tone first.
2. Copy must be specific: real nouns, numbers, places and outcomes from the project. No "Unlock your potential", "Seamless", "Revolutionize", no emoji.
3. Headlines short (4–10 words), one idea each. Leads one or two sentences.
4. Pick the layout and style that fit the brand (see above), then vary rhythm: not every section centered, mix `rows` and `numbered` features, use `editorial` heroes for content brands and `split` for products.
5. Start from the layout's starter sections (CATALOG.md says what each layout contains). 6–9 sections is usually right: nav, hero, proof (logos or stats), 1–2 explanatory sections, a testimonial, a call to action, footer.
6. Keep the JSON valid (double quotes, no trailing commas, no comments).
