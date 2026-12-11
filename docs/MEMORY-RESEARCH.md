# Persistent memory for agents: how the systems on the market work

As of December 2026. The code was read from current repositories (clones from 4–8 December 2026): mem0, Graphiti, Letta (letta-code), Cognee, claude-mem, Basic Memory and the official `memory` server from modelcontextprotocol/servers. MindCorpus has no public code, so its description is based on what mindcorpus.org says. At the end: what Mindbase's memory takes from each, and why, then what studies from 2024–2026 measured about agent memory and agent setup.

Each system is broken down into the same stages:

1. **Capture**: where memories come from.
2. **Processing**: extraction, deduplication, linking.
3. **Storage.**
4. **Retrieval.**
5. **Injection**: how memories reach the model.
6. **Change and forgetting**: how knowledge that is no longer true is handled.

## Summary

| System | Capture | Processing | Storage | Retrieval | Into context | Changing knowledge |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Code auto-memory | the model writes files | none | Markdown in ~/.claude/projects | the model reads files | MEMORY.md loaded at start | by hand |
| Official `memory` server | MCP tools | none | one JSONL file (graph) | substring in name, type and observations | `read_graph` returns everything | deletion |
| Basic Memory | MCP tools and by hand | Markdown parser | .md files, SQLite/Postgres index | FTS + vectors, graph context up to 5 hops | `build_context` on demand | file edits |
| mem0 | `add()` from the conversation | LLM extracts facts and deduplicates | vector store + entity store | semantic + BM25 + entity boost | `search()` results | new facts appended, expiry |
| Graphiti / Zep | episodes | LLM: entities, edges, contradiction resolution | graph (Neo4j/FalkorDB) | BM25 + vectors + BFS, rerankers | search results | bi-temporal edge invalidation |
| Letta | the agent edits itself | background reflection | .mdx blocks in git | agent tools | core blocks always in context | the agent overwrites, git keeps history |
| Cognee | `add` → `cognify` | chunking, entity graph, ontologies | graph + vectors | many strategies, including rules without an LLM | LLM answer with context | `forget` on datasets and items |
| claude-mem | hooks on every tool | LLM observer writes XML | SQLite + FTS5 (optionally Chroma) | FTS and a viewer | injected on SessionStart | session summaries |
| MindCorpus | import of chats, notes, files | background agents tag, sort and link | local Markdown | words, meaning, time, connections | MCP | versions, nothing overwritten |

## 1. Claude Code auto-memory (built in)

**How it works.** The folder `~/.claude/projects/<path>/memory/` holds one-fact files and a `MEMORY.md` index. The index is loaded into context at start; the model reads the rest with the Read tool.

**Pros.** No infrastructure at all. Everything can be read and fixed by hand.

**Cons.**
- No search; the model has to know which file to open.
- The index grows without a limit and costs tokens in every session.
- No types, relations or validity dates.
- Memory is tied to the folder path, not to the project.

**In Mindbase.** Mindbase shows this memory in the graph as the "Claude memory" group, but keeps its own.

## 2. The official `memory` MCP server

**Capture.** Nine tools: `create_entities`, `create_relations`, `add_observations`, `delete_entities`, `delete_observations`, `delete_relations`, `read_graph`, `search_nodes` and `open_nodes`.

**Storage.** The whole graph (entities with a type and a list of observations, from–to–type relations) lives in one JSONL file. Every operation reads it and writes it again.

**Retrieval** (`index.ts`, around line 1677). `search_nodes` only checks whether the query occurs as a substring of the name, the type or an observation. No ranking and no inflection: "payments" does not find "payment".

| Step | Pro | Con |
| --- | --- | --- |
| Entities + observations + relations | clear data model | observations are loose sentences without dates or sources |
| JSONL | zero dependencies | with thousands of entities every operation rewrites the whole file |
| `read_graph` | the full picture | dumps the whole graph into context, which kills the token budget for a large memory |
| Substring search | predictable | no ranking, inflection or synonyms |
| Deletion | simple | history is lost; nobody knows what was true before |

## 3. Basic Memory

**Capture.** MCP tools (`write_note`, `edit_note`, `move_note`, …) or plain file edits. Sync watches the folder.

