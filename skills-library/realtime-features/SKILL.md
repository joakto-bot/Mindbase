---
name: realtime-features
description: Add live, multi-user or streaming updates to an app (Supabase Realtime, WebSockets, Server-Sent Events, Liveblocks/PartyKit). Use for collaboration, live dashboards, chat or progress updates.
metadata:
  pack: hackathon
  version: 1
---
# Realtime features

## Pick the mechanism
| Need | Use |
| --- | --- |
| Server pushes progress/results to one client | Server-Sent Events (simple, works through proxies) or streaming responses |
| Live DB changes to many clients | Supabase Realtime / Firestore listeners |
| Presence, cursors, shared docs | Liveblocks, PartyKit or Yjs |
| Custom bidirectional protocol | WebSocket server (ws / Socket.IO) on a non-serverless host |

## Patterns
- **Optimistic UI**: update locally, reconcile with the server event.
- **Presence**: show avatars of who is here; it makes demos feel alive.
- **Reconnect**: back off and resubscribe; show a small "reconnecting" badge.
- **Throttle** high-frequency events (cursor moves ~20/s max).

## Demo tip
Open two browser windows side by side (or a phone + laptop) and show a change appear instantly in both. It is one of the most reliable wow moments.
