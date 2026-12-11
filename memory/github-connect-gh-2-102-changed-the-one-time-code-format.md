---
id: github-connect-gh-2-102-changed-the-one-time-code-format
title: "GitHub connect: gh 2.102 changed the one-time code format"
type: problem
space: general
tags: [github, gh-cli, gitsync, GitPanel, regex]
status: active
importance: 3
confidence: medium
source: auto
session: b78e46b5-063a-432c-9732-2511cffacf5d
created: "2026-12-11T15:37:58.267Z"
updated: "2026-12-11T15:37:58.267Z"
valid_from: 2026-12-11
---
The GitHub connect button in GitPanel did not open the browser or show the code. The cause: gh 2.102 prints "One-time code (CBC2-E183) copied to clipboard" instead of the older "code: XXXX-XXXX". The regex in server/gitsync.mjs did not match, so the flow timed out after 30 s. The fix makes the regex accept both formats, and GitPanel.jsx gets a Copy button plus an "open it here" fallback link. Not yet verified in the running app; only the regex and JSX syntax were checked.
