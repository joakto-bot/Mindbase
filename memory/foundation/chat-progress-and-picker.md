---
title: Failed skill selection and progress questions
type: problem
tags: [chat, autopick]
created: 2026-12-14
updated: 2026-12-14
source: ai
---

A null skill selection represented both an untried picker and an API failure. Every follow-up launched Haiku again and exposed truncated CLI JSON. Remember failure separately so project settings remain active until an explicit retry. The picker is independent of [[Auto and Multi model routing implemented (2026-12-11)]].

A busy chat queues user messages until the turn ends. Only short standalone progress questions in ordinary chat should trigger the existing interrupt path. Matching longer instructions risks stopping work unintentionally.
