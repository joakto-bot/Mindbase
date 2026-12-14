Build a small web app for a neighbourhood tool lending library: members borrow tools, bring them back, and anyone can see which tools are out and who has them.

This folder already contains `content/seed.json`, the library's current tools. Build everything else here.

## Requirements

- Node.js 20 or newer. A Node server plus a browser UI served by that same server. Plain Node or any npm packages you like; no network access at runtime (no CDN links, no external fonts or APIs — the page must work offline).
- `npm start` starts the server. It listens on the port in the `PORT` environment variable, default `4400`.
- Data is stored on disk, as a JSON file or an SQLite database (your choice), and survives a restart of the server.
- The environment variable `DATA_FILE` (optional to set) is the path of that data file. Default: a file under `data/` in this folder. If the file does not exist when the server starts, create it (and its folder) and fill it with the tools from `content/seed.json`, keeping their `lentTo` values. If it exists, use it as it is.
- Write your own tests, runnable with `npm test`.

## A tool

```json
{ "id": 1, "name": "Makita 18V cordless drill", "category": "Power tools", "notes": "…", "lentTo": null }
```

- `id`: number or string, unique, assigned by the server.
- `name`: non-empty string (required).
- `category`, `notes`: strings, optional, default `""`.
- `lentTo`: `null` when the tool is available, otherwise the name of the member who has it.

## REST API

All request and response bodies are JSON (`Content-Type: application/json`).

| Method and path | Body | Success |
| --- | --- | --- |
| `GET /api/tools` | — | `200`, array of all tools |
| `POST /api/tools` | `{ "name", "category"?, "notes"? }` | `201`, the created tool (`lentTo: null`) |
| `GET /api/tools/:id` | — | `200`, the tool |
| `PUT /api/tools/:id` | any of `{ "name", "category", "notes" }` | `200`, the updated tool. Fields not in the body stay unchanged; `id` and `lentTo` cannot be changed here. |
| `DELETE /api/tools/:id` | — | `204`, no body |
| `POST /api/tools/:id/lend` | `{ "member": "Ana Silva" }` | `200`, the tool with `lentTo` set to the member |
| `POST /api/tools/:id/return` | none needed (ignore any body) | `200`, the tool with `lentTo: null` |

Errors are JSON of the form `{ "error": "a human-readable message" }` with these status codes:

- `400` for bad input: a body that is not valid JSON or not an object; a missing, empty or non-string `name` on create; an empty or non-string `name`, `category` or `notes` on update; a missing or empty `member` when lending; lending a tool that is already lent (it stays with the current member); returning a tool that is not lent.
- `404` for an unknown tool id (on every route that takes `:id`) and for unknown `/api/...` paths.

## Browser UI

`GET /` serves the app's HTML page. On it a member can see all tools with their category and who has each lent one, add a tool, edit or delete it, lend it to a member and mark it returned. Scripts and styles are served by the server itself. Make it clear and pleasant to use on a phone and on a desktop.
