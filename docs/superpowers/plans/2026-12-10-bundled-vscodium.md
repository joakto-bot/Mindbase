# Bundled VSCodium Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the VSCodium web server inside the Mindbase installer so the VSCodium tab starts with no download.

**Architecture:** The download/verify/unpack code moves out of `server/vscodium.mjs` into `server/vscodium-fetch.mjs`, shared by the server (dev-mode download) and a new build script that unpacks a pinned VSCodium into `build/vscodium/`. electron-builder copies that folder to `resources/vscodium`; at runtime `server/vscodium.mjs` prefers it over the downloaded copy.

**Tech Stack:** Node ESM (`.mjs`), `node:test`, electron-builder (NSIS, win x64), Windows `tar.exe`.

**Spec:** `docs/superpowers/specs/2026-12-10-bundled-vscodium-design.md`

## Global Constraints

- Windows x64 only; asset name matches `/^vscodium-reh-web-win32-x64-[\d.]+\.tar\.gz$/`.
- Pin file: `build/vscodium.json` = `{ "version", "asset", "sha256" }`; download URL `https://github.com/VSCodium/vscodium/releases/download/<version>/<asset>`.
- Unpacked bundle: `build/vscodium/` contains `out/server-main.js` at its top level plus `version.json` = `{ "version" }`.
- Packaged location: `<process.resourcesPath>/vscodium`.
- User data stays in `~/.mindbase/vscodium/data` and `~/.mindbase/vscodium/extensions`; nothing may delete these.
- `npm run app` / `npm run server` without a bundle keep the existing download flow.
- The folder is not a git repo: there are no commit steps.

## Review Focus

1. A user who downloaded VSCodium before (old `current.json` + version folder in `~/.mindbase/vscodium`) upgrades: bundled copy wins, the old version folder and `current.json` go, `data/` and `extensions/` stay. → Task 2 test `cleanup keeps data and extensions`.
2. Dev mode: `process.resourcesPath` is undefined (plain node) or Electron's own `node_modules/electron/dist/resources` (no `vscodium` inside) → falls back to the downloaded copy, no crash. → Task 2 tests `resolve falls back when no bundle` and `resolve with undefined resourcesDir`.
3. A failed or interrupted fetch (checksum mismatch, crash mid-untar) must not leave a `build/vscodium/` that looks complete, or `dist` ships a broken server. → Task 3 test `isUnpacked needs version.json and server-main.js`, and the script writes `version.json` last.
4. `POST /api/vscodium/install` called while the bundled copy is in use (old UI state, double click) must not start a download. → Task 2 test `install is a no-op when bundled`.
5. Paths with spaces (`site maker`, user names with spaces): spawn already uses an argument array; the fetch script must pass paths to `tar` as separate arguments too (no shell string). → covered by running Task 3 from this repo path, which contains a space.

---

### Task 1: Shared fetch module

**Files:**
- Create: `server/vscodium-fetch.mjs`
- Modify: `server/vscodium.mjs` (remove `sha256`, `untar`, `findRoot`, the inline download loop; import them instead)
- Test: `server/vscodium-fetch.test.mjs`
- Modify: `package.json` — `"test": "node --test --no-warnings memory-engine/ server/"`, and add `"!server/*.test.mjs"` to `build.files`

**Interfaces:**
- Produces (all exported from `server/vscodium-fetch.mjs`):
  - `ASSET: RegExp` (the constraint above)
  - `releaseUrl(version: string, asset: string): string`
  - `latestRelease(): Promise<{ version: string, asset: string, size: number, url: string, sha256Url: string | null }>` (GitHub API `repos/VSCodium/vscodium/releases/latest`, `user-agent: mindbase`)
  - `downloadFile(url: string, dest: string, size: number, onProgress?: (received: number) => void): Promise<void>` — resumes with `Range`, 8 attempts, back-off `2000 * attempt` ms (the current loop, unchanged in behaviour)
  - `sha256(file: string): Promise<string>` (lowercase hex)
  - `untar(file: string, dest: string): Promise<void>`
  - `findRoot(dir: string, depth?: number): string | null`

- [ ] **Step 1: Write failing tests** in `server/vscodium-fetch.test.mjs`:
  - `sha256 of a known file`: write `"abc"` to a temp file; `assert.equal(await sha256(f), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')`.
  - `findRoot finds nested server`: create `tmp/a/b/out/server-main.js`; `assert.equal(findRoot(tmp), join(tmp, 'a', 'b'))`; empty dir → `null`.
  - `releaseUrl`: `releaseUrl('1.2.3', 'x.tar.gz') === 'https://github.com/VSCodium/vscodium/releases/download/1.2.3/x.tar.gz'`.
  - `ASSET`: matches `vscodium-reh-web-win32-x64-1.96.2.24355.tar.gz`, not `vscodium-reh-web-linux-x64-1.96.2.tar.gz`.
- [ ] **Step 2: Run** `node --test --no-warnings server/` → FAIL (module not found).
- [ ] **Step 3: Implement** `server/vscodium-fetch.mjs` by moving the existing code; rewrite `install()` in `server/vscodium.mjs` on top of `latestRelease`, `downloadFile`, `sha256`, `untar`, `findRoot` with identical progress/emit behaviour.
- [ ] **Step 4: Run** `npm test` → all PASS (memory-engine tests included).

### Task 2: Runtime prefers the bundled copy

**Files:**
- Modify: `server/vscodium.mjs`
- Test: `server/vscodium.test.mjs`

