---
name: security-sanity-check
description: Run a fast security pass on a prototype before it goes public: secrets, client-exposed keys, auth checks, injection, CORS, rate limits, dependency issues. Use before deploying publicly or sharing a repo.
metadata:
  pack: hackathon
  version: 1
---
# Security sanity check

## Secrets
- `git grep -nE "(sk_|api[_-]?key|secret|token|password)"` and check history if the repo will be public. Rotate anything that leaked.
- Only intentionally public keys in client code (framework prefix like `NEXT_PUBLIC_`). Never AI/DB service keys.

## Server routes
- Check the session/ownership on every route that reads or writes user data.
- Validate input (zod/pydantic); parameterized SQL; escape output (no `dangerouslySetInnerHTML` with user data).
- Rate limit expensive routes (AI calls, email, uploads) per IP/user.
- Uploads: size and type limits; store outside the web root or in object storage.

## Platform
- Database row level security on (Supabase) or server-only DB access.
- CORS allows only your origin.
- Dependencies: `npm audit --omit=dev` / `pip-audit`; update criticals.

## AI-specific
- Treat model output as untrusted: never execute it or render it as HTML without sanitizing.
- Prompt injection from retrieved documents: tools that act on the world need confirmation.
- Cap tokens and spend per user.