**Format** (`markdown/plugins.py`):

- observation: `- [category] content #tag (context)`;
- relation: `- relation_type [[Target]]`;
- `[[link]]` in the text is a loose connection;
- frontmatter carries the title, type and tags.

**Storage.** The .md files are the source of truth. The index in SQLite or Postgres (entity, observation, relation and FTS tables) can always be rebuilt. Vectors are optional: fastembed, OpenAI, LiteLLM, pgvector or Milvus, plus a reranker.

**Retrieval.** Text, vector and hybrid modes with filters by type, metadata and time. `build_context` takes a `memory://…` address and returns the note together with the notes reachable through relations, up to 5 hops, within a time window.

| Step | Pro | Con |
| --- | --- | --- |
| Markdown as the truth | readable, works with Obsidian and git | quality depends on how the agent writes |
| Observation and relation syntax | structure without a separate database | the agent has to know it (extra instruction tokens) |
| Rebuildable index | resilient | a lot of code and migrations (alembic), Python |
| Hybrid + vectors | good semantic hits | an embedding model to download, or a paid API |
| `build_context` with depth | graph context on demand | easy to fetch too much at depth 3+ |
| No automatic capture | full control, no background cost | if the agent does not write, the knowledge is lost |

## 4. mem0

**Capture** (`memory/main.py`, `_add_to_vector_store`):

1. Takes the last 10 messages of the session.
2. Embeds the new messages and finds the 10 most similar existing memories.
3. Sends the LLM the `ADDITIVE_EXTRACTION_PROMPT` (`configs/prompts.py`) with the new messages, the history, the existing memories (only for deduplication and linking) and the observation date.
4. The LLM returns JSON with a list of memories to add. In the current version ADD is the only operation; older versions and the 2025 paper described ADD/UPDATE/DELETE/NOOP.
5. New memories are embedded, and entities go to a separate store with links to the memories.

The prompt forces relative dates into absolute ones ("last week" is computed from the conversation date). One of the best practices on the market.

**Retrieval** (`utils/scoring.py`, `score_and_rank`):

- `score = (semantic + BM25 + entity_boost) / max_possible`;
- a threshold drops weak semantic matches before summing;
- BM25 runs on lemmas and is normalised with a sigmoid;
- the divisor changes depending on which signals are active.

| Step | Pro | Con |
| --- | --- | --- |
| Automatic LLM extraction | nothing to remember | cost and latency on every `add`, risk of invented facts |
| Deduplication against similar memories | fewer repeats | depends on embedding quality; only 10 candidates |
| Absolute dates | a memory keeps its meaning months later | needs the observation date |
| Short facts | cheap to inject | lose the "why" |
| Additive score with a threshold | stable, explainable ranking | needs a vector store |

## 5. Graphiti (Zep)

**Capture** (`graphiti.py`, `add_episode`). Each "episode" (a message, document or event) goes through these steps:

1. Fetch previous episodes as context.
2. The LLM extracts entities.
3. Classify entity subtypes.
4. Resolve entities against the graph (deduplication).
5. The LLM extracts edges, i.e. facts between entities, and resolves them.
6. Detect contradictions (`resolve_edge_contradictions` in `edge_operations.py`). An edge that the new fact invalidates gets `invalid_at` (when it stopped being true) and `expired_at` (when the system learned about it). Nothing is deleted.
7. Update entity summaries.

**Retrieval** (`search_config_recipes.py`). Ready recipes combine BM25, vector similarity and breadth-first graph search. Results go through a reranker: RRF, MMR, a cross-encoder or the distance from a given node.

| Step | Pro | Con |
| --- | --- | --- |
| Bi-temporality (`valid_at`/`invalid_at`/`expired_at`) | answers "what was true in March?" | a complex model |
| LLM entity and contradiction resolution | the graph does not duplicate, changes are tracked | several LLM calls per episode, slow imports |
| Rerankers | the best retrieval quality in this comparison | needs Neo4j or FalkorDB and an embedder |
| Entity summaries | a quick overview | a summary can lose details |

## 6. Letta (formerly MemGPT, now letta-code)

