# Mindbase memory: how the engine works

Code: `memory-engine/`. No external dependencies: Node 22.5+ with the built-in `node:sqlite`. Why it is designed this way, and how it compares with other systems: [MEMORY-RESEARCH.md](MEMORY-RESEARCH.md).

## Overview

```
 Claude (chat) ──MCP stdio──► mcp-server.mjs ──► MemoryStore (store.mjs)
                                                   │        │
                       memory/**/*.md  ◄── write ──┘        └──► .mindbase/memory.db (SQLite + FTS5, rebuildable)
                       memory/INDEX.md ◄── generated            .mindbase/memory-history/<id>/<time>.md (versions)
 Mindbase UI ──HTTP──► server/index.mjs (/api/projects/:id/memory/*) ──► MemoryStore
```

- **Source of truth:** Markdown files in `memory/`. You can write them by hand, in Obsidian or in Filamental. `sync()` indexes changed files by mtime and size, and drops deleted files from the index.
- **Index:** `.mindbase/memory.db`. Delete it and it rebuilds itself on next use.
- **History:** before every change to a note, the engine saves a copy in `.mindbase/memory-history/`.
- **At the start of a chat:** Mindbase starts the `memory` MCP server for every chat (`--mcp-config`) and adds a memory brief, within a token budget, to the system prompt. The `mcp__memory` tools are allowed without asking.

## Note format

```markdown
---
id: payments-with-stripe
title: Payments with Stripe
type: decision
space: business
tags: [payments, high]
status: active
importance: 4
confidence: certain
pinned: true
private: false
source: claude
created: 2026-12-09T14:00:00.000Z
updated: 2026-12-09T14:00:00.000Z
valid_from: 2026-12-09
---
We chose Stripe because it supports local payment methods. Rejected: PayU (documentation).

## Observations
- [fact] Fee 1.4% + 0.25 EUR #costs

## Relations
- depends_on [[Business account]]
- relates_to [[Shop]]
```

| Field | Meaning |
| --- | --- |
| `type` | note type from the schema (decision, knowledge, problem, idea, resource, person, preference, research, session, hub); sets the shape in the graph and the place in the brief |
| `space` | a big area of the project; by default the first folder inside `memory/` |
| `status` | active, draft (lower weight), outdated, archived (the last two are left out of default search) |
| `importance` | 0–5; affects ranking and the order of decisions in the brief |
| `confidence` | certain, likely, hypothesis |
| `pinned` | the note is always in the brief |
| `private` | Claude never sees it, neither in search nor in the brief |
| `valid_from` / `valid_to` | the period in which the knowledge was true |
| `supersedes` / `superseded_by` | the chain of versions of a piece of knowledge |
| `aliases` | other names that `[[link]]` resolves |

In the body:

- `- [category] text #tag` is an **observation**;
- `- relation_type [[Title]]` is a **typed relation**;
- `[[Title]]` inside a sentence is a **mention**.

Code blocks are skipped, and `- [ ]` (tasks) are not observations. The format is compatible with Basic Memory. Polish values from older projects (e.g. `decyzja`, `aktywna`, `zależy_od`) are read as their English equivalents.

## Mind map

The default memory view is a mind map, and it is the memory itself, not a picture of it: every node is a note in
memory/ or a goal or task in PROJECT.md, so edits on the map are what Claude reads through the memory_* tools.

- Branches: Goals (PROJECT.md), one per space, Research (research/), Claude memory (Claude Code auto-memory).
  A note of type `hub` with `part_of [[PROJECT]]` names its space's branch.
- Nesting: a note with `part_of [[Other note]]` (or `part_of [[a goal]]`) hangs under it.
- Editing: Tab adds a child (a note, a goal or a task), Enter a sibling, F2 renames (the old title stays as an alias so
  links keep working), Del archives, Space folds; dragging a note onto another node moves it (space and part_of).
- Right-click: "Expand with Claude" asks Claude to add notes under a branch, "Summarise with Claude" reviews it.
- Fold state and the view are kept per project in the app; everything else is in the notes.

## Schema

The default schema is in `memory-engine/schema.mjs`. A project extends it in `.mindbase/memory-schema.json`; the easy way is **Memory → Schema → Add**. The schema has types, spaces, relations and tag groups. Each entry has a description that Claude gets from `memory_schema` and in the tool descriptions. Values outside the schema are accepted: the schema suggests, it never blocks.

## MCP tools

| Tool | What it does |
| --- | --- |
| `memory_brief` | a brief: pinned, related to the task, decisions, open problems, recent changes, within a token budget |
| `memory_search` | hybrid ranking with space, type and tag filters; leaves out outdated and private notes by default |
| `memory_read` | a whole note with relations and backlinks; takes a title, an alias or an id |
| `memory_write` | a new note; if the same title exists, it refuses and returns similar notes |
| `memory_update` | append, new body, observations, relations, tags, status, space; the previous version goes to the history |
| `memory_supersede` | a new version of a piece of knowledge; the old note becomes outdated, gets `valid_to` and a link to its successor |
| `memory_link` | a relation between notes |
| `memory_list` | a list with filters |
| `memory_schema` | types, spaces, relations and tags, with note counts |
| `session_search` | full-text search over every past chat of the project (user and Claude messages, with dates) |
| `user_profile_read` | the user profile `~/.mindbase/USER.md`, shared by all projects |
| `user_profile_update` | add facts about the user to a section of USER.md; `replaces` drops facts that are no longer true |

