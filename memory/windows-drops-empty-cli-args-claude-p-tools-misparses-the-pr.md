---
id: windows-drops-empty-cli-args-claude-p-tools-misparses-the-pr
title: "Windows drops empty CLI args: claude -p --tools misparses the prompt"
type: problem
space: general
tags: [claude-cli, windows, providers, bug]
status: active
importance: 3
confidence: medium
source: auto
session: 522ad1ce-e164-4fa9-99d0-eb304e743aee
created: "2026-12-10T12:16:08.944Z"
updated: "2026-12-10T12:16:08.944Z"
valid_from: 2026-12-10
---
On Windows, an empty string argument passed to the claude CLI gets dropped. In the provider test, `--tools` was followed by an empty string, so the prompt "Reply with one word: works" was consumed as the value of `--tools` and the CLI failed. The fix in server/providers.mjs:201 puts the prompt before the flags and writes the flag as `--tools=` so no empty argument is passed. The fix was checked only by running the command by hand with the haiku model; the app's provider test path has not been run.
