---
name: demo-resilience
description: Make a live demo survive bad Wi-Fi, slow or failing APIs and rate limits: demo mode, cached responses, seeded data, fallbacks. Use before any live demo of something that calls external services.
metadata:
  pack: hackathon
  version: 1
---
# Demo resilience

## Demo mode
Add a `DEMO_MODE` env flag (and a hidden UI toggle such as `?demo=1`):
- External calls go through one wrapper: `callExternal(key, fn)`.
- In demo mode the wrapper returns a recorded response for `key` from `demo-cache/` when the live call fails or exceeds a timeout (e.g. 8 s).
- Record the cache by running the demo path once live with `RECORD=1`.

## Data
- Seed script creates the exact accounts and records the demo uses. Re-run it before judging.
- Store generated media (images, audio) in the cache too.

## Speed
- Pre-warm: call each endpoint once right before the demo.
- Stream long AI answers so something appears within 1 s.
- Show progress text that tells the story ("Reading 214 reviews… Clustering complaints…").

## Failure UX
- Every error shows a friendly message and a retry, never a stack trace.
- A crash on the demo path should fall back to the cached result silently in demo mode.

## Kit
- Backup video, two devices, phone hotspot, charger, HDMI/USB-C adapter.
- Close notifications, set "Do not disturb", hide bookmarks bar, zoom 125%.
