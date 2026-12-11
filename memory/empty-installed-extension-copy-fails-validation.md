---
id: empty-installed-extension-copy-fails-validation
title: Empty installed extension copy fails validation
type: problem
space: general
tags: [extensions, validation, bundled-extensions, install-location]
status: active
importance: 3
confidence: medium
source: auto
session: 69a28a09-c557-4c84-ba1c-6556f561018f
created: "2026-12-10T12:17:43.173Z"
updated: "2026-12-10T12:17:43.173Z"
valid_from: 2026-12-10
---
Mindbase's validate() in server/extensions.mjs can report 'skill ... missing SKILL.md' even when the repo copy is correct, because the check runs against the installed copy under ~/.mindbase/extensions/<name>/. That installed copy was found as an empty folder. Fix: copy the SKILL.md from the repo's extensions/<name>/ into the installed folder, then reload extensions. Installed copies marked "bundled": true are only replaced when the bundled version in extension.json goes up, so bump the version to force a re-copy if the folder empties again.