**Model.**
- Core memory blocks (`persona`, `human`; each with a label, a limit and a read-only flag) are always in context.
- The rest is a memory file system in `~/.letta/agents/<id>/memory`: .mdx files with frontmatter, with the tree trimmed to line and character limits.
- Memory is versioned in git (`memory-worktree-git.ts`).
- Reflection runs (`reflection-runs.ts`) tidy memory in the background, the successor of "sleep-time compute".

| Step | Pro | Con |
| --- | --- | --- |
| Core always in context | the agent always knows the most important things | a fixed token cost on every turn |
| The agent edits its own memory | memory evolves | drift, and good information overwritten |
| Git under the memory | full history, undo | diffs to review |
| Background reflection | consolidation without the user | extra model calls |
| Letta's own runtime | consistent | works only in their agent runtime |

## 7. Cognee

**Pipeline.**
- `add` takes the data.
- `cognify` chunks it, extracts entities and relations into a graph and computes vectors; an ontology can be given.
- `memify` enriches the graph.

**Retrieval** (`SearchType`). The default is `HYBRID_COMPLETION`: document chunks plus the entity neighbourhood, with an answer written by the LLM. `recall()` picks a strategy with rules and no LLM: a quoted phrase, a code question, "how many", a question with a date.

**Forgetting.** `forget` works on everything, a dataset or a single item, separately for data and for memory.

| Step | Pro | Con |
| --- | --- | --- |
| Ontologies | domain structure | someone has to write them |
| Many retrieval strategies | matches the type of question | cost is harder to predict |
| Rule-based strategy choice | cheap | rules can guess wrong |
| LLM answer | a ready answer | another model call and a risk of invention |

## 8. claude-mem

**Capture** (`plugin/hooks/hooks.json`). Hooks run on `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStop` and `SessionEnd`.

- After every tool use a separate "observer" model (Claude through the SDK) gets the call data and returns `<observation>` blocks (`sdk/prompts.ts`) with fields: type, title, subtitle, facts, narrative, concepts, files read and modified. It can also return `<skip_summary reason="noise"/>`.
- At the end of a turn a session summary is written with fields: request, investigated, learned, completed, next steps.

**Storage.** SQLite with `observations` and `session_summaries` tables and FTS5 with triggers. Plus a worker process and a web viewer.

**Into context.** The `SessionStart` hook injects project context through `additionalContext`, and `PreToolUse` adds file context before a file is read.

| Step | Pro | Con |
| --- | --- | --- |
| A hook on every tool | zero effort, nothing slips | an LLM call per tool, i.e. real tokens and cost |
| XML observer | structured, easy to search | noise: many small observations |
| Session summaries | good hand-over between sessions | written automatically, without judging importance |
| Injection at start | continuity | fixed cost; easy to exceed the budget |
| Worker + viewer | convenient | more moving parts that can break |

## 9. MindCorpus (no access to the code)

According to mindcorpus.org:

- **Entries.** Every entry is dated and stored in full. The machine's words are kept apart from the user's.
- **Knowledge organisation.**
  - From entries, agents create distilled notes, hubs for big topics, and named ideas and beliefs, each with evidence.
  - "Living files": every line points to the entries it came from.
  - Folders named after what you work on are proposed by agents; the user accepts or rejects them.
  - Spaces narrow search and answers.
- **Tagging** with ready sets or your own schema, with accuracy measured against the user's ratings.
- **Versions.** Every import and edit creates a dated version. Nothing is overwritten, and a later change is always visible.
- **Privacy.** Private entries never reach the assistant.
- **Visualisations.** A 3D brain (a point per note), topic waves over time, and tables of any two properties.
- **Access.** MCP for Claude Code, Codex and Cursor. Notes in Markdown in your own Obsidian vault.

The site does not describe the extraction, linking or clustering methods, the index format, or which models do which step. The strongest ideas are **per-line provenance**, **tagging schemas with measured accuracy**, **proposals to approve instead of silent changes** and **versions without overwriting**.

## Conclusions: the design of Mindbase's memory

Guiding principle: Claude is already in the loop. Mindbase does not add a second model that watches every step. Claude writes knowledge deliberately through tools, and the engine takes care of structure, deduplication, time, the token budget and retrieval. This is cheaper, and more precise than observer-based systems; that is a conclusion from the analysis, not a measurement.

