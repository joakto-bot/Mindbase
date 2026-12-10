# Install, run and build Mindbase

This guide covers three ways to use Mindbase:

- **A. Install it** as a normal Windows app (from the installer).
- **B. Run it from the source folder** (what the desktop shortcut does now).
- **C. Develop it**: change the code, rebuild, and make a new installer.

## Requirements

| What | Needed for | How to check |
| --- | --- | --- |
| Windows 10/11 x64 | everything (the only tested platform) | |
| **Claude Code CLI**, signed in | every chat (Mindbase runs `claude -p`) | `claude --version`, then `claude` once to sign in |
| Git | GitHub sync, cloning a repository into a new project | `git --version` |
| Node.js 20.19+ (tested on 26) and npm | **only** B and C: the installed app has its own runtime | `node -v`, `npm -v` |

Install the Claude Code CLI with `npm install -g @anthropic-ai/claude-code` (or the native installer), then run `claude` once and sign in with your Claude account. Mindbase uses the same login, so chats count against your subscription.

## A. Install from the installer

The installer works like the VS Code one.

1. Get `Mindbase Setup <version>.exe` from `release/` (or build it: see C4).
2. Run it. The wizard has these steps:
   - **Installation mode**: *only for me* (default, no admin rights) or *anyone who uses this computer* (needs admin).
   - **Install location**: by default `%LOCALAPPDATA%\Programs\Mindbase` (per user) or `C:\Program Files\Mindbase` (all users).
   - **Select Additional Tasks** (all on by default):
     - [x] Create a desktop icon
     - [x] Add "Open with Mindbase" action to Windows Explorer file context menu
     - [x] Add "Open with Mindbase" action to Windows Explorer directory context menu (on a folder, on the empty area inside a folder, and on a drive)
     - [x] Add to PATH: the `mindbase` command (open a new terminal afterwards)
   - **Finish**: *Run Mindbase* is ticked.
3. A Start menu shortcut is always created.

Silent install (all tasks on): `"Mindbase Setup 1.0.0.exe" /S`. Add `/D=C:\path\Mindbase` to choose the folder, and `/allusers` for an all-users install.

### Using it like `code`

| Action | What happens |
| --- | --- |
| Right-click a folder → **Open with Mindbase** | if the folder (or a folder above it) is a Mindbase project, that project opens. Otherwise the **New Project** dialog opens with the folder and name filled in, and nothing is written until you click Create. |
| Right-click a file → **Open with Mindbase** | the project that contains the file opens with the file in a tab. If no project contains it, New Project opens for the file's folder. |
| `mindbase` in a terminal | opens Mindbase |
| `mindbase .` / `mindbase <path>` | the same as the menu, for the current folder or a path |

If Mindbase is already open, the request goes to the open window. No second copy starts.

### Update and uninstall

- **Update**: run the newer installer. It skips the task page and keeps your earlier choices.
- **Uninstall**: *Settings → Apps → Installed apps → Mindbase*. It removes the app, the shortcuts, the Explorer menu entries and the PATH entry. Your data in `%USERPROFILE%\.mindbase` and in your project folders stays.

The installer is not code-signed, so Windows SmartScreen may warn the first time: *More info → Run anyway*.

## B. Run from the source folder

```powershell
cd "C:\Users\joakto\Documents\projects\site maker\mindbase"
npm install        # first time only, or after package.json changes
npm start          # builds the interface, then opens the app
```

After that, `npm run app` starts it faster: it skips the build and uses the last one in `dist/`.

The current **Mindbase** shortcut runs `node_modules\electron\dist\electron.exe` with this folder. That is the same as `npm run app`. If the shortcut stops working, run `npm install` and `npm run build` in this folder.

### Without the desktop window

```powershell
npm run server     # prints "Mindbase server: http://127.0.0.1:4317": open that in a browser
```

The port is 4317. Set `MINDBASE_PORT` to change it, for example `$env:MINDBASE_PORT=4400; npm run server`. If the port is taken, the server picks a free one and prints it.

## C. Develop

### C1. Commands

| Command | What it does |
| --- | --- |
| `npm install` | installs dependencies |
| `npm run build` | builds the interface (React + Vite) into `dist/` |
| `npm run app` | opens the desktop app with the last build |
| `npm start` | `build`, then `app` |
| `npm run dev` | Vite dev server with hot reload on http://127.0.0.1:5173 (needs the app or `npm run server` running for the API) |
| `npm run server` | the server only, without Electron |
| `npm test` | memory-engine tests (`node --test`) |
| `npm run dist` | builds the interface and makes the Windows installer in `release/` |
| `npm run dist:dir` | the same, but only an unpacked app in `release/win-unpacked/` (faster, good for testing) |

### C2. What needs what after a change

| You changed | Do this |
| --- | --- |
| `src/` (interface) | `npm run build`, then reload the window (`Ctrl+R`) or restart the app. Or use `npm run dev` for hot reload. |
| `server/`, `memory-engine/`, `electron/` | restart the app |
| `extensions/<name>/` (bundled extension) | raise `version` in its `extension.json`. Bundled extensions are copied to `%USERPROFILE%\.mindbase\extensions` only when their version goes up. Then restart the app. |
| `package.json` dependencies | `npm install` |

