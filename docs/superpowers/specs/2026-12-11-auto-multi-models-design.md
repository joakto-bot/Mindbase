# Auto and Multi in the model picker (design)

Approved by the user on 2026-12-11.

## Intent

The user wants Mindbase to pick the model itself instead of the user choosing one for every task. Two new entries go into the chat's AI/model picker:

- **Auto**: an orchestrator model reads each message and picks the best of the project's models for it.
- **Multi**: the orchestrator splits the task into parts and runs them in parallel, each part in its own agent with its own model.

The orchestrator is a specific model: by default the strongest one available, or any connected model the user picks.

## Goals

- Auto and Multi appear at the top of the chat's model menu (`ChatPanel.jsx` `pickModel`), above the project's models.
- An orchestrator setting lives in Settings > Models. Default: the strongest available model (Opus on the subscription, or the best model in the project list). It can be any connected provider/model, including engine accounts (Codex, Gemini).
- Auto routes **every** user message in an Auto chat.
- Multi replaces the Swarm mode. The Swarm entry is removed from `MODES` in `ChatPanel.jsx`, along with its UI (agents count, subagents/processes toggle, tasks textarea). Multi is chosen in the model picker, not in the mode menu.
- Multi confirmation:
  - **Not YOLO**: a plan card in the chat lists the parts, each with its model (the model is editable in the card), with **Run** and **Cancel** buttons. Nothing starts before Run.
  - **YOLO** (`permissionMode === 'bypassPermissions'`): the parts start right away. The card still shows, marked as started.
  - Either way the started lanes appear as one group in the chats list, as the old swarm lanes did (`s.group`, `s.lane`).

## Non-goals

- No worktrees and no merge step. The lanes share the project folder and are told to stay off each other's files, as `startSwarm` does today.
- No per-model "good for" notes in v1.
- No switching models in the middle of a turn.

## Anti-goals

- Auto must never pick a model outside the project's model list. Anything else would surprise the user and could cost money.
- A failing orchestrator must not block the chat. Fall back to the chat's default model and show a toast with the reason.

## Approaches considered

1. **Reuse the autopick pattern plus the process swarm (picked).** Routing works like `server/autopick.mjs`: one cheap non-interactive call that returns JSON. Multi feeds its parts into `startSwarm`, with a model per lane. Little new machinery, and the UX for parallel lanes already exists.
2. A new multi-agent runner with worktrees and automatic merging. Faster parallel work with fewer collisions, but a much bigger build with merge conflicts to handle. The user picked "parallel, separate agents", and approach 1 already gives that.
3. Subagents inside one Claude session (the old swarm "subagents" strategy). It can't give each part a different provider or model, so it doesn't meet the goal.

## How it works

### Orchestrator call (server, new `server/router.mjs`)

- `askOrchestrator(prompt, { projectId })` resolves the orchestrator entry `{ provider, model }` from settings (`models.orchestrator`, default `null` = strongest available).
- "Strongest available": the first of `opus`, `fable`, `sonnet` on a working subscription, else the first project model. The builder can refine this.
- Claude-compatible providers: `runClaude(['-p', '--model', model, '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--tools', ''])` with the env from `processEnv(provider, model)`. `runClaude` gets an `env` option.
- Engine kinds: `askOnce(kind, { model, prompt, cwd, env: accountEnv(...) })`, as `testProvider` does in `server/providers.mjs`.
- Usage is tracked with `trackJson(out, { source: 'router', projectId })`.
- JSON parsing is the same as `parseAnswer` in autopick (move it to a shared helper).

### Auto

- The chat stores `options.route = 'auto'` (see Storage below). Before each turn, in `startTurn` (`server/sessions.mjs:1036`, next to the `pickForTask` call), when the chat is in Auto:
  - Prompt: the task text, the project's models (label, provider kind, context size, free or paid, Claude tier if it's an alias), and the current model. Answer: `{ "provider": "...", "model": "...", "why": "..." }`.
  - Check the answer against `project.config.models`. An invalid answer means the project's default model.
  - Run the turn with that model. Reuse the existing provider/model switch path (the code around `sessions.mjs:672` that sets `s.options.provider/model`), but keep the chat's "mode" as Auto. Store the per-turn pick in `s.autoPick = { provider, model, why }`.
