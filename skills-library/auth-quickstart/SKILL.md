---
name: auth-quickstart
description: Add sign-in to a prototype in under an hour (Supabase Auth, Clerk, Auth.js/NextAuth, Firebase) with demo accounts and protected routes. Use when an app needs users or login.
metadata:
  pack: hackathon
  version: 1
---
# Auth quickstart

## Decide first: do you need auth for the demo?
If the judged value does not depend on users, skip it: one seeded demo user, a "Continue as Maria" button. Add real auth only when identity is part of the story.

## Fast options
| Option | Best for | Notes |
| --- | --- | --- |
| Supabase Auth | Supabase stack | email magic link, OAuth, row level security ties data to `auth.uid()` |
| Clerk | Next.js, polished UI fast | drop-in components, generous dev tier |
| Auth.js (NextAuth) | Next.js, own DB | GitHub/Google OAuth in minutes |
| Firebase Auth | Firebase stack, mobile | anonymous auth is handy for demos |

## Steps
1. Install the provider SDK, set keys in `.env.local` and the host.
2. Add sign-in/sign-out UI and a session hook.
3. Protect server routes: check the session on the server, never trust a client flag.
4. Create 2–3 demo accounts with realistic names and seeded data; put credentials in `DEMO.md` (not in the repo if it is public).
5. For OAuth, add the deployed URL to the provider's allowed redirect URLs before the demo.

## Pitfalls
- OAuth redirect mismatch on the deployed domain is the classic demo-day failure: test sign-in on the production URL.
- Email magic links can land in spam or take minutes: prefer password or OAuth for the live demo.
- With Supabase, enable RLS and write policies, or anyone can read all rows with the anon key.
