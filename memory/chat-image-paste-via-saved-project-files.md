---
id: chat-image-paste-via-saved-project-files
title: Chat image paste via saved project files
type: decision
space: general
tags: [mindbase, chat, images, paste, attachments]
status: active
importance: 4
confidence: medium
source: auto
session: 925c7e2b-dee1-4f68-affb-387d51ab2085
created: "2026-12-10T16:21:02.568Z"
updated: "2026-12-10T16:21:02.568Z"
valid_from: 2026-12-10
supersedes: [Chat has no image paste support]
---
Ctrl+V of an image in the Mindbase chat input saves it to the project's `.mindbase/pasted/` directory and attaches it like a normal file, so the Claude CLI reads it from disk and the stream-json protocol stays unchanged. The code is in `src/chat/ChatPanel.jsx` (paste handling), `server/index.mjs` (new `paste-image` route) and `server/files.mjs` (file write). Accepted formats are png, jpg, gif and webp, up to 15 MB. A test covered the file write, rejection of a bad type (`exe`) and a clean `vite build`, but paste has not been tested in the running app and needs a Mindbase restart to check.

Reason for change: updated automatically from a later chat
