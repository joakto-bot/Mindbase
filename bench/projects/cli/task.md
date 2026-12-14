Build `dupfind`, a Node.js command-line tool that finds duplicate files in a folder by their content.

The folder is empty; build everything here.

## Requirements

- Node.js 20 or newer, ES modules. Plain Node or any npm packages you like; no network access at runtime.
- Entry point: `bin/dupfind.mjs`, run as `node bin/dupfind.mjs <dir> [options]`. Also add a `package.json` with a `bin` entry named `dupfind`.
- Write your own tests, runnable with `npm test`.

## Usage

```
node bin/dupfind.mjs <dir> [--min-size N] [--json] [--ignore <glob>]...
node bin/dupfind.mjs --help
```

Options may come before or after `<dir>`. Exactly one `<dir>` is required.

- `--min-size N` — skip files smaller than `N` bytes. `N` is a whole number ≥ 0; default `1`.
- `--json` — print the result as JSON (format below) and nothing else on stdout.
- `--ignore <glob>` — skip files that match the pattern; may be given more than once. Patterns use `/` as the separator on every OS. `*` matches any characters except `/`, `**` matches any characters including `/` (`**/` also matches zero folders), `?` matches one character except `/`.
  - A pattern containing `/` is matched against the whole path relative to `<dir>` (for example `build/**` skips everything under the top-level `build` folder).
  - A pattern without `/` is matched against each part of the path (for example `*.log` skips every `.log` file at any depth, and `node_modules` skips every folder with that name).
- `--help` — print usage to stdout and exit 0.

## What counts as a duplicate

- Scan `<dir>` recursively. Only regular files count.
- Symbolic links (and Windows junctions) are never followed and never reported, whether they point to files or folders.
- Two files are duplicates when their contents are byte-for-byte identical (same size and same SHA-256).
- Empty (0-byte) files are never reported, even with `--min-size 0`.
- A file or folder that cannot be read is skipped with a warning on stderr; the scan goes on.

## Output

Each group of duplicates has: `hash` (SHA-256 of the content, lowercase hex), `size` (bytes of one file), `files` (paths relative to `<dir>`, with `/` separators, sorted by plain string comparison). The wasted bytes of a group are `size × (number of files − 1)`. Groups are sorted by wasted bytes, largest first (ties: by the first file path).

`--json` prints exactly one JSON object:

```json
{
  "groups": [
    { "hash": "9f86d08…", "size": 2048, "files": ["a/report.pdf", "b/report-copy.pdf"] }
  ],
  "wasted": 2048
}
```

`wasted` is the sum over all groups. With no duplicates: `{"groups":[],"wasted":0}`.

Without `--json`, print a readable report: for each group a header line (size, number of copies, wasted bytes, hash), then each file path on its own line, then a final line with the total wasted bytes. With no duplicates print `No duplicates found.`

## Exit codes

- `0` — no duplicates found (also after `--help`).
- `1` — duplicates found.
- `2` — bad arguments (unknown option, missing or invalid option value, no `<dir>` or more than one) or `<dir>` does not exist or is not a folder. Print the reason to stderr.
