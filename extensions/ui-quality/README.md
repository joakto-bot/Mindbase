# UI Quality

Keeps interfaces built with Mindbase from looking AI-made. Bundled with Mindbase; turn it on per project (the Website and Large project presets include it).

- **Skill `ui-quality`**: three phases for any UI work. 1) Direction first: real content, three contrasting directions, then `DESIGN.md` with numbers (template in the skill folder; the Designer can export one too). 2) Build with only those tokens, against a checklist of first- and second-wave AI looks and accessibility basics. 3) Check: `ui_check`, screenshots at 390/768/1280 px, fix the single worst problem, look again.
- **MCP server `ui-quality`** (`tools/ui-mcp.mjs`, started for chats in projects where the extension is on; its tools run without a permission prompt):
  - `ui_direction`: the project's DESIGN.md, or the template and the steps to create it.
  - `ui_check`: deterministic scan of HTML, CSS, JSX/TSX, Vue, Svelte and Astro files with file:line findings (fix / check / idea).
  - `ui_screenshot`: renders `http://localhost:PORT/…` or a project HTML file in Mindbase's own Chromium (offscreen, sandboxed, in-memory session; local pages only) and returns the images plus an audit: horizontal overflow, low-contrast text, fonts in use, small tap targets, images without alt, console errors and failed requests.
- **CI gate**: `skills/ui-quality/ui-check.mjs` has no dependencies. Copy it into a project and run `node scripts/ui-check.mjs src` (exit 1 on *fix* findings, `--fail-on check` for stricter, `--json` for tools).
- **Chat mode** *Build UI* and the commands *Set the Design Direction*, *Check the UI* and *Add the UI Check to CI*.

## Files

| file | what |
| --- | --- |
| `skills/ui-quality/SKILL.md` | the procedure, the style map and the AI-look checklist |
| `skills/ui-quality/DESIGN.template.md` | DESIGN.md skeleton with the numbers to fill in |
| `skills/ui-quality/ui-check.mjs` | the rules, as a module and a CLI |
| `tools/ui-mcp.mjs` | the MCP server (stdio JSON-RPC, no dependencies) |

Screenshots are rendered by `electron/capture.mjs` in the desktop app; `server/uishot.mjs` checks the target first. Run from plain Node (`npm run server`) the tool answers that it needs the desktop app.
