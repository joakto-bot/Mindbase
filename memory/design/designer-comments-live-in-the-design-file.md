---
id: designer-comments-live-in-the-design-file
title: Designer comments live in the design file
type: decision
space: design
tags: [designer, comments, claude-handoff]
status: active
importance: 4
source: claude
session: 200166c4-c18b-4d89-84ed-ea5e5025bac1
created: "2026-12-10T17:14:29.839Z"
updated: "2026-12-10T17:14:29.839Z"
valid_from: 2026-12-10
---
Decided 2026-12-10 (Designer 1.4.0). Comments that the user pins to page elements are stored in the `*.design.json` itself as `comments: [{ id, section, path, quote, text, status: open|resolved, reply, by: "check", rule, at }]`.

- `section` = section id, `__brand` for the page brand, empty for the whole page. `path` = prop path inside `props` (same strings as the canvas `data-edit` / `data-img` attributes). `quote` = the element's text when the comment was written, so Claude can still find it after edits.
- "Send to Claude" puts all open comments into one chat message; Claude edits the file, sets `status: resolved` and a one-line `reply` (or leaves it open with a reason). The existing file watcher reloads the editor and the replies show on the pins.
- Design check findings use the same section/path shape, so any finding can be pinned as a comment (`by: "check"`).

**Why:** Claude already reads and writes this one file, the reload path already exists, comments survive undo/redo and restarts, and `R.page()` ignores unknown keys so exports stay clean.

**Rejected:** a sidecar `.comments.json` (two files to keep in sync, Claude must edit both); chat-only comments (lost after the turn, no pins, no replies on the page).

**Gotcha:** pins are drawn in the stage outside the zoomed frame using bounding rects; images with a src now also carry `data-img` in editable mode so they can be commented on and replaced.

Part of [[Design quality]].

## Relations
- part_of [[Design quality]]