After every write `INDEX.md` is generated again: notes grouped by space and type, and a separate list of outdated notes.

## Search ranking

1. The query is normalised: lower case, diacritics removed (also ł→l), and a light Polish stemmer. Each word becomes a prefix term in FTS5, and words are joined with OR. English text works the same way, without the stemming.
2. BM25 with column weights: title 4, tags 2, body 1. The score is normalised to the best hit.
3. The final score is a weighted sum:

   | Signal | Weight |
   | --- | --- |
   | text (BM25) | 0.50 |
   | title | 0.15 |
   | recency (decay e^(-days/60)) | 0.10 |
   | importance (importance/5) | 0.10 |
   | pinned | 0.08 |
   | graph neighbourhood | 0.07 |

   The graph signal is a share of the text score when a note links to one of the 5 best hits, or is linked from one.
4. Drafts get 80% of their text score.

### Meaning (embeddings)

`memory_search` runs `hybridSearch`: the keyword ranking above plus a vector ranking.

- Model: `Xenova/multilingual-e5-small` (q8, 384 dimensions) through `@huggingface/transformers` and ONNX Runtime, on the CPU. It is downloaded once into `~/.mindbase/models` (about 130 MB) by a background process at app start. Nothing is sent anywhere.
- Each note is embedded from its title, tags and the first 1800 characters of the body (`passage:` prefix); vectors are stored in the `vectors` table with a content hash and recomputed only when the note changes.
- The query is embedded with the `query:` prefix; similarity is the dot product of normalised vectors.
- The two rankings are merged with reciprocal rank fusion (k = 60). A note found only by meaning must have similarity ≥ max(0.78, best − 0.07), so unrelated notes do not leak in. Each hit says how it was found (`keywords`, `meaning`, `both`).
- Until the model is loaded, search is keyword-only and says so.

### Past chats

Transcripts in `.mindbase/sessions/*.jsonl` are indexed incrementally (by byte offset) into the FTS5 table `turns_fts`. `session_search` returns the best chats with the matching lines.

### Automatic capture

`server/autocapture.mjs`: after a turn of 400+ characters in which Claude did not call a memory write tool, Haiku reads the exchange, the 6 most related notes and USER.md, and returns at most 3 notes and 3 user facts as JSON. A note that names an existing title in `supersedes` replaces it through `memory_supersede`. Auto notes have `source: auto` and `confidence: medium`. Setting: `memory.autoCapture`.

**Memory → Search** shows the breakdown of every score as bars. The weights are `WEIGHTS` in `store.mjs`.

## Brief

Section order: pinned, related to the task (when a query is given), decisions (by importance, then date), open problems, recently changed. Sections are added while they fit in the budget (estimate: about 3.6 characters per token). Set the budget per project in **Memory → Schema**; the default is 1200 tokens. The preview shows exactly what Claude gets.

## HTTP API (for the UI and extensions)

| Method and path | Description |
| --- | --- |
| `GET /api/projects/:id/memory` | the graph for the views: nodes, links with relation types, the plan |
| `GET /api/projects/:id/memory/schema` | schema and statistics |
| `PUT /api/projects/:id/memory/schema` | save schema extensions |
| `GET /api/projects/:id/memory/search?q=&all=1` | results with the ranking breakdown |
| `GET /api/projects/:id/memory/brief?budget=` | brief preview |
| `GET /api/projects/:id/memory/history?note=` | versions of a note |
| `GET /api/projects/:id/memory/version?note=&version=` | the text of one version |
| `POST /api/projects/:id/memory/note` | `{ref, patch}` updates a note, `{title, body, …}` creates one |
| `POST /api/projects/:id/memory/reindex` | regenerate the index |

Extensions use the same engine through `mindbase.memory.*`; see [EXTENSIONS.md](EXTENSIONS.md).

## Tests

```
npm test
```

16 tests cover:

- normalisation and the stemmer;
- frontmatter and body syntax;
- writing, reading by title and alias, backlinks;
- deduplication;
- search with inflection, skipping outdated and private notes, and resistance to query injection;
- ranking;
- superseding with history;
- updates;
- syncing hand-written files and files without frontmatter;
- the brief budget;
- index generation;
- the graph;
- rebuilding the index after the database is deleted.

A test with a real Claude Haiku over MCP passes, but it is not in the automatic suite because it costs tokens.

## Limitations

- The embedding model is small; for long notes only the first 1800 characters count toward meaning.
- Automatic capture uses a model call per qualifying turn (Haiku, a few cents per hundred turns); turn it off in Settings if you prefer to save memory by hand.
- The stemmer is heuristic. It sometimes joins different words with the same stem; ranking usually sorts that out.
- Provenance is recorded for the whole note (`source`, `session`), not for single lines.
