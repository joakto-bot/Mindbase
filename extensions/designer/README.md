# Designer

A visual page designer bundled with Mindbase, and the reference example of a full extension.

- **Activity bar view** (`ui/library.html`): describe a page to get ready layout + style pairs, search and filter all styles and layouts, the designs in the open project, and a New Design button.
- **Custom editor** (`ui/designer.html`) for `*.design.json` files: a start screen with search and live preview, a layout/style drawer with hover preview, one brand name and logo for the whole page (menu, footer, chrome, title, favicon), layers, section library, canvas at desktop/tablet/phone widths, inspector, undo/redo, in-place text editing, image picking from the project, Export HTML and browser Preview, and **Ask Claude**.
- **Commands**: *Designer: New Design*, *Designer: Show Designs*.
- **Chat mode** *Design* and the `designer` skill, which documents the file format for Claude. Both load only in projects where the Designer is turned on.

## Files

| file | what |
| --- | --- |
| `ui/catalog-styles.js` | 91 styles (colours, fonts, shapes and effects), levels 1–5, with tags and uses for search |
| `ui/catalog-layouts.js` | 42 layouts: page frame, starter sections, recommended styles, wireframe thumbnail |
| `ui/render.js` | turns a design into HTML and CSS; shared by the canvas, previews and the export |
| `ui/picker.js`, `ui/picker.css` | search (English and Polish), filters, recommendations, thumbnails |
| `skills/designer/CATALOG.md` | generated reference for Claude |

Layout uses container queries, so the canvas shows true tablet and phone layouts without resizing the window. Sections respond to their own width, page frames to the page width.

After changing a catalogue file run `node scripts/designer-catalog.mjs` to regenerate CATALOG.md and the Design mode options; `npm test` checks that they are in sync and that every layout renders with every style. To customise your own copy, remove `"bundled": true` from `extension.json` first, so Mindbase does not replace it with a newer bundled version.