- The chat shows one line above the answer: `Auto → Sonnet · small code edit`. Clicking it opens the model menu, and the user's pick applies to the next turn of this chat only.
- Skip the orchestrator call when there's only one project model.

### Multi

- `options.route = 'multi'`. On send:
  1. The server calls the orchestrator with the task plus the model list and asks for `{ "parts": [{ "task": "...", "provider": "...", "model": "...", "why": "..." }] }`, 2–8 parts. It validates the models as in Auto.
  2. The plan is stored on the parent chat as a `multi-plan` item: `{ parts, status: 'pending' | 'started' | 'cancelled' }`.
  3. Not YOLO: the card waits. **Run** posts the (possibly edited) parts to a new endpoint. **Cancel** marks the plan cancelled.
  4. YOLO, or after Run: `startSwarm` (generalised; rename it `startLanes` if cleaner) starts one session per part with `options.provider/model` from the part. The prompt stays the same as the swarm's ("you are agent i of n, the others work on…").
- The parent chat stays as the place that shows the plan card and links to the lanes.
- An empty message with Multi can use the PROJECT.md todo tasks, as swarm `fromPlan` did. The orchestrator then only assigns models. This is the builder's call; keep it if it's cheap.

### Removing Swarm

- Remove the `swarm` mode from `MODES`, the swarm state and UI in `ChatPanel.jsx`, and the subagents strategy.
- Keep the `/api/projects/:id/swarm` route only if Multi uses it. Otherwise replace it with the Multi endpoints.
- Old saved chats with `mode: 'swarm'` items must still render.

### Storage: `options.route`, not a model sentinel (builder note)

Failover rewrites `s.options.model` (`sessions.mjs:672`), and `processEnv` gets `o.model`, so a sentinel model id would break both. Store the choice as `s.options.route = 'auto' | 'multi' | null`. `options.provider/model` stay a real model: the one the last turn used, or the default. Choosing a normal model in the menu sets `route: null`.

### Chat model menu (user decision)

The menu `pickModel` in `ChatPanel.jsx` becomes:

```
Auto                     ✓ (when route = auto)
Multi
───────────
CLAUDE
  Opus · Sonnet · Haiku   (project models of this provider)
OPENROUTER
  qwen/qwen3-coder:free
CODEX
  GPT-… 
───────────
Other Model…
Edit Project Models…
```

- It shows only the models picked for the project (`project.config.models`), one section per provider, in the order of the providers list, with the provider name as a header. The section items show the model name without the `· Provider` suffix.
- Leave out providers that have no project models.
- The pill shows `Auto`, `Multi`, or the model name.

### Provider scan: newest models when picking project models (user decision)

The user said the model list is whatever the project picks, plus a provider scan. So "newest" belongs in `ProjectModels.jsx` and `listModels` (`server/providers.mjs:269`), not in the chat menu.

- Sort every scanned list newest first by release date: OpenRouter `created`, Anthropic `/v1/models` `created_at`, OpenAI-compatible `created`. Models without a date go after the dated ones, in the provider's order. `listModels` returns `created` (ISO or epoch ms) on each entry.
- A **Rescan** button per provider in `ProjectModels.jsx` clears that provider's cache (`clearModelsCache` and the server's `orCache`) and fetches again.
- Codex, Gemini, Copilot and Qwen have no model list API. Update `ENGINE_MODELS` (`providers.mjs:261`) to current ids. Where a CLI prints its model choices (for example in `--help`), parse them during the scan and fall back to the built-in list. That's the builder's call, per CLI. Users can still add ids by hand (`extraModels`).
- Claude subscription and the Anthropic API keep the aliases `opus`, `fable`, `sonnet` and `haiku`, which always point to the newest version. With an Anthropic API key, also show the scanned dated models.

## Left to the builder

- Endpoint names and shapes for Multi run/cancel.
- The exact orchestrator prompts. Keep them short: the default orchestrator is the strongest model, so each call costs real tokens.
- Where the orchestrator picker sits inside the Models screen (`src/components/Models.jsx`).
- How the Auto/Multi label looks in the model pill: `Auto`, or `Auto · Sonnet` after a pick.