| Decision | From | Why | What it avoids |
| --- | --- | --- | --- |
| Markdown as the source of truth, a rebuildable SQLite index | Basic Memory, Letta, MindCorpus | readable, works with git, Obsidian and Filamental; an index failure destroys nothing | a closed database (mem0, Graphiti) |
| `- [category] …` and `- relation [[X]]` syntax | Basic Memory | compatible with an existing tool, structure in plain text | a separate graph in JSONL |
| FTS5 with normalisation (no diacritics, a light Polish stemmer) | – | works offline at no cost; "płatności" finds "płatność" | substrings (official server); mandatory embeddings |
| Search by meaning: local multilingual-e5-small embeddings (384 dimensions, about 130 MB, downloaded once) merged with the keyword ranking by reciprocal rank fusion; keywords alone until the model has loaded | mem0, Basic Memory (hybrid search) | finds notes worded differently, in Polish and in English, offline and without a paid API | a cloud embedding API; search that stops working without vectors |
| Ranking: BM25 50%, title 15%, recency 10%, importance 10%, pinned 8%, graph neighbourhood 7% | mem0 (additive score), Graphiti (graph distance) | explainable; shown in the UI as bars | opaque ranking |
| Deduplication on write: similar notes go back to Claude, which decides | mem0 (search before add) | no extra LLM calls; the decision is made by the model that knows the context | automatic merging without control |
| `memory_supersede`: the old note gets `valid_to`, the outdated status and a link to its successor | Graphiti (invalidation), MindCorpus (no overwriting) | the history of decisions stays; default search skips outdated notes | deletion (official server) |
| A copy of the previous version on every change | MindCorpus, Letta (git) | every version can be read and compared | lost information |
| A memory brief at start within a fixed budget (1200 tokens by default) | Letta (core), claude-mem (SessionStart) | Claude knows the decisions right away, at a fixed, bounded cost | an unbounded index (auto-memory) |
| Pinned notes always in the brief | Letta (core blocks) | manual control over what is always in context | – |
| Private notes never reach Claude | MindCorpus | secrets and personal data stay with the user | – |
| Spaces, types, tag groups and relations in an editable schema | MindCorpus (Spaces, tag schemas) | organisation fitted to the project; Claude gets the schema's descriptions | rigid categories |
| INDEX.md generated automatically | MindCorpus (living files) | the table of contents is always current; nobody edits it by hand | a manual index that drifts |
| A "session" note at the end of bigger work | claude-mem (summaries) | hand-over without a hook on every tool | an LLM observer on every step |
| Cleanup on demand ("Clean up memory with Claude", Sonnet) | Letta (reflection), MindCorpus (proposals) | consolidation when it makes sense, with a list of changes | a fixed background cost |

**Deliberately not there (yet):**

- Automatic extraction from every step. It would be expensive, and reading the claude-mem code suggests it produces a lot of noise.
- Per-line provenance as in MindCorpus. For now provenance is per note: the `source` and `session` fields.

**A note on benchmarks.** LoCoMo and LongMemEval results published by vendors (mem0, Zep, Letta) are computed by the vendors themselves and are sometimes disputed. No quality comparison was run on those datasets. Mindbase's engine has functional tests (`memory-engine/store.test.mjs`, 16 tests) and a test with a real Claude (writing and searching through MCP). There is no comparative retrieval-quality benchmark.

## What studies of agent memory show (2024–2026)

A report the user shared on 2026-12-10 collects measurements from 2024–2026, many of them preprints, and the report read the papers through automatic summaries, so check a number in the paper before quoting it. The digest with the full original text is in `research/E-memory-and-agent-config.md`. What it adds to the system comparison above:

