---
title: Local project file search
type: decision
tags: [files, context, performance]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
The user wants efficient file discovery across Mindbase. Use local filename ranking first to avoid a model round trip for simple lookups. Polish terms can map to English component names. Prioritize source over memory notes for UI changes because notes frequently share the same keywords. See [[Direct file editing]].
