---
id: designer-side-bar-make-it-ideal-section-hidden-until-a-desig
title: "Designer side bar: Make it ideal section hidden until a design exists (fixed in 1.6.1)"
type: problem
space: design
tags: [designer, side-bar, make-it-ideal, ui, fix]
status: active
importance: 3
confidence: medium
source: auto
session: c3178591-699b-4872-a90f-5239b26e4923
created: "2026-12-12T22:34:51.912Z"
updated: "2026-12-12T22:34:51.912Z"
valid_from: 2026-12-12
supersedes: ["Session 2026-12-12: Make it ideal checklist in the Designer side bar (1.6.0)"]
---
The Make it ideal section in the Designer side bar did not appear after the 1.6.0 rebuild, so the user saw no change. The cause was that the section rendered only when a .design.json existed, and the project had none. Designer 1.6.1 always shows the section at the top of the side bar. With no design it lists three items: Start a design (New button), Screenshots in a real browser (Turn on button for UI Quality), and DESIGN.md (shows whether the file exists). Once a design exists, the full six-step checklist replaces these items.

Reason for change: updated automatically from a later chat
