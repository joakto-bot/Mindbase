---
id: anthropic-terms-on-third-party-apps-using-a-claude-subscript
title: Anthropic terms on third-party apps using a Claude subscription
type: knowledge
space: general
tags: [policy, release, goal-7]
status: active
importance: 5
confidence: likely
source: claude
session: 5a2157f1-6b4b-4a96-91da-9e196e4b05fb
created: "2026-12-13T06:27:43.300Z"
updated: "2026-12-13T06:27:53.904Z"
valid_from: 2026-12-13
---
From research A (2026-12-13), sources: https://code.claude.com/docs/en/legal-and-compliance and https://support.claude.com/en/articles/15036540 (2026-10-30). Anthropic says third-party developers may not offer Claude.ai login or route requests through Pro/Max credentials for their users. A user may sign in to the unmodified Claude Code binary. `claude -p` counts against plan limits.

For Mindbase: running the user's own installed CLI looks like the allowed case, but this must be checked (with the account failover and rotation features) and stated in the docs before the public release. Backlog item #1 in research/feature-backlog.md.

## Relations
- relates_to [[Rotating multiple Claude accounts to dodge limits may break Anthropic terms]]
- part_of [[Public release]]
- supersedes [[Anthropic terms risk for account rotation in Mindbase]]
