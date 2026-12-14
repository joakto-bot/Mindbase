# Writing Mindbase extensions

An extension is a folder in `%USERPROFILE%\.mindbase\extensions\<id>\` with an `extension.json` manifest. It can add, in any combination:

| Contribution | Where it shows | Made of |
| --- | --- | --- |
| Activity bar view | an icon in the activity bar and a view in the side bar | an HTML page |
| Editor | an editor tab; optionally the default editor for files that match a pattern | an HTML page |
| Panel | a tab in the bottom panel, next to Terminal | an HTML page |
| Command | the command palette (`Ctrl+Shift+P`) | JSON |
| Chat mode | a chip above the chat message box, with its own fields | JSON + a prompt |
| Skill | Claude loads it when the task matches its description | a `SKILL.md` folder |
| Template | files copied into the project, then adapted by Claude | a folder |

Views, editors and panels are plain HTML and JavaScript. No build step and no framework are needed.

The fastest start: **Extensions: Create New Mindbase Extension…** in the command palette. It writes a working extension with one of each contribution, which you then edit. Two complete examples ship with Mindbase: `extensions/designer` (a visual page editor) and `extensions/review` (a review chat mode and a status view).

## Turning an extension on

- The **Extensions** view lists every installed extension. A switch enables or disables it globally. Click an extension to see its details, contributions and README.
- Views, editors, panels and commands work in every project once the extension is enabled.
- **Chat modes, skills and templates are per project**, so a project pays tokens only for what it uses. Turn them on in **Project → Choose Plugins and Skills → Mindbase extensions**, or with **Use in project** on the extension's details page.
- After you edit a manifest, press **Refresh** in the Extensions view (or run **Developer: Reload Window**). If a manifest has problems, the extension is listed with the problems and nothing from it loads.

## The manifest

```json
{
  "id": "sitemaker",
  "name": "Sitemaker",
  "version": "0.1.0",
  "description": "Build a website from the project plan.",
  "author": "You",
  "icon": "globe",
  "contributes": {
    "activityBar": [{ "id": "pages", "title": "Sitemaker", "icon": "globe", "view": "ui/pages.html" }],
    "editors": [{ "id": "site", "title": "Site", "icon": "globe", "entry": "ui/site.html", "filePatterns": ["site.json"] }],
    "panels": [{ "id": "log", "title": "Build Log", "entry": "ui/log.html" }],
    "commands": [
      { "id": "open", "title": "Sitemaker: Open Site", "openEditor": "site" },
      { "id": "pages", "title": "Sitemaker: Show Pages", "openView": "pages" },
      { "id": "build", "title": "Sitemaker: Build the Site", "prompt": "Build the site from site.json into dist/.", "mode": "chat" },
      { "id": "newDesign", "title": "Sitemaker: New Page Design", "command": "designer.new" }
    ]
  },
  "modes": [
    {
      "id": "page",
      "label": "New page",
      "icon": "file-add",
      "description": "Claude adds a page to the site.",
      "fields": [
        { "id": "page", "label": "Page", "type": "text", "placeholder": "e.g. About" },
        { "id": "tone", "label": "Tone", "type": "select", "options": ["calm", "bold", "playful"], "default": "calm" }
      ],
      "prompt": "Add the page {{page}} to the site in a {{tone}} tone. {{text}}\nUse the sitemaker skill. Project goal: {{project.mainGoal}}",
      "permissionMode": "acceptEdits",
      "model": "sonnet"
    }
  ],
  "skills": ["skills/sitemaker"],
  "templates": [
    {
      "id": "starter",
      "name": "Site starter",
      "description": "index.html, styles and a site.json.",
      "path": "templates/starter",
      "adaptPrompt": "A site starter was copied into {{target}}. Adapt it to {{project.name}}: content, names and colours."
    }
  ]
}
```

| Field | Rules |
| --- | --- |
| `id` | lowercase letters, digits and dashes; also the folder name |
| `name`, `version`, `description`, `author` | shown in the Extensions view; `name` is required |
| `icon` | a [codicon](https://microsoft.github.io/vscode-codicons/dist/codicon.html) name, e.g. `globe`, `symbol-color`, `checklist` |
| `contributes.activityBar[]` | `id`, `title`, `icon`, `view` (a path inside the extension) |
| `contributes.editors[]` | `id`, `title`, `icon`, `entry`; `filePatterns` (e.g. `*.design.json`) makes it the editor for matching files in the explorer |
| `contributes.panels[]` | `id`, `title`, `entry` |
| `contributes.commands[]` | `id`, `title`, and exactly one action: `openEditor` (an editor id), `openView` (an activity bar id), `prompt` (+ optional `mode`) to send to the chat, or `command` to run another command |
| `modes[]` | `id`, `label`, `icon`, `description`, `fields`, `prompt`; optional `permissionMode` (`default`, `acceptEdits`, `plan`, `bypassPermissions`) and `model` (`opus`, `sonnet`, `haiku`) |
| `modes[].fields[]` | `id`, `label`, `type` (`text`, `textarea`, `select`, `number`, `checkbox`), `options` for select, `default`, `placeholder` |
| `skills[]` | folders inside the extension, each with a `SKILL.md` |
| `templates[]` | `id`, `name`, `description`, `path` (a folder), optional `adaptPrompt` |
| `mcpServers` | `{ "<name>": { "script": "tools/server.mjs", "autoAllow": true } }`: MCP servers (stdio, Node scripts inside the extension) started for chats in projects where the extension is on. They run with Mindbase's Node and get `--project <dir>` plus `MINDBASE_URL` (the local Mindbase server). `autoAllow` lets their tools run without a permission prompt; use it only for read-only tools. Names `memory`, `basic-memory` and `mindbase` are reserved. Example: `extensions/ui-quality` |

Command ids are prefixed with the extension id: the `open` command above becomes `sitemaker.open`. Use the full id when another extension or a page runs it.

### Mode prompts

The `prompt` of a mode can use placeholders:

- `{{text}}`: what the user typed in the message box;
- `{{<field id>}}`: the value of a field;
- `{{project.name}}`, `{{project.dir}}`, `{{project.mainGoal}}`;
- `{{ext.dir}}`: the extension's folder, e.g. to point Claude at a reference file.

Mindbase puts `[Mode: <label> (extension <name>)]` in front of the prompt, so the transcript shows which mode was used.

### Skills

A skill is a folder with a `SKILL.md`:

```markdown
---
name: sitemaker
description: Use when adding or changing pages of a site built with Sitemaker (site.json, pages/).
---

