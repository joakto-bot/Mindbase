---
name: team-coordination
description: Coordinate a small team under time pressure: roles, task board, git workflow without conflicts, check-ins, handoffs. Use at the start of team work and whenever the team is blocked or merging hurts.
metadata:
  pack: hackathon
  version: 1
---
# Team coordination

## Roles
Owner per area (backend, frontend, design/pitch). One person keeps time and the board. Decisions: whoever owns the area decides within 5 minutes; ties go to the demo path.

## Board
Columns Now / Next / Cut / Done. Each card: outcome, owner, estimate. Max 1–2 cards in Now per person.

## Git without pain
- Trunk-based: short branches (< 2 h) or direct to main with small commits.
- Split work by files/folders to avoid conflicts (agree on a layout in hour 1).
- Pull before you start, push when it builds. Never leave main broken; revert fast.
- Shared types/API contract written first (e.g. `lib/types.ts`), then both sides build against it with mocks.

## Rhythm
- Check-in every 2–3 hours, 5 minutes: done, next, blocked.
- Integration point every 4 hours: everything merged and deployed.
- Freeze time is announced in advance and respected.
