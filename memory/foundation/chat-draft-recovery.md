---
title: Chat drafts and connection recovery
type: problem
tags: [chat, windows, reliability]
created: 2026-12-14
updated: 2026-12-14
source: ai
---

The composer previously kept unsent text and file paths in a mounted React component. Switching conversations could carry them into another prompt, while unmounting lost them. Keep drafts in sessionStorage per project, chat and panel so a reload restores them without sharing prompts between [[Independent project windows]]. Pending sends and uploads stay in memory only. Never replay a send automatically after connection loss because the server may already have accepted it.

Live events can arrive while a history request is pending. Merge by item ID, retaining newer live updates and stable order. A reconnect requires reloading the durable history since messages may have been missed. See [[Failed skill selection and progress questions]].
