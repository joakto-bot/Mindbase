# VSCodium bundled with the Mindbase installer

## Why

Regular VS Code extensions only work in the VSCodium tab, and that tab first asks the user to download
VSCodium (~95 MB). The user expects them to work right away, as in editors built on VS Code. Goal: VSCodium
ships inside the installer, so the tab opens straight away with no download step.

## Goals

- The installed app contains the VSCodium web server (`vscodium-reh-web-win32-x64`); opening the VSCodium
  tab starts it without any download.
- The build is reproducible: a pinned VSCodium version, checked against the release's SHA-256.
- `npm run app` in development keeps working with no bundle, through the existing download flow.

## Non-goals

- Listing VS Code extensions in Mindbase's own Extensions sidebar.
- Running VS Code extensions in Mindbase's own editor (that is the larger "Mindbase on VSCodium" project,
  not chosen now).
- Updating VSCodium on its own between Mindbase releases. It updates with Mindbase.
- macOS and Linux builds.

## Approaches considered

1. **Bundle VSCodium in the installer** (chosen). Hours of work, removes the download, keeps the separate tab.
2. **Mindbase as built-in extensions on unmodified VSCodium.** One editor where extensions work everywhere,
   but the Mindbase UI has to be rebuilt around what VS Code allows; weeks of work.
3. **Fork the VS Code source.** Full control, but a huge build and monthly upstream merges; not worth it for a
   one-person project.

The user picked 1.

## Design

- **Pin:** `build/vscodium.json` holds `{ version, asset, sha256 }`.
- **Fetch script:** `scripts/fetch-vscodium.mjs` downloads exactly the pinned asset, verifies the SHA-256 and
  unpacks it into `build/vscodium/` (the folder that holds `out/server-main.js`), plus a `version.json`. It
  does nothing if that version is already unpacked. `--latest` looks up the newest VSCodium release and
  rewrites the pin. It reuses the download, resume, verify and untar code from `server/vscodium.mjs`
  (moved into shared functions), not a copy of it.
- **Packaging:** `npm run dist` and `dist:dir` run the fetch script first. electron-builder `extraResources`
  copies `build/vscodium` to `resources/vscodium`.
- **Runtime (`server/vscodium.mjs`):** `current()` uses `process.resourcesPath/vscodium` when it contains
  `out/server-main.js`, and otherwise falls back to the downloaded copy in `~/.mindbase/vscodium`, so dev mode
  is unchanged. User settings and extensions stay in `~/.mindbase/vscodium/data` and `.../extensions`, so
  they survive Mindbase updates. Install folders are per user (`perMachine: false`), but the server writes
  nothing inside its own folder anyway.
- **Cleanup (my call):** when a bundled copy is in use, any older downloaded version folders and
  `current.json` in `~/.mindbase/vscodium` are removed on start to free about 250 MB. `data/` and
  `extensions/` are never touched.
- **UI (my call):** with a bundled copy the tab shows only "Starting VSCodium…", not the download
  explanation. The download button stays for dev mode.

## Cost and risks

- The installer grows from ~156 MB to roughly 250 MB.
- Many small files in the VSCodium server make install and uninstall a little slower.

## Verification

`npm run dist:dir`, start `release/win-unpacked/Mindbase.exe` with `~/.mindbase/vscodium` absent, open the
VSCodium tab: it starts without a download, an extension installed from Open VSX shows up, and
`~/.mindbase/vscodium` contains only `data/` and `extensions/`.

## Left to the builder

Names of the shared functions; whether `--latest` also reports the size change.
