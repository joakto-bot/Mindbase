---
name: rapid-scaffold
description: Pick a stack and scaffold a deployable full-stack app in minutes (Next.js or Vite + a hosted database/auth), with env setup and folder layout. Use when starting a new hackathon or prototype codebase.
metadata:
  pack: hackathon
  version: 1
---
# Rapid scaffold

Choose boring, well-documented tools the team already knows. Novel tech is a risk, unless it is the sponsor prize.

## Default stacks
| Need | Pick |
| --- | --- |
| Web app with API | Next.js (App Router) + TypeScript + Tailwind, deploy on Vercel |
| SPA + separate API | Vite + React + TS; API in Hono/Express or FastAPI |
| Data + auth in one | Supabase (Postgres, auth, storage, realtime) or Firebase |
| Python ML backend | FastAPI + uvicorn, deploy on Render/Fly/Railway |
| Mobile | Expo (React Native) or a responsive PWA |

## Steps
1. Create the app with the official generator (`npx create-next-app@latest`, `npm create vite@latest`), TypeScript on.
2. Add the UI kit only if it saves time (shadcn/ui components are copy-in and easy to restyle).
3. `.env.local` + `.env.example` with every key name; never commit real keys. Add `.env*` to `.gitignore` except the example.
4. A `scripts/seed` that fills realistic demo data.
5. Deploy the empty app now (see the deploy skill). Wire the domain/URL into `HACKATHON.md`.
6. Add a health route (`/api/health`) and check it after each deploy.

## Layout (Next.js)
```
app/            routes and pages
app/api/        server routes
components/     UI pieces
lib/            clients (db, ai, payments), helpers
scripts/        seed, one-off tasks
public/         images, demo assets
```

## Speed habits
- One repo, trunk-based, commit small and often.
- Prettier + ESLint defaults; no custom config debates.
- Copy patterns from official examples rather than inventing.
- Keep secrets server-side; call third-party APIs from server routes.
