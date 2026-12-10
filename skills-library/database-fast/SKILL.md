---
name: database-fast
description: Design and set up a database for a prototype fast: schema-first tables, migrations, seed data, typed client (Supabase/Postgres, SQLite/Turso, Prisma, Drizzle). Use when the app needs to store data.
metadata:
  pack: hackathon
  version: 1
---
# Database fast

## Choose
- **Supabase/Neon Postgres**: hosted, SQL, JSON, full text and pgvector for AI search.
- **SQLite (local) / Turso (hosted)**: zero-setup, great for single-user demos and edge.
- **Firestore**: if already on Firebase; model around queries.

## Schema first (10 minutes)
Write the tables as a short list before code: entity, key fields, relations. Keep it to what the demo path touches. Add `created_at` everywhere and `user_id` where data is per user.

## Tools
- **Drizzle** or **Prisma** for typed queries and migrations; or plain SQL files in `db/migrations/` with the Supabase CLI.
- Generate types from the schema; do not hand-write them.

## Seed
`scripts/seed.ts` inserts realistic records (names, dates over the last weeks, varied values) so charts and lists look alive. Make it idempotent (truncate demo tables first) and run it before every demo.

## Performance and safety basics
- Index the columns you filter/sort by on the demo path.
- Paginate lists (limit 50).
- Parameterized queries only; never string-build SQL from input.
- Row level security or server-side checks for per-user data.
