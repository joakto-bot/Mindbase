---
name: post-hackathon-roadmap
description: Turn a hackathon prototype into a real product: clean up shortcuts, harden, validate with users, plan the next 30 days. Use after the event when the team wants to continue.
metadata:
  pack: hackathon
  version: 1
---
# After the hackathon

## Week 1: honest inventory
- List every shortcut: fakes, hard-coded data, missing auth checks, demo mode paths. Turn each into an issue.
- Remove secrets from history if the repo is public; rotate keys.

## Validate
- Talk to 5 target users. Show the demo, ask about their current workaround and what they would pay.
- Define one success metric (weekly active teams, reports generated).

## Harden
- Real auth and per-user data isolation, error tracking (Sentry), backups, rate limits.
- Tests around the core path; CI that runs them.
- Replace demo-mode fallbacks with real retries and queues.

## Plan 30 days
3 milestones with dates, each ending in something a user can try. Write it to `PROJECT.md` goals.
