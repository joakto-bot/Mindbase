# Mindbase

A desktop workbench for Claude Code. It looks and works like VS Code, with a Claude Code chat built in. Under the hood every chat runs the **Claude Code CLI signed in with your account**, so it uses your subscription and has the same quality as the terminal: the same tools, subagents, plugins and skills. Mindbase adds:

- **Quick Chat**: just chat with Claude, without a project;
- projects with a plan (`PROJECT.md`) and goals;
- chat modes: Plan, Loop, Deep Research, Agent Swarm, plus modes from extensions;
- persistent memory with visualizations: search by meaning (a local model), search over past chats, a user profile (USER.md) shared by all projects, and automatic capture after each turn;
- per-project choice of Claude Code plugins and skills, or **Auto-pick**: Claude chooses the skills and plugins each task needs;
- a pack of 30 hackathon skills, import of skills from Git repositories with a security scanner, and skills Claude **learns** from long tasks;
- **checkpoints**: restore the project files to the state before any Claude turn;
- **automations**: scheduled prompts, a heartbeat (`HEARTBEAT.md`), a Telegram/Discord bot to use Mindbase from your phone, and a tray icon to keep it running;
- **VSCodium inside Mindbase**: the real VS Code workbench with regular VS Code extensions from Open VSX;
- ten interface styles (Graphite, Paper, Brutal, Riso, Blueprint, Phosphor, Moss, Terracotta, Dark, Light);
- any model provider (subscription, OpenRouter, Ollama, API key);
- extensions with their own views, editors, commands, chat modes and MCP tools, such as the bundled **Designer** and **UI Quality** (a design direction before UI code, a UI check that works as a CI gate, and real screenshots of your pages with an audit);
- two-way GitHub sync;
- a file editor (Monaco) and a terminal.

## Quick start

