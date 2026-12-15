---
title: Missing sidebar after development build
type: problem
tags: [desktop, packaging, vscodium]
created: 2026-12-15
updated: 2026-12-15
source: ai
---
The user launches release/win-unpacked/Mindbase.exe. A successful development smoke test can leave this app unchanged. For [[Native AI Plugins sidebar]], both the bundled VSCodium extension under resources/vscodium/extensions/mindbase and the UI under resources/app/dist were stale. Update both and verify against the resources used by the running executable. Restarting before updating those files cannot reveal the icon.
