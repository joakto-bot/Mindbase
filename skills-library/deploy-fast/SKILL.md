---
name: deploy-fast
description: Deploy a web app or API publicly in minutes (Vercel, Netlify, Cloudflare Pages, Render, Fly.io, Railway), with env vars, a smoke test and a rollback path. Use when the app must be reachable by URL.
metadata:
  pack: hackathon
  version: 1
---
# Deploy fast

## Pick the host
| App | Host | Command |
| --- | --- | --- |
| Next.js / static / Vite | Vercel | `npx vercel` then `npx vercel --prod` |
| Static / Vite / Astro | Netlify or Cloudflare Pages | `npx netlify deploy --prod` / `npx wrangler pages deploy dist` |
| Node/Python API, long jobs | Render, Railway or Fly.io | connect the repo, or `fly launch` |
| Database | Supabase, Neon, Turso | create in the dashboard, copy the URL to env |

## Steps
1. Build locally once (`npm run build`). Fix errors before pushing.
2. Set every env var in the host's dashboard/CLI (match `.env.example`). Public client vars need the framework prefix (`NEXT_PUBLIC_`, `VITE_`).
3. Deploy. Open the URL in a private window. Run the demo path.
4. Smoke test: `curl -fsS <url>/api/health`.
5. Write the URL into `HACKATHON.md` and the README.

## Gotchas
- Serverless timeouts (often 10–60 s): long AI jobs need streaming, background jobs or a non-serverless host.
- CORS: call third-party APIs from your server routes, not the browser.
- Case-sensitive imports break on Linux hosts though they work on Windows/macOS.
- Free tiers sleep: hit the URL 2 minutes before the demo.
- Keep the previous deployment: Vercel/Netlify have instant rollback; note how.