**Requirements:** Windows 10/11 x64 and the [Claude Code CLI](https://docs.claude.com/en/docs/claude-code), signed in (`claude --version`, then `claude` once to sign in). Git is needed for GitHub sync. Node.js 20.19+ is needed only to run from source or to build.

**Install** (no Node needed): run `release\Mindbase Setup 1.0.0.exe`. The setup works like VS Code's: install for you or for everyone, a choice of folder, and optional tasks (desktop icon, **Open with Mindbase** in the Explorer menu for files and folders, the `mindbase` command on PATH). Then `mindbase .` in any folder opens it, like `code .`.

**Run from source:**

```powershell
npm install    # first time only
npm start      # builds the interface and opens the app
npm run app    # opens the app with the last build (faster)
```

**Build the installer:**

```powershell
npm run dist   # → release\Mindbase Setup <version>.exe
```

| Command | What it does |
| --- | --- |
| `npm run build` | builds the interface into `dist/` (needed after changes in `src/`) |
| `npm run dev` | hot reload on http://127.0.0.1:5173 (keep `npm run app` running) |
| `npm run server` | server only, without the window: http://127.0.0.1:4317 |
| `npm test` | tests |
| `npm run dist:dir` | unpacked app in `release\win-unpacked` without an installer |

Full guide with troubleshooting: **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**.

The server runs inside the desktop app and listens only on 127.0.0.1. It rejects requests from other sites: it checks the `Host` and `Origin` headers. The port is 4317; `MINDBASE_PORT` overrides it.

## Layout

| Area | What is there |
| --- | --- |
| Title bar | menus (File, Edit, View, Go, Project, Claude, Terminal, Help) and the command center (`Ctrl+P` files, `Ctrl+Shift+P` commands) |
| Activity bar | Explorer, Search, Source Control, Claude Chats, Memory, Projects, Extensions, and the views extensions add (Designer, Project Status) |
| Side bar | the view chosen in the activity bar (`Ctrl+B` hides it) |
| Editor area | tabs: files, Welcome, Plan, Memory, Settings, extension details, extension editors, chats opened in a tab |
| Secondary side bar | the Claude chat (`Ctrl+Alt+B` hides it); with a project open, tabs switch between the project's chats and Quick Chat |
| Panel | Terminal, Claude Activity, extension panels (`Ctrl+J`) |
| Status bar | project, git branch and changes, Claude status, theme, notifications |

## Quick Chat

Just chat with Claude, no project needed. Type in the chat on the right, or press `Ctrl+Alt+Q` (`Claude → New Quick Chat`).

- Quick chats belong to no project: no `PROJECT.md`, no project memory, only the plugins and skills chosen for Quick Chat.
- Modes: Chat, Plan, Deep Research. The default model is Sonnet with the **Ask** permission mode, so Claude asks before it changes anything.
- Files Claude makes go to `%USERPROFILE%\.mindbase\chat`. Optional personal memory across quick chats: Settings → AI Plugins & Skills.
- All quick chats are listed in the **Claude Chats** view, under **Quick Chats**.

## How to work with projects

1. **New project** (`File → New Project…`).
   - Give a name, a folder (it can hold existing code) and the main goal, plus goals and tasks.
   - Instead of a folder you can give a GitHub repository URL to clone.
   - Mindbase creates `PROJECT.md` (the plan), `memory/` (notes) and `research/` (reports).
   - By default Claude asks clarifying questions right away and proposes a refined plan in Plan mode.
2. **Chat.** Pick the mode with the chips above the message box:

   | Mode | What it does |
   | --- | --- |
   | Chat | normal work |
   | Plan | Claude only reads and plans; it changes files after you approve the plan |
   | Loop | a goal, a done criterion and an iteration limit; Claude keeps working until it confirms the goal |
   | Deep Research | 3, 5 or 8 parallel research threads on the web; a report with sources in `research/` |
   | Swarm | parallel subagents in one chat, or separate processes (one chat per task) |
   | Extension modes | their own fields and prompts, e.g. Design, Review |

   - Next to the box you pick the model, the effort and the permission mode (`Shift+Tab` cycles it).
   - `@` adds files, `/` suggests commands, `Esc` stops Claude.
   - Permission requests (edits, commands, plans, Claude's questions) appear as cards in the chat.
   - Edits show as diffs, to-do lists as checklists, subagents as nested steps.
3. **Plan** (`Project → Open Plan`).
   - Goals with progress bars and a kanban board (drag tasks).
   - Clicking a status cycles it; right-click marks a task as blocked.
   - `PROJECT.md` editor and **Refine Plan with Claude**.
4. **Memory** (activity bar or `Claude → Open Memory Graph`). Views:
   - Constellation (graph), 3D Space, Timeline, Goal Map, Mosaic;
   - Notes (table), Search (with the ranking breakdown);
   - Schema: types, spaces, relations and tags with editing, a connection matrix, a preview of what Claude gets at the start of a chat, and cleanup.

   How the engine works: [docs/MEMORY.md](docs/MEMORY.md). How it compares with mem0, Graphiti, Letta, claude-mem, Basic Memory and MindCorpus: [docs/MEMORY-RESEARCH.md](docs/MEMORY-RESEARCH.md).
5. **Plugins and skills.** Everything in one place: **Settings → AI Plugins & Skills** (also `File → AI Plugins and Skills`, the gear in the activity bar, or the gear in the Extensions view). There you:
   - see every installed Claude Code plugin, library skill, global skill and Mindbase extension, with its token cost and the projects that use it;
   - turn each one on for **Quick Chat** and for **new projects** (the default set);
   - uninstall plugins, delete skills, move global skills to the library, update or add marketplaces, open the catalog.

   The set of one project: `Project → Choose Plugins and Skills`.
   - Each project has its own set, so you do not pay tokens for things you do not use.
   - Hover an item to see exactly what it does and what it costs.
   - Presets: Light, Website, Large project.
   - The **Catalog** searches every connected marketplace, installs plugins and imports skills into the library.
   - At the bottom: **Mindbase extensions** for this project.
6. **Models and providers** (`Claude → Models and Providers`):
   - Claude subscription (the default, best quality);
   - **OpenRouter**: sign in or paste a key; 400+ models, including free ones;
   - **Ollama**: local, free models;
   - Anthropic API key;
   - any endpoint compatible with the Anthropic API.

   Each provider maps Opus, Sonnet and Haiku to models of your choice. Keys are encrypted with Windows DPAPI. **Test** sends a sample request. Non-Claude models are weaker with tools; keep the subscription for big projects.
7. **GitHub** (Source Control view or Project Settings):
   - connect an existing repository or create a new private one;
   - **Pull changes** fetches new commits on an interval (rebase; your uncommitted changes stay);
   - **Push my changes** commits and pushes after each Claude turn and on an interval; it never force-pushes and waits while Claude works;
   - on a conflict sync stops and you choose: VS Code, **Ask Claude to resolve**, or **Resolved, resume**.
8. **Extensions.** Your own activity bar views, editors, panels, commands, chat modes, skills and templates. Guide: [docs/EXTENSIONS.md](docs/EXTENSIONS.md). Examples: `extensions/designer` and `extensions/review`.

## Memory

- Notes live as Markdown in `<project>/memory` and are indexed in SQLite. Search combines keywords (BM25) and meaning (local `multilingual-e5-small` embeddings, downloaded once, about 130 MB, offline).
- `session_search`: Claude searches everything said in past chats of the project.
- `~/.mindbase/USER.md`: facts about you, read by every chat. Edit it in Settings → AI Plugins & Skills → Memory.
- Auto-capture: when a turn ends and Claude saved nothing, Haiku extracts at most three notes and three facts about you, and replaces outdated notes instead of duplicating them. Turn it off in the same place.

Details: [docs/MEMORY.md](docs/MEMORY.md).

## Skills

- **Auto-pick** (the Auto pill in the chat toolbar): before each task a fast model picks up to 8 skills from your library and up to 4 installed plugins, and the chat shows what was chosen and why. Right-click the pill to pick again.
- **Hackathon pack**: 30 skills from idea validation and MVP scoping to auth, payments, realtime, RAG, demo scripts, pitch decks and Devpost write-ups, installed into the library on first start.
- **Import from Git**: Plugin Catalog → Skills → paste a GitHub/GitLab/Codeberg URL. Each skill is scanned for risky patterns (pipe-to-shell, credential files, exfiltration, prompt injection, hidden Unicode…) before import.
- **Learned skills**: after a task with 10+ tool steps, Claude may save the procedure as `learned-<name>`; it is refined when reused. Unused learned skills are marked stale after 30 days and archived after 90.

## Checkpoints

Before each turn that can change files, Mindbase snapshots the project into a hidden Git repository (`.mindbase/checkpoints.git`, separate from your own Git). Click **Restore files to here** between messages to see what would change and roll back; the restore itself can be undone.

## Automations

Activity bar → **Automations** (or the command `Automations: …`):

- **Scheduled tasks**: a prompt run every N minutes, daily at a time on chosen weekdays, or on a cron expression, in a project or Quick Chat. Each run is a normal chat (`⏱ name`).
- **Heartbeat**: every N minutes within active hours Claude reads `HEARTBEAT.md` in the project and acts only on what is due. If nothing is, it answers `HEARTBEAT_OK` and you are not notified.
- **Gateway**: connect your own Telegram (@BotFather) or Discord bot. Only allowlisted user IDs are answered; new people show up with an Allow button. Commands: `/projects`, `/use <name>`, `/new`, `/status`, `/stop`, `/allow`, `/deny`.
- **Background**: closing the window keeps Mindbase in the tray; optionally start with Windows (hidden).

## VSCodium (VS Code extensions)

Explorer → the VS Code icon, or the command `Open Project in VSCodium`. VSCodium ships with the installer, so it opens straight away; its settings and extensions live in `~/.mindbase/vscodium` and survive updates. From source, `npm run vscodium` puts the pinned version in `build/vscodium` (the installer bundles it, and `npm run app` runs it from there); `npm run vscodium -- --latest` moves the pin to the newest VSCodium release. Without `build/vscodium`, `npm run app` downloads the VSCodium web server on first open (about 95 MB, verified with SHA-256) into `~/.mindbase/vscodium`. The project opens in the full VS Code workbench in a Mindbase tab, where extensions from [Open VSX](https://open-vsx.org) work: language servers, debuggers, ESLint, Prettier, GitLens, themes. Microsoft-only extensions (Pylance, Live Share, Copilot, C# Dev Kit) are not on Open VSX. Your registered projects open as trusted folders (no Restricted Mode), and VSCodium follows Mindbase's light or dark scheme until you pick a theme in it.

## Designer

The bundled Designer extension edits web pages visually. A design is a `*.design.json` file made of sections.

- **New Design** (Designer view or `Designer: New Design`): pick a name and one of five styles (Editorial, Swiss, Studio, Terminal, Midnight).
- Left: page sections (drag to reorder) and the section library (navigation, hero, logos, features, numbers, text, gallery, testimonial, pricing, FAQ, call to action, footer).
- Middle: the canvas with desktop, tablet and mobile widths and zoom. Double-click text to edit it in place; click an image placeholder of the selected section to choose an image.
- Right: the inspector for the selected section, or the page style (preset, colours, corner radius, spacing).
- `Ctrl+Z` / `Ctrl+Y` undo and redo, `Ctrl+S` saves, `Delete` removes the section, `Alt+↑/↓` moves it.
- **Export HTML** writes a standalone page (it asks for the path; the default is `site/<name>.html`); **Preview** opens it in the browser.
- **Ask Claude** (or the **Design** chat mode) has Claude write or rewrite the design with real copy for your project.

## Data

App data is in `%USERPROFILE%\.mindbase`:

- `projects.json`, `settings.json`, `providers.json`;
- `secrets.json` (encrypted);
- `skills/` (skill library; `.archive/` holds archived learned skills), `skill-usage.json`;
- `USER.md` (your profile), `models/` (the local embedding model);
- `usage.jsonl` (one line per Claude turn: tokens and API-price value per model, shown in Settings → Token Usage);
- `schedules.json` (automations), `gateway.json` (bot tokens and allowlists), `gateway-state.json`;
- `vscodium/` (the embedded VSCodium, its settings and extensions);
- `extensions/` (installed extensions; bundled ones are copied here and updated when their version changes);
- `cache/`.

Project data is in `<project>/.mindbase`:

- `config.json`;
- `sessions/` (chat transcripts);
- `memory.db`, `memory-history/`, `memory-schema.json`;
- `checkpoints.git` (file snapshots before each turn).

`HEARTBEAT.md` in the project root is the heartbeat checklist.

## Structure

```
electron/        desktop shell: window, native menus and dialogs, preload bridge
server/          HTTP + WebSocket server (Node, no framework), started by the desktop app
  sessions.mjs   claude -p processes (stream-json), modes, loop, swarm, permissions
  terminal.mjs   terminals (node-pty)
  files.mjs      file tree, read/write, search
  providers.mjs  model providers, DPAPI, OpenRouter OAuth, model lists
  gitsync.mjs    GitHub sync
  extensions.mjs Mindbase extensions; ext-api/ is the webview bridge
  catalog.mjs    plugins, marketplaces, skills, the per-project skill pack
  memory.mjs     memory graph for the views
  autopick.mjs   Auto-pick of skills and plugins per task
  autocapture.mjs automatic memory capture after each turn
  checkpoints.mjs shadow-Git snapshots and restore
  skilllearn.mjs learned skills and the curator
  skillscan.mjs  security scanner for skills
  scheduler.mjs  scheduled tasks and the heartbeat
  gateway.mjs    Telegram and Discord bots
  vscodium.mjs   run the embedded VSCodium (bundled copy, or downloaded in development)
skills-library/  bundled hackathon skill pack
memory-engine/   memory engine + MCP server + tests
src/             interface (React + Vite)
  workbench/     VS Code-style shell: title bar, activity bar, side bar, editors, panel, status bar, quick input
  chat/          Claude Code-style chat
  editors/       editor tabs
  views/         side bar views
extensions/      bundled extensions (Designer, Review & Status)
public/          icons
docs/            documentation (DEVELOPMENT.md: install, run, build)
dist/            built interface (generated)
release/         installers (generated by npm run dist)
```

## Tests

```
npm test
```

GitHub Actions (`.github/workflows/test.yml`) runs `npm test` and `npm run build` on Windows for every push to `main` and every pull request.

## Limitations

- Windows is the tested platform. The code avoids Windows-only paths outside DPAPI, but macOS and Linux are untested.
- Automations and the gateway run only while Mindbase runs (in the tray is enough).
- VSCodium tabs use their own settings and themes; Mindbase's styles apply to the Mindbase editor only.

Why these features: [docs/AGENT-SYSTEMS.md](docs/AGENT-SYSTEMS.md) compares Mindbase with Hermes Agent and OpenClaw.
- Designer fonts load from Google Fonts in the exported page; offline it falls back to system fonts.
