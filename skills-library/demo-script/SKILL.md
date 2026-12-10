---
name: demo-script
description: Write and rehearse a 2–4 minute hackathon demo: hook, problem, live path, wow moment, close, plus a backup plan. Use when preparing the final presentation or a demo video.
metadata:
  pack: hackathon
  version: 1
---
# Demo script

## Structure (3 minutes)
| Time | Beat | Content |
| --- | --- | --- |
| 0:00–0:20 | Hook | A person and a moment: "Maria spends 6 hours a week…" One real number. |
| 0:20–0:40 | Problem | Why it is hard today, in one sentence. |
| 0:40–2:20 | Live demo | The demo path, narrated as the user's story, not as features. |
| (inside) | **Wow** | Pause one beat before it. Let it land. Say what just happened. |
| 2:20–2:45 | How | One sentence of tech depth + the sponsor tech used. Show an architecture image only if asked. |
| 2:45–3:00 | Close | Impact if it existed at scale, what is next, team name. |

## Writing rules
- Speak in outcomes: "she now gets the answer in 10 seconds", not "we use a vector DB".
- Show, then tell. Never read slides.
- Use real-looking data with names, not "test123".
- Every click is scripted. Pre-fill inputs or paste from a snippet tool.

## Backup plan
- Record a full demo video (screen + voice) before the freeze; keep it open in a tab.
- `DEMO_MODE` flag serves cached results if the network or an API fails.
- Two laptops logged in, one on a phone hotspot.
- Zoom the browser to 125–150% so the back row can read.

## Rehearse
Three full runs with a timer. After each: cut 10%. The last run is exactly on time with no "um, let me just…".

Output: `DEMO.md` with the script, the click path, the seeded accounts and the fallback steps.