- **Short and current beats complete.** GPT-4o answered 87.0% correctly with only the needed fragments and 60.6% with a whole ~115k-token history (Wu 2024). Memory does not always win, though: on multi-session tasks memory systems reached 12–14%, plain retrieval 17–20% and long-context models 9–19% (He 2026).
- **Stale memory is the most common failure.** 16 of 25 analysed errors came from old information that was never forgotten (Uddin 2026). Mindbase answers with `memory_supersede`, `valid_to`, search that skips outdated notes, and the Freshness layout in the Memory tab, which lists old, well-linked notes to review first.
- **Append, do not rewrite.** ACE raised agent scores from 42.4 to 59.4, while one full rewrite shrank the context from 18,282 to 122 tokens and fell below no memory at all (Zhang 2025). This supports versions instead of overwrites and cleanup as per-note proposals, never one big merge.
- **Few entries for action tasks.** Loading 5 entries instead of 1 cost about 7 points (Huang 2026); a well-chosen ~217-token summary of a past solution lifted a coding agent from 26.3% to 34.3%, but summaries the agent picked itself dropped it to 22.2% (Zhu 2026). Factual questions are the exception: there, more entries help.
- **Skills and instruction files.** 2–3 human-curated skills gave +19.0 pp, 4 or more +10.1 pp, and skills the model wrote itself −8 to −11.5 pp (Li 2026). Generated AGENTS.md / CLAUDE.md files did not help and cost 20–23% more; human-written ones gave a non-significant +2.4 pp (Gloaguen 2026).
- **A separate reviewer** in a fresh context was the most repeatable gain: +3.9 to +9.5 pp at 1.00–1.25× the cost (Zhang 2026).
- **Context and agents.** Trimming old tool results first, summarising later, mattered most with small windows (Fan 2026). Several agents paid off only on tasks that split cleanly (Kim 2025).

Open points for Mindbase, measured on the goal-1 benchmark before anything becomes a default: a `lesson` note kind that the brief loads 1–2 at a time, an Auto-pick cap of 3 skills instead of 8, learned skills compared with none, and a monthly review of stale notes.

## Sources

- mem0: https://github.com/mem0ai/mem0 (`mem0/memory/main.py`, `mem0/configs/prompts.py`, `mem0/utils/scoring.py`); paper https://arxiv.org/abs/2504.19413
- Graphiti: https://github.com/getzep/graphiti (`graphiti_core/graphiti.py`, `utils/maintenance/edge_operations.py`, `search/search_config_recipes.py`)
- Letta: https://github.com/letta-ai/letta-code (`src/agent/memory.ts`, `memory-filesystem.ts`, `memory-worktree-git.ts`, `reflection-runs.ts`)
- Cognee: https://github.com/topoteretes/cognee (`cognee/modules/search/types/SearchType.py`, `cognee/api/v1/forget/forget.py`)
- claude-mem: https://github.com/thedotmack/claude-mem (`plugin/hooks/hooks.json`, `src/sdk/prompts.ts`, `src/services/sqlite/SessionSearch.ts`)
- Basic Memory: https://github.com/basicmachines-co/basic-memory (`src/basic_memory/markdown/plugins.py`, `mcp/tools/context.py`, `repository/`)
- Official memory server: https://github.com/modelcontextprotocol/servers/tree/main/src/memory (`index.ts`)
- MindCorpus: https://mindcorpus.org/ (feature description, no code)
- Studies 2024–2026 (via the report in `research/E-memory-and-agent-config.md`): Ding 2026 https://doi.org/10.48550/arXiv.2606.30306, Wu 2024 https://doi.org/10.48550/arXiv.2410.10813, Uddin 2026 https://doi.org/10.48550/arXiv.2604.20006, He 2026 https://doi.org/10.48550/arXiv.2602.16313, Du 2026 https://doi.org/10.48550/arXiv.2603.07670, Zhu 2026 https://doi.org/10.48550/arXiv.2602.08316, Lin 2026 https://doi.org/10.48550/arXiv.2604.25850, Zhang 2025 (ACE) https://doi.org/10.48550/arXiv.2510.04618, Huang 2026 https://doi.org/10.48550/arXiv.2608.15008, Li 2026 https://doi.org/10.48550/arXiv.2602.12670, Gloaguen 2026 https://doi.org/10.48550/arXiv.2602.11988, Zhang 2026 https://doi.org/10.48550/arXiv.2610.34577, Fan 2026 https://doi.org/10.48550/arXiv.2609.20804, Kim 2025 https://doi.org/10.48550/arXiv.2512.08296
