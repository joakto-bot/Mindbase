---
title: Auto-pick catalog cost
type: knowledge
tags: [plugins, tokens, chat]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
For [[Smart context]], the local catalog of 69 skills and 24 installed plugins dominated the selector prompt. With project Mindbase and task “Fix the login form and add browser tests”, o200k_base counted 4962 tokens before and 3575 after shortening descriptions and using local references. This is a proxy for selector input only. Check selection accuracy on labelled tasks before cutting descriptions further. A greeting can otherwise lock in a model and empty selection for the real task.
