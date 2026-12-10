---
name: mvp-scoping
description: Cut a hackathon or prototype idea down to a demoable vertical slice: the demo path, what to fake, and a kill list. Use after choosing an idea or whenever the team is behind schedule.
metadata:
  pack: hackathon
  version: 1
---
# MVP scoping

## Find the demo path
Write the demo as 5–8 user steps, for example:
1. Land on page, see the value in one line.
2. Sign in with a prepared account (or skip auth).
3. Upload / paste / connect the input.
4. See processing with visible progress.
5. **Wow result.**
6. Share/export/act on the result.

Everything on this path must be real and fast. Everything off it is optional.

## Real vs fake
| Make real | Fake or hard-code |
| --- | --- |
| The core transformation (the AI call, the algorithm, the integration) | Settings, profile, billing pages |
| The data the judges see | Email sending (log to console, show a toast) |
| Speed of the demo path | Password reset, roles, admin |
| The wow moment | Scale (one tenant, one region) |

Faking is honest when the pitch says "the core works live; X is stubbed".

## Kill list
Keep a visible "Cut" column. Typical cuts: multi-language, dark mode, mobile app (do responsive web instead), notifications, onboarding wizard, analytics.

## Time-box rule
Each task gets an estimate. If it takes 2x the estimate, stop, ask "can we fake it?", and move on.

## When behind schedule
1. Freeze everything except the demo path.
2. Replace the slowest live dependency with cached/recorded output behind a flag (`DEMO_MODE=1`).
3. Cut a step from the demo instead of half-building it.

Output: a "Scope" section in `HACKATHON.md` with the demo path, real/fake table and kill list.
