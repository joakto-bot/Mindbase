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

## Next (backlog for goal 5)

- DESIGN.md with numeric tokens as a mandatory direction step before UI code in general web/app builds, not only the Designer.
- Screenshot review loop (Electron or Playwright) that runs the Design check rules plus visual critique.
- Generate 3 variants in different styles and let the user pick.
- Evaluate Impeccable `detect` as a CI gate for built sites.
