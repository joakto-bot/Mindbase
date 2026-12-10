---
name: mobile-fast
description: Ship a mobile experience fast: responsive PWA or Expo React Native, installable, camera/location access, demo on a real phone. Use when the product is used on phones or the demo benefits from a device.
metadata:
  pack: hackathon
  version: 1
---
# Mobile fast

## Choose
- **Responsive PWA** (default): one codebase, installable from the browser, camera via `<input capture>` or `getUserMedia`, geolocation, push (limited on iOS).
- **Expo (React Native)**: when you need native feel, background tasks, or deeper device APIs. Demo with Expo Go via QR code.

## PWA checklist
- `manifest.webmanifest` (name, icons 192/512, theme colour, `display: standalone`).
- Service worker for offline shell (Workbox or the framework plugin).
- Viewport meta, tap targets ≥ 44 px, safe-area insets, no hover-only actions.
- HTTPS (any modern host) so camera/location work.

## Demo on a device
- Mirror the phone to the projector (scrcpy for Android, QuickTime for iPhone) or record the phone screen as backup.
- Large touch-friendly UI; test with one hand.
