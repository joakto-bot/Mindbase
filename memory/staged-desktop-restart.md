---
title: Staging desktop builds during a Mindbase chat
type: decision
tags: [windows, packaging, restart]
created: 2026-12-15
updated: 2026-12-15
source: ai
---

The user expects a running desktop update after a requested rebuild and restart. The previous build timed out waiting for idle before packaging. Use an independent hidden Node process with scripts/build-unpacked.mjs --force --stage-now --open-project when updating Mindbase from its own chat. This permits testing staged resources before the chat finishes. Preserve the idle check before replacing the running executable because the application hosts the chat process. Clear inherited ELECTRON_RUN_AS_NODE when launching the new executable. See [[Unpacked build waits until no chat is running]].
