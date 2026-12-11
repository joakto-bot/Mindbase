---
id: plan-handoff-from-the-project-wizard-to-the-execute-plan-cha
title: Plan handoff from the project wizard to the Execute plan chat
type: knowledge
space: general
tags: [mindbase, plan-mode, handoff, sessions, wizard]
status: active
importance: 4
confidence: medium
source: auto
session: 78b9326d-33cc-4d12-87b9-3a4508640f4a
created: "2026-12-11T10:57:36.101Z"
updated: "2026-12-11T10:57:36.101Z"
valid_from: 2026-12-11
---
In the new-project wizard, the 'Refine the plan' chat is a planning chat. Only approving the plan through the ExitPlanMode dialog triggers the handoff. The AI then writes PROJECT.md and memory notes without coding, and a new 'Execute plan' chat opens with the approved plan (code in server/sessions.mjs around lines 1134 and 1165). Known risks from the code: the execute chat uses the project's default permission mode and model rather than the planning chat's settings, the handoff fires even if the save turn fails, closing the app during the save drops the handoff because it is not persisted, and the flow works only with Claude CLI accounts.
