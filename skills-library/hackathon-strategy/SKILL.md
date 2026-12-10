---
name: hackathon-strategy
description: Winning playbook for a hackathon: read the judging criteria, pick a scope that can be demoed, plan the hours and split the team. Use at the start of any hackathon, game jam or time-boxed build competition.
metadata:
  pack: hackathon
  version: 1
---
# Hackathon strategy

Judges score a 3-minute demo, not your repository. Every decision serves the demo.

## First 30 minutes
1. **Copy the judging criteria into `HACKATHON.md`** with their weights. Typical: impact/usefulness, technical difficulty, design/UX, creativity, completeness, use of sponsor tech. If there are no weights, assume equal.
2. **List the prize tracks** (overall, sponsor, category). A focused entry in a smaller track often wins more than a generic one in the main track.
3. **Write one sentence**: "For <who>, <product> does <one thing> so that <outcome>." If it needs "and", cut.
4. **Name the wow moment**: the single 10-second thing a judge will remember (a live transformation, a surprising number, a real user's data). Build toward it first.

## Time plan (24 h; scale for 36/48 h)
| Block | Share | Output |
| --- | --- | --- |
| Idea + scope | 5% | HACKATHON.md: problem, user, wow moment, kill list |
| Skeleton end to end | 15% | deployed "hello" with the real stack, URL works |
| Core path | 40% | the demo path works with real data |
| Polish + wow | 20% | design pass, loading/empty states, the wow moment shines |
| Freeze + demo prep | 20% | feature freeze, rehearsal x3, backup video, write-up |

**Feature freeze is not optional.** After it, only bug fixes on the demo path.

## Team split (3–4 people)
- **Builder A**: backend/data/integrations. **Builder B**: frontend/demo path. **Designer/PM**: UI polish, copy, deck, write-up, timekeeper. **Pitcher** (often the PM): owns the demo script from hour 1.
- One shared task board (columns: Now, Next, Cut). Re-plan every 3 hours.

## Rules that win
- Deploy in the first 3 hours. A local-only demo fails at the worst moment.
- Fake what is not judged (admin panels, settings, password reset). Make real what is demoed.
- Seed realistic data. Empty screens lose.
- One polished flow beats five half flows.
- Use sponsor tech in the core, not as a sticker, when you target that prize.
- Sleep 3–4 hours if the event is 36 h+: the demo needs a clear head.

## Output
Create or update `HACKATHON.md` in the project root with: criteria table, one-sentence pitch, wow moment, scope (in/out), time plan with clock times, owners. Keep it current; the other hackathon skills read it.