### C3. Hot reload workflow

Terminal 1:

```powershell
npm run app        # or: npm run server
```

Terminal 2:

```powershell
npm run dev
```

Then open http://127.0.0.1:5173. Vite forwards `/api`, `/ws`, `/pty`, `/ext`, `/ext-api` and `/raw` to the server on port 4317 (see `vite.config.js`).

### C4. Make an installer

```powershell
npm run dist
```

The output goes to `release/`:

- `Mindbase Setup <version>.exe`: the installer (NSIS, x64, about 120 MB);
- `win-unpacked/Mindbase.exe`: the app without installing, handy for testing.

To release a new version, raise `version` in `package.json` first. The installer name follows that version.

How the package is built (the `build` field in `package.json`):

- **Included files**: `electron/`, `server/`, `memory-engine/` (without tests), `extensions/`, `dist/`, the icon, plus the runtime dependencies `ws` and `@lydell/node-pty`. `build/bin/mindbase.cmd` goes to `<install>\bin` (the folder put on PATH) and `build/path.ps1` goes to `<install>\resources` (it edits PATH on install and uninstall). Everything else (React, Vite, Monaco, xterm…) is a dev dependency, because Vite bundles it into `dist/`.
- **Installer wizard**: `build/installer.nsh` adds the *Select Additional Tasks* page and writes or removes the Explorer menu keys (`HKCU\Software\Classes\{*,Directory,Directory\Background,Drive}\shell\Mindbase`, or HKLM for all users), the desktop icon and the PATH entry.
- **`asar: false`**: the app files are plain files in `resources/app`. The memory MCP server is started as a separate process, and bundled extensions are copied out of the app folder. Both need real files on disk.
- **`npmRebuild: false`**: `@lydell/node-pty` ships prebuilt binaries for Electron, so nothing is compiled.
- The first `npm run dist` downloads Electron, NSIS and 7-Zip into the electron-builder cache. Later builds work offline.

### C5. Installed app and source app together

Both use the same data folder (`%USERPROFILE%\.mindbase`) and the same single-instance lock. Only one can run at a time. If one is open, starting the other does nothing. Close Mindbase first. If it still will not start, look in Task Manager for a leftover `electron.exe` or `Mindbase.exe`.

## Folder layout

```
mindbase/
  electron/        desktop shell (window, menus, dialogs, preload)
  server/          local HTTP + WebSocket server, started inside the app
  memory-engine/   memory engine, its MCP server and tests
  src/             interface (React + Vite)
  extensions/      bundled extensions (designer, review)
  public/          icons copied into the build
  docs/            documentation
  build/           installer resources: installer.nsh (wizard), path.ps1, bin/mindbase.cmd
  skills-library/  bundled hackathon skills, seeded into ~/.mindbase/skills
  index.html       Vite entry
  vite.config.js   Vite config and dev proxy
  package.json     scripts, dependencies, installer config ("build")
  dist/            built interface (generated: npm run build)
  release/         installers (generated: npm run dist)
  node_modules/    dependencies (generated: npm install)
```

`dist/`, `release/` and `node_modules/` are generated and listed in `.gitignore`. You can delete them at any time and make them again with the commands above.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| The app opens to a blank window | `dist/` is missing or old: run `npm run build` |
| Chats fail with "claude not found" | install the Claude Code CLI and make sure `claude` works in a new terminal (it must be on `PATH`) |
| Chats ask you to sign in, or fail with an auth error | run `claude` in a terminal and sign in |
| Nothing opens when you start Mindbase | another Mindbase (installed or from source) is already running: switch to it or close it (see C5) |
| `npm run dev` shows the interface but no data | the API is not on port 4317 (it was taken, so the server picked another port): close the other server, then start it again |
| The terminal panel does not work | run `npm install` again: `@lydell/node-pty-win32-x64` must be in `node_modules/@lydell` |
| A bundled extension change does not show | raise its `version` in `extension.json` |
| GitHub sync fails | check `git --version` and that you are signed in to GitHub (Git Credential Manager or `gh auth login`) |
| Memory search says "semantic search is still loading" | the embedding model downloads in the background on first start (about 130 MB into `~/.mindbase/models`); keyword search works meanwhile |
| Closing the window does not quit Mindbase | background mode keeps it in the tray for automations: quit from the tray icon, or turn it off in Automations → Background |
| An automation never finishes | it may wait for a permission: you get a notification; open the chat and answer, or give the automation a wider permission level |
| The Discord bot connects but ignores messages | turn on **Message Content Intent** (Developer Portal → Bot); in servers mention the bot |
| VSCodium download fails | it comes from GitHub releases: check the connection and try again; the archive is verified with SHA-256 |
| An API request is rejected with 403 | non-GET `/api` calls need an allowed `Origin` header (CSRF guard). Use the app or the Vite dev server, not raw `curl` without `Origin`. |
