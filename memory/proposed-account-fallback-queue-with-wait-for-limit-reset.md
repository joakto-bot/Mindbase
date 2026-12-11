---
id: proposed-account-fallback-queue-with-wait-for-limit-reset
title: "Proposed: account fallback queue with wait-for-limit-reset"
type: idea
space: general
tags: [mindbase, accounts, rate-limit, fallback, design]
status: outdated
importance: 3
confidence: medium
source: auto
session: 29a274bc-eb98-454b-92ff-b6452ec392ad
created: "2026-12-11T10:38:53.093Z"
updated: "2026-12-11T10:42:08.316Z"
valid_from: 2026-12-11
valid_to: 2026-12-11
superseded_by: "Design doc: account failover and plan handoff (2026-12-11)"
---
Proposed on 2026-12-11, not yet approved. Settings would hold an ordered fallback list of AI accounts and models, reorderable by drag. When a limit is hit, the current turn or the next turn moves to the next account, and the chat shows a notice. Within the same provider, the session file is copied so the new account resumes the full conversation. Across providers, only a summary (PROJECT.md, memory notes, recent messages) is sent. If every account is exhausted, the chat shows a persisted waiting card with Resume now and Cancel buttons, and it resumes automatically. Prompt cache is not transferred. Rotating Claude accounts is subject to the existing terms note.
