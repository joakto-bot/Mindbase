---
id: designer-side-bar-reduced-to-one-start-design-button-1-6-2
title: Designer side bar reduced to one Start design button (1.6.2)
type: decision
space: general
tags: [designer, ui, side-bar, decision]
status: active
importance: 3
confidence: medium
source: auto
session: bb8beede-fc12-4ed5-aa21-7431691e5972
created: "2026-12-12T22:46:39.941Z"
updated: "2026-12-12T22:46:39.941Z"
valid_from: 2026-12-12
---
The Designer side bar in extensions/designer/ui/library.html had a 'Find a look' search and Styles/Layouts lists that duplicated the screen opened by Start design. The user found the duplicate flow pointless. In 1.6.2 these were removed from the side bar along with the code only they used, leaving one Start design button, Make it ideal, the designs list and How it works. Layout and style are now picked once, on the start screen. The script was only checked for parse errors; the UI was not opened in the app.
