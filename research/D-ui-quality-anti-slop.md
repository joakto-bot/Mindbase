# D. Generated UI quality: why AI pages look generic (digest, 2026-12-10)

Digest of the report "AI, które robi ładne strony i GUI, a nie AI slop" that the user shared on 2026-12-10 (state of 10 Dec 2026). The full report covers open-source design skills, MCP servers, example databases and style libraries; this file keeps what matters for Mindbase and what we did with it. Star counts and licences in the report come mostly from mirror sites and are marked unverified there.

## Main conclusions

- **Cause:** models sample the statistical centre of the web ("distributional convergence", Anthropic, Nov 2025). Without direction they default to Inter, purple gradients on white, minimal motion.
- **A skill alone is not enough.** What works is: one direction skill + one DESIGN.md with numbers (4–6 colours, 2 fonts, type scale, spacing, radii, one shadow, motion durations) + a screenshot loop in a real browser (render → screenshot → critique → fix only the worst problem).
- **Content first:** real texts, data and button actions before any UI; no invented numbers or filler labels.
- **Several variants at once** in different styles, chosen by a human, beat one "safe" result.
- **Deterministic detection works** (Impeccable has 59 rules, Hallmark a 65-point test, kill-ai-slop 35 patterns) and can gate CI.

## Two waves of slop

1. **First wave:** purple/indigo gradients, Inter only, hero → pill badge → 2 buttons → logos → 3 cards → pricing → CTA, `rounded-2xl` with the same shadow everywhere, glassmorphism without reason, the same fade-up in every section, empty copy with invented numbers, emoji as icons.
2. **Second wave** (what models do when told "don't look like AI"): "warm editorial" (cream ~#F4F1EA, contrast serif, terracotta ~#D97757), "dark signal" (near-black + one acid green or vermilion accent), "newspaper cosplay" on non-news content, "SaaS card kit", "template chrome" (spaced small caps above every heading, "A · B · C" strings, mono only in tiny labels).

## Tools worth evaluating for Mindbase (goal 5)

- Direction skills: `pbakaus/impeccable` (Apache-2.0, `detect` usable in CI), `Leonxlnx/taste-skill` (MIT, headless Chrome check; expensive), `anthropics/skills` frontend-design.
- Audit: `vercel-labs/agent-skills` → web-design-guidelines (accessibility, focus, forms).
- Animation: `greensock/gsap-skills`.
- Style libraries with strong character: 98.css / XP.css / 7.css / system.css, NES.css, TuiCss, WebTUI, Tufte CSS, Paper Shaders (Apache-2.0).
- Security: skills are code the agent runs. Snyk ToxicSkills (Feb 2026) found vulnerabilities in 36.8% of 3,984 skills and 76 malicious payloads. Install only from original repos, pin commits, read SKILL.md and scripts, never auto-approve Bash for skills.

## Done in Mindbase (Designer 1.4.0)

- **Design check** (`extensions/designer/ui/review.js`): deterministic rules for sample copy and brand, stock phrases (EN + PL), emoji, invented round numbers, generic buttons, long headlines, "A · B · C" labels, eyebrows everywhere, the stock skeleton, three equal cards, empty hero images, duplicated sentences, and the warm-editorial / dark-signal / violet-gradient / Inter-only palettes.
- **Comments pinned to elements**, sent to Claude in one request, resolved with a reply on each pin; design-check findings can be pinned as comments.
- **Designer skill:** content-first steps, an "Avoid the AI look" list (both waves) and the comment protocol.
- **Default:** new Classic designs start in Swiss instead of the warm-editorial `editorial` style.

## Done in Mindbase (Designer 1.5.0, 2026-12-12, second pass over the same report)

- **AI-look marks** on 12 styles (`ai` field in catalog-styles.js with the reason): editorial, terracotta, saas-clean, cinema-dark, midnight, oled-dark, terminal, glass-aurora, gradient-mesh, bento-pro, liquid-chrome, newspaper. Picker shows an *AI look* badge and ranks them last in recommendations; CATALOG.md and the skill forbid them on `auto`; no layout starts in one (except terminal and newspaper layouts, where they are the point).
- **Six styles from the report's style map**: Mac System 6 (1-bit), Windows XP, DOS text mode (Turbo Vision), Tufte handout, Halftone zine (dither/halftone instead of a purple mesh), Cold editorial (magazine without the cream). 97 styles.
- **Design check**: WCAG contrast of text, grey text and button text; flagged style; glass; gradient/chrome headline text; 3+ stacked effects ("one technique per page"); SaaS card kit (radius ≥12 + soft shadow on cards); bento + logo marquee; newspaper cosplay (newspaper look without posts/text).
- **Renderer**: scroll reveals cycle four entrances (rise, fade, slide, wipe) instead of one fade-up everywhere; visible focus outline on links, buttons and inputs. Six catalogue styles had grey or button text below AA and were fixed.
- **Compare 3 directions** (Page panel): the page in three contrasting styles side by side (light/dark × serif/sans/mono, never a flagged style), Shuffle, click to apply.
- **Export DESIGN.md** (Page panel): tokens (colours with contrast, type scale, spacing, radius, shadow, motion) plus do/don't rules; the skill and the Design mode prompt read DESIGN.md first. This is the first part of the "design-direction step".
- Skill: reference first (DESIGN.md, or a screenshot mapped to the nearest style + overrides, like Hallmark's study mode), three directions when open, accessibility.

## Done in Mindbase (UI Quality extension 1.0.0, 2026-12-12)

- **Direction step for every UI build**: the `ui-quality` skill runs three phases (direction → build → check). Phase 1 calls `ui_direction`; without DESIGN.md it asks for three contrasting directions and writes DESIGN.md from a template with numbers. The skill carries the report's style map with libraries (98.css, system.css, TuiCss, Tufte CSS, Paper Shaders…) and the first- and second-wave AI-look list.
- **Deterministic check** (`ui-check.mjs`, our own Impeccable-`detect`-style linter, no dependencies): copy, emoji, invented numbers, generic buttons, "A · B · C", logo strips, placeholder images, violet gradients, gradient text, glass, card kit, eyebrow labels, same fade-up, left stripes, icon tiles, Inter only, warm editorial and dark signal (both colours in one file), removed focus outlines, images without alt, clickable divs. CLI exit code makes it a CI gate.
- **Screenshot loop without Playwright**: `ui_screenshot` renders local dev-server URLs or project HTML files in Mindbase's own Chromium (offscreen, sandboxed, in-memory session, file access limited to the project), turns animations off, scrolls once to trigger reveals, and returns images plus an audit: horizontal overflow, low-contrast text (computed colours over solid backgrounds), fonts in use, tap targets under 44px, images without alt, the same animation on many elements, console errors and failed requests.
- Impeccable itself was not installed: the report's security findings (skills as executable code) and the overlap with our own rules made a built-in check the safer choice.

## Next (backlog for goal 5)

- DESIGN.md with numeric tokens as a mandatory direction step before UI code in general web/app builds, not only the Designer.
- Screenshot review loop (Electron or Playwright) that runs the Design check rules plus visual critique.
- Generate 3 variants in different styles and let the user pick.
- Evaluate Impeccable `detect` as a CI gate for built sites.
