---
name: rag-in-an-hour
description: Build retrieval-augmented generation fast: ingest documents, chunk, embed, store in pgvector/SQLite/a vector DB, retrieve with hybrid search and answer with citations. Use when an app must answer questions over the user's own documents or data.
metadata:
  pack: hackathon
  version: 1
---
# RAG in an hour

## Pipeline
1. **Ingest**: PDFs/HTML/Markdown → plain text with source metadata (file, page, URL, heading).
2. **Chunk**: 300–800 tokens with ~10–15% overlap; split on headings/paragraphs first, not mid-sentence. Keep the heading path in each chunk.
3. **Embed**: one embedding model for both documents and queries. Store vector + text + metadata.
4. **Store**: Postgres + pgvector (Supabase/Neon), SQLite with a vector extension, or a hosted vector DB.
5. **Retrieve**: hybrid = vector similarity + keyword/BM25, merge with reciprocal rank fusion, take top 5–10.
6. **Answer**: prompt with the retrieved chunks inside tags, require citations like [1], [2] mapping to sources, and "say you don't know" when the context lacks the answer.

## Quality boosters
- Rewrite the user query into a standalone question when it depends on chat history.
- Re-rank the top 20 with a cross-encoder or a cheap LLM call to pick the best 5.
- Show the cited passages in the UI; judges love traceability.

## Evaluate quickly
Write 10 question/expected-source pairs. Check that the right chunk appears in the top 5 (recall@5) before tuning prompts.