**Interfaces:**
- Consumes: nothing from Task 1 beyond the existing imports.
- Produces (exported from `server/vscodium.mjs`):
  - `resolveServer(resourcesDir: string | undefined, root: string): { version: string, dir: string, bundled: boolean } | null` — bundled when `<resourcesDir>/vscodium/out/server-main.js` exists (version from its `version.json`, `'bundled'` if missing); otherwise `<root>/current.json` as today; otherwise `null`.
  - `cleanupDownloads(root: string): void` — removes every entry in `root` except `data` and `extensions`.
  - `status()` gains `bundled: boolean`.
  - `current()` becomes `resolveServer(process.resourcesPath, ROOT)`.
  - `install()` returns `status()` immediately when `current()?.bundled`.
  - `start()` calls `cleanupDownloads(ROOT)` once per process before spawning, when `current().bundled` (never from `current()`, `status()` or `install()`, so tests that only read status can't touch the real `~/.mindbase/vscodium`).

- [ ] **Step 1: Write failing tests** in `server/vscodium.test.mjs` using temp dirs:
  - `resolve prefers bundle`: resources with `vscodium/out/server-main.js` + `version.json {version:'1.0.0'}`, and a root with a valid `current.json` → `{ version: '1.0.0', dir: <resources>/vscodium, bundled: true }`.
  - `resolve falls back when no bundle`: resources dir without `vscodium`, valid root download → `bundled: false`, `dir` from `current.json`.
  - `resolve with undefined resourcesDir`: same as above with `undefined`.
  - `resolve returns null when nothing installed`.
  - `cleanup keeps data and extensions`: root with `data/x`, `extensions/y`, `1.0.0/`, `current.json`, `old.tar.gz.part` → afterwards only `data/x` and `extensions/y` exist.
  - `install is a no-op when bundled`: not unit-testable without touching `process.resourcesPath`; set `process.resourcesPath` to a temp bundle before importing the module with a cache-busting query (`import('./vscodium.mjs?t=' + Date.now())`), call `install()`, assert the result has `bundled: true` and `download` is `null`.
- [ ] **Step 2: Run** `node --test --no-warnings server/` → FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `npm test` → PASS.

### Task 3: Build-time fetch script and packaging

**Files:**
- Create: `scripts/fetch-vscodium.mjs`
- Create: `build/vscodium.json` (written by `--latest` on first run)
- Test: `scripts/fetch-vscodium.test.mjs`
- Modify: `package.json` — scripts `"vscodium": "node scripts/fetch-vscodium.mjs"`, `"dist": "npm run build && npm run vscodium && electron-builder --win"`, same for `dist:dir`; test script adds `scripts/`; `build.extraResources` adds `{ "from": "build/vscodium", "to": "vscodium" }`
- Modify: `.gitignore` — add `build/vscodium/`

**Interfaces:**
- Consumes: `releaseUrl`, `latestRelease`, `downloadFile`, `sha256`, `untar`, `findRoot` (Task 1).
- Produces (exported from `scripts/fetch-vscodium.mjs`; CLI runs only when it is the entry module):
  - `isUnpacked(dir: string, version: string): boolean` — true only if `dir/version.json` has that version AND `dir/out/server-main.js` exists.
  - `fetchPinned(pin: { version, asset, sha256 }, dir: string): Promise<void>` — skip if `isUnpacked`; else download to `build/<asset>.part`, verify sha256 (throw `checksum mismatch` and delete the file on failure), untar into `build/vscodium.tmp`, `findRoot`, replace `dir` with that root, write `version.json` last, delete the archive and tmp dir.
  - CLI: `--latest` → `latestRelease()`, read the `.sha256` file, write `build/vscodium.json`, then `fetchPinned`; no flag → read the pin (error `run npm run vscodium -- --latest first` if missing) and `fetchPinned`. Prints a progress line every 10%.

- [ ] **Step 1: Write failing test** `isUnpacked needs version.json and server-main.js`: only `out/server-main.js` → false; only `version.json` → false; both with version `1.0.0` → true for `'1.0.0'`, false for `'1.0.1'`.
- [ ] **Step 2: Run** `node --test --no-warnings scripts/` → FAIL.
- [ ] **Step 3: Implement** `scripts/fetch-vscodium.mjs` and the `package.json` / `.gitignore` changes.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Run** `npm run vscodium -- --latest` → `build/vscodium.json` written; `build/vscodium/out/server-main.js` and `build/vscodium/version.json` exist. Run `npm run vscodium` again → prints that it is up to date and downloads nothing.

### Task 4: UI, docs, end-to-end check

**Files:**
- Modify: `src/editors/VSCodium.jsx` — when `st?.bundled`, render only the starting state (`Starting VSCodium…`) or the error, not the download explanation or button.
- Modify: `README.md` lines 13 and 160-162 — VSCodium ships with the installer; the download happens only in development (`npm run app` without `npm run vscodium`); `npm run vscodium -- --latest` updates the pinned version.

- [ ] **Step 1: Implement** the UI and README changes; `npm run build` → succeeds.
- [ ] **Step 2: Run** `npm run dist:dir` → `release/win-unpacked/resources/vscodium/out/server-main.js` exists.
- [ ] **Step 3: End-to-end:** move `~/.mindbase/vscodium` aside if present, start `release/win-unpacked/Mindbase.exe`, open a project, Explorer → VS Code icon. Expected: VSCodium opens with no download screen; installing any theme from Open VSX in its Extensions view works; `~/.mindbase/vscodium` contains only `data/` and `extensions/`. Restore the moved folder afterwards.
- [ ] **Step 4: Run** `npm run dist` → installer in `release/`; report its size against 156 MB.
