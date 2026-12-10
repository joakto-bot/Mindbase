---
name: test-the-demo-path
description: Write a small end-to-end test (Playwright) that walks the exact demo path and run it before every demo and deploy. Use when the demo must not break or after risky changes.
metadata:
  pack: hackathon
  version: 1
---
# Test the demo path

Do not aim for coverage. Protect the 3 minutes that matter.

1. `npm init playwright@latest` (or add `@playwright/test`).
2. One spec `e2e/demo.spec.ts` that follows `DEMO.md` step by step: open URL, sign in with the demo account, do the core action, assert the wow result appears (text, count, image).
3. Use `getByRole`/`getByText` locators; avoid brittle CSS selectors.
4. Allow realistic timeouts for AI steps; run with `DEMO_MODE=1` for a deterministic variant too.
5. Run against production: `BASE_URL=https://… npx playwright test`.
6. Add `npm run test:demo` and run it after each deploy and 15 minutes before judging.

A failing run during the freeze means: revert, do not debug on stage.
