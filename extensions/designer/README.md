# Designer

A visual page designer bundled with Mindbase, and the reference example of a full extension.

- **Start design** opens the layout, site style and color palette controls. Enter additional page names separated by commas. Use **Create with AI** to fill the whole site from the brief.
- **All pages** shows a board of scrollable previews. Select a page to edit its sections and comments. Brand, site style and colors apply across pages. Export creates one HTML file with navigable pages.
- **Custom editor** (`ui/designer.html`) for `*.design.json` files: a start screen with search and live preview, a layout/style drawer with hover preview, one brand name and logo for the whole page (menu, footer, chrome, title, favicon), layers, section library, canvas at desktop/tablet/phone widths, inspector, undo/redo, in-place text editing, image picking from the project, Export HTML and browser Preview, and **Ask AI**.
- **Comments** (toolbar or C): click any text, image or section to pin a note to it. Notes are saved in the design file (`comments`), and *Send to AI* hands all open ones over in one request; AI fixes each, marks it resolved and replies on its pin.
- **Design check** (in the Comments panel): deterministic rules for what makes a page look AI-made or unfinished: sample copy and brand, stock phrases (English and Polish), emoji, invented round numbers, generic buttons, labels above every heading, the stock hero → logos → cards → CTA skeleton, and palettes AI tools default to (warm editorial, dark signal, violet gradients, Inter only), styles marked as an AI look, glass, gradient text, stacked effects, the SaaS card kit, bento + marquee, newspaper cosplay, and WCAG colour contrast of text, grey text and buttons. Any finding can be pinned as a comment for the AI.
- **Make it ideal** (side bar): a checklist for the selected design: real content, a look of its own, a clean Design check, screenshots in a real browser (with the UI Quality extension), DESIGN.md and the exported page. Each step has a button (open the check, compare directions, write DESIGN.md, export, or send the step to the AI), and **Do all steps with AI** sends one request for all of them. The design list shows each design's progress.
- **Compare 3 directions** (Page panel): the same page in three contrasting styles side by side (light/dark, serif/sans, never a style marked as an AI look); Shuffle for three more, click to apply.
- **Export DESIGN.md** (Page panel): the style as numeric tokens (colours with contrast, type scale, spacing, radii, shadow, motion) plus do/don't rules, for every UI built later in the project. Link it in your project instructions.
- **Style picker** marks the looks AI tools default to (*AI look* badge with the reason) and ranks them last in recommendations. Scroll reveals vary by section and every link and button has a visible focus outline.
- **Commands**: *Designer: New Design*, *Designer: Show Designs*.
- **Chat mode** *Design* and the `designer` skill, which documents the file format for AI. Both load only in projects where the Designer is turned on.

## Files

| file | what |
| --- | --- |
| `ui/catalog-styles.js` | 97 styles (colours, fonts, shapes and effects), levels 1–5, with tags and uses for search; `ai` marks the looks AI tools default to and says why |
| `ui/catalog-layouts.js` | 69 layouts (websites, 3D scroll, app GUIs: desktop, mobile, tablet, settings, game menu, HUD, TV): page frame, starter sections, recommended styles, wireframe thumbnail |
| `ui/render.js` | turns a design into HTML and CSS; shared by the canvas, previews and the export |
| `ui/direction.js` | DESIGN.md export (tokens + rules for every later build), the three contrasting directions for Compare, the "Make it ideal" steps and the requests they send to the AI |
| `skills/designer/export.mjs` | Headless HTML export for the AI's screenshot loop (`node export.mjs designs/x.design.json`) |
| `ui/review.js` | the design check: findings that point at a section and prop path, like comments |
| `ui/picker.js`, `ui/picker.css` | search (English and Polish), filters, recommendations, thumbnails |
| `skills/designer/CATALOG.md` | generated reference for AI |

Layout uses container queries, so the canvas shows true tablet and phone layouts without resizing the window. Sections respond to their own width, page frames to the page width.

After changing a catalogue file run `node scripts/designer-catalog.mjs` to regenerate CATALOG.md and the Design mode options; `npm test` checks that they are in sync and that every layout renders with every style. To customise your own copy, remove `"bundled": true` from `extension.json` first, so Mindbase does not replace it with a newer bundled version.
