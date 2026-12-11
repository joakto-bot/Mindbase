---
id: welcome-page-getting-started-checklist-and-ai-connected-chec
title: Welcome page Getting started checklist and AI-connected check
type: knowledge
space: general
tags: [mindbase, welcome, onboarding, ui]
status: active
importance: 3
confidence: medium
source: auto
session: d4688b7d-27a7-42b8-b0a5-83af2e2e0722
created: "2026-12-11T15:43:04.673Z"
updated: "2026-12-11T15:43:04.673Z"
valid_from: 2026-12-11
---
The Welcome page (src/editors/Welcome.jsx) shows a Getting started section at the top while no AI is connected. The steps are: connect AI (subscription account or API key under Settings → AI Accounts & Models), review Settings, pick AI Plugins and Skills, and create something new. AI counts as connected when a subscription app is logged in or any provider has a key. The section is hidden while data loads and disappears once AI is connected. The build passed, but the change was not checked in a running app.
