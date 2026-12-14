---
id: session-2026-12-12-make-it-ideal-checklist-in-the-designer-s
title: "Session 2026-12-12: Make it ideal checklist in the Designer side bar (1.6.0)"
type: session
space: design
tags: [designer, ui-quality, goal-5]
status: outdated
source: claude
session: c3178591-699b-4872-a90f-5239b26e4923
created: "2026-12-12T22:15:35.074Z"
updated: "2026-12-12T22:34:51.950Z"
valid_from: 2026-12-12
valid_to: 2026-12-12
superseded_by: "Designer side bar: Make it ideal section hidden until a design exists (fixed in 1.6.1)"
---
The user asked for everything needed to make pages ideal to live in the Designer side menu. Done (uncommitted, Designer 1.6.0):
- library.html: "Make it ideal" section for the selected design (state remembers it; dropdown when several). Six steps from DesignerDirection.steps(): real content, a look of its own (AI-look style without own colours = warn), Design check, seen in a real browser (off until UI Quality is on; done when the design has reviewed.browser), DESIGN.md (ours / hand-written / from another design), exported page. Buttons per step: Compare 3 / Show check open the editor with input.action ('directions' | 'check'); Write DESIGN.md, Export write files directly; "… with AI" buttons send DesignerDirection.prompt(kind) to the current chat; "Do all steps with AI" sends prompt('all'). Design list shows n/6 or ✓ per design.
- New bridge call mindbase.project.useExtension(id) (asks the user, then adds the extension to the project config) so the side bar can turn on UI Quality.
- skills/designer/export.mjs: headless HTML export (same renderer as the Export button) so the AI can export → ui_screenshot → fix → repeat; SKILL.md has a "Check in a real browser" section and the reviewed field.
- Tests: 3 new in scripts/designer-direction.test.mjs (116 total pass). Side bar checked in an Electron harness ($TEMP/dz-harness/drive-lib.cjs).
Learned: the side-bar state (mindbase.state) is per view, so it cannot see which design the editor opened; the side bar keeps its own selection.
Next: try it in the real app after the unpacked build; consider committing goal-5 work.

## Relations
- part_of [[Design quality]]
- relates_to [[Session 2026-12-12: UI Quality extension (goal 5 for general builds)]]