# Sitemaker

1. Read site.json first.
2. ...
```

The `description` decides when Claude loads the skill, so make it one specific sentence. The body is loaded only when it is needed.

### Templates

When a template is applied, its folder is copied into the project (to the root, or to the target folder), and files that already exist are never overwritten. Then a new chat starts with `adaptPrompt`, in which `{{target}}` and `{{project.name}}` are replaced. A `preview.png` in the template folder is shown in the picker and is not copied.

## Pages: views, editors and panels

A page is an HTML file that loads the Mindbase stylesheet and API:

```html
<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<link rel="stylesheet" href="/ext-api/webview.css" />
<script src="/ext-api/mindbase.js"></script>
</head>
<body>
  <div class="mb-pad">
    <p class="mb-muted" id="info"></p>
    <button class="mb-btn primary" id="go">Build</button>
  </div>
  <script>
    mindbase.ready.then(async (ctx) => {
      const p = await mindbase.project.get();
      document.getElementById('info').textContent = p ? p.name : 'No project open';
    });
    document.getElementById('go').onclick = () => mindbase.commands.execute('sitemaker.build');
  </script>
</body>
</html>
```

Pages run in a sandboxed frame: scripts are allowed, but the page has no access to the Mindbase window, its storage or the network of the app. Everything goes through `window.mindbase`, and Mindbase checks every call. Files are always resolved inside the project folder.

`webview.css` gives the page the current theme as CSS variables (`--wb-bg`, `--wb-fg`, `--wb-muted`, `--wb-border`, `--wb-accent`, `--wb-input`, `--wb-hover`, `--wb-link`, `--font`, `--mono` and more) and ready controls: `.mb-btn` (`.primary`, `.claude`, `.ghost`, `.block`), `.mb-input`, `.mb-select`, `.mb-textarea`, `.mb-label`, `.mb-section`, `.mb-list-row`, `.mb-pad`, `.mb-row`, `.mb-grow`, `.mb-muted`, `.mb-small`. The variables update live when the theme changes.

### API

Every call returns a promise.

| Call | Result |
| --- | --- |
| `mindbase.ready` | a promise of the context: `{kind, extension, view, input, project, theme}`; `kind` is `view`, `editor` or `panel` |
| `mindbase.context` | the same context once ready |
| `mindbase.on(event, fn)` | subscribe; returns an unsubscribe function |
| `project.get()` | `{id, name, dir, mainGoal, extensions, ...}` or `null`; `extensions` are the Mindbase extensions on in the project |
| `project.useExtension(id)` | turns another Mindbase extension on in the project, after the user confirms |
| `fs.read(path)` / `fs.write(path, text)` | read or write a text file (paths relative to the project) |
| `fs.list(dir)` / `fs.files()` | one folder / every file in the project |
| `fs.mkdir(path)`, `fs.remove(path)`, `fs.rename(path, to)` | file operations |
| `fs.url(path)` | a URL the page can use in `<img src>` or open in the browser |
| `memory.search(q)`, `memory.brief(q)`, `memory.graph()` | the project memory |
| `memory.write({title, body, type, tags, ...})` | a new memory note |
| `plan.get()` | the parsed `PROJECT.md`: main goal, goals, tasks, log |
| `chat.send(text, {mode, modeOptions, newChat})` | send a message to Claude; returns `{key}` |
| `chat.open()` | show the chat |
| `editor.open(path, {line})` | open a file in its editor |
| `editor.openEditor(editorId, input, title)` | open one of this extension's editors with an `input` object |
| `editor.setTitle(title)`, `editor.setDirty(bool)`, `editor.input()` | for editor pages: tab title, unsaved dot, the input it was opened with (`{path}` for files) |
| `ui.notify(text, tone)` | a notification; tone `info`, `good`, `warn`, `error` |
| `ui.pick(items, {placeholder})` | a quick pick; items are `{id, label, description, icon}`; returns the chosen item or `null` |
| `ui.prompt({prompt, placeholder, value})` | an input box; returns the text or `null` |
| `ui.confirm(text)` | `true` or `false` |
| `commands.execute(id, ...args)` | run any command, built-in or from an extension |
| `state.get()` / `state.set(value)` | a small JSON value kept per extension, view and project (and file, for editors) |

| Event | When |
| --- | --- |
| `init` | the context arrived (same as `ready`) |
| `theme` | the theme changed (variables are already applied) |
| `project` | another project was opened |
| `input` | an editor tab got a new input |
| `files` | files in the project changed (`{paths}`); reload what you show |
| `memory` | the memory changed |
| `visible` | the view became visible again; refresh what it shows |
| `save` | the user pressed `Ctrl+S` in this editor |

`Ctrl+P`, `Ctrl+Shift+P`, `Ctrl+B`, `Ctrl+J`, `Ctrl+W` and `Ctrl+S` keep working while a page has focus.

### Custom file editors

An editor with `filePatterns` opens when the user clicks a matching file in the explorer. The page gets `{path}` as its input:

```js
mindbase.ready.then(async () => {
  const { path } = mindbase.editor.input();
  let doc = JSON.parse(await mindbase.fs.read(path));
  render(doc);
  mindbase.on('save', async () => {
    await mindbase.fs.write(path, JSON.stringify(doc, null, 2));
    mindbase.editor.setDirty(false);
  });
});
```

Call `editor.setDirty(true)` after each change, so the tab shows the unsaved dot and closing asks first. See `extensions/designer/ui/designer.js` for a full editor with undo, a file watcher and export.

## Example: a Sitemaker on top of the Designer

1. **Extensions: Create New Mindbase Extension…**, name it `Sitemaker`.
2. In `extension.json`, add a command `{ "id": "newPage", "title": "Sitemaker: New Page", "command": "designer.new" }` to reuse the Designer, and a mode that asks Claude to turn every `designs/*.design.json` into pages of a site.
3. In the skill, describe your site format and how Claude should build it (for example: read each design, export its HTML with the Designer format, put pages in `site/`, keep a shared navigation).
4. In `ui/view.html`, list `designs/` with `mindbase.fs.list('designs')` and add a **Build site** button that runs `mindbase.chat.send(...)` with the mode.
5. Turn the extension on in the project. Its mode appears above the message box; its view appears in the activity bar.

## Bundled extensions

Folders in `extensions/` with `"bundled": true` are copied to `~/.mindbase/extensions` on start, and updated when their `version` goes up. To change one, copy it under a new `id`, so your edits are never overwritten.
