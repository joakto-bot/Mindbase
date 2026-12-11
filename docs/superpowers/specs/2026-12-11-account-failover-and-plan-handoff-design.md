# Account failover, waiting for limits, and plan → fresh execution session

Date: 2026-12-11. Status: approved and implemented on 2026-12-11 (server/failover.mjs, sessions.mjs, accounts.mjs, providers.mjs; Settings → AI Accounts & Models). See "Builder notes" at the end.

## Intent and why

The user works on subscription plans (Claude Pro/Max, ChatGPT, Gemini…) whose usage limits run out mid-work.
They want Mindbase to keep working instead of stopping: switch to the next best account, carry the conversation
over, and if nothing is left, wait for the limit to reset and continue on its own. Separately, they want to stop
wasting tokens when a new project starts: the planning discussion is long, and the execution should not drag it
along as context.

Success: a long task (chat, Loop, Swarm) started in the evening is still progressing or finished the next morning,
even though one or more limits were hit, without the user touching anything.

## Goals

1. **Plan, then a fresh execution session.** For the first chat of a new project (the "Refine the plan" chat
   that `NewProject.jsx` starts in plan mode), approving the plan does not continue in the same chat. Mindbase saves the plan,
   opens a new chat in the project's default permission mode, and sends it only the approved plan + a short "execute
   the plan from PROJECT.md" prompt. PROJECT.md and memory come in through the normal system prompt.
2. **Several accounts, including several of the same app.** E.g. two Claude subscriptions, two ChatGPT (Codex) ones.
3. **Fallback queue.** A global, user-ordered list of `{ account, model }` entries ("Fallback order") in
   Settings → AI Accounts & Models. The chat's current model is always tried first; the queue gives what comes next.
4. **Automatic switch** when an account's limit is reached or nearly reached, with the conversation context carried over.
5. **Context transfer mode** as a setting, default **A (full)**:
   - **A, full:** between accounts of the same app, the new account resumes the exact same conversation (Claude:
     copy the CLI session file into the new account's config dir and `--resume` it; Codex: same idea if its session
     store allows, otherwise as across apps). Across apps, the full transcript is sent as text (trimmed only to
     what fits the target model's context window).
   - **B, summary:** the new account gets PROJECT.md, the memory brief and the last messages (the existing
     `recentHistory`, ~12 000 chars). Cheaper, loses detail.
6. **Wait and resume.** When every queue entry is exhausted, the chat shows a waiting card ("Waiting for the limit,
   resuming at 15:40", buttons *Resume now* / *Cancel*) and resumes the interrupted turn by itself when the earliest
   limit resets. The wait survives an app restart. Loops and swarm lanes continue too.

## Non-goals

- Moving prompt cache between accounts: impossible (the cache belongs to the account). The first turn on the new
  account always pays for the full context; this is stated in the UI help for setting A.
- Changing manual model switching in the chat.
- Mid-stream splicing of a half-written answer: an interrupted turn is restarted on the new account with
  "continue where it stopped", the partial answer stays visible above.

## Anti-goals (failure even if it "works")

- Silent switching: every switch and every wait must leave a visible note in the chat (which account, why).
- Losing work: a switch must never drop the user's queued messages, the loop state or the checkpoint.
- Endless retry storms: retries without a known reset time are spaced out (see below), never a tight loop.
- Plugins/skills silently missing on the second Claude account.

## Constraints and findings from the code

- Accounts today are one per app: account providers use `id === kind` (`server/providers.mjs` `addAccount`).
  Projects and chats store provider ids, so the existing ids (`subscription`, `codex`, …) must keep working.
- Separate logins per app: Claude Code reads `CLAUDE_CONFIG_DIR`; Codex reads `CODEX_HOME`. Gemini, Copilot and
  Qwen need checking; if an app has no supported way to keep a second login, it stays one-account-only
  (the UI just does not offer "add another" for it).
- A second `CLAUDE_CONFIG_DIR` does not see `~/.claude/plugins`, skills, settings. The new dir must get directory
  junctions (Windows, no admin needed) to the main `plugins` and `skills` folders, and a copy of `settings.json`.
- Limits: the Claude CLI emits `rate_limit_event` with `rate_limit_info` (status, utilization, `resetsAt`,
  `rateLimitType`). Today it is stored in one global `limits` object (`server/sessions.mjs:46`) and only displayed
  (`TokenUsage.jsx`). It must become per account. A hard stop arrives as an error result / message mentioning the
  usage limit. Codex reports `usage limit reached` (already translated in `server/engines.mjs`); other engines need
  their limit messages matched by pattern.
- Context across apps already exists in a small form: `recentHistory()` + `projectPrompt(p, true)` in
  `startEngineTurn`.
- Plan approval today: `ExitPlanMode` approval switches the same session to bypass mode
  (`server/sessions.mjs:815` and `:841`).
- Terms of use: rotating several Claude consumer accounts to get around usage limits may break Anthropic's terms.
  Mindbase is a public release, so when a user adds a second account of the same app, show a one-line notice
  (our call; the user can turn the feature off by simply not adding a second account).

## Approaches considered (context transfer)

| | What | Trade-off |
|---|---|---|
| A, full | Same app: resume the real session on the new account. Other app: whole transcript as text. | Nothing lost; first turn on the new account is expensive (no cache). |
| B, summary | PROJECT.md + memory brief + recent messages. | Cheap; details of the conversation are lost. |
| C, mixed | A within one app, B across apps. | Proposed by the assistant; the user chose instead: **A or B as a setting, default A**. |

## Design (decided with the user)

### Data

- `providers.json` entries for accounts gain an optional `configDir` (absolute path under the Mindbase data dir,
  e.g. `accounts/subscription-2/`). The first account of each app keeps its id and has no `configDir` (uses the
  app's default location). Additional accounts get ids like `subscription-2`, `codex-2`, with a user-editable name
  ("Claude (work)").
- Settings keys (`server/settings.mjs` `DEFAULTS`):
  - `failover.enabled`: `true`
  - `failover.queue`: `[]` of `{ provider, model }`
  - `failover.context`: `'full' | 'summary'`, default `'full'`
  - `failover.switchAt`: utilization at which the next turn goes to the next account, default `0.95`
  - `failover.wait`: `true` (wait for reset when everything is exhausted)
- Per-account limit state kept in memory and in `providers-meta.json`: `{ [providerId]: { status, utilization, resetsAt, at } }`.
  An account counts as exhausted until its `resetsAt` (or, when unknown, until the next retry time).
- Session index (`.mindbase/sessions/index.json`) gains: `account` history (which provider answered which turn),
  `waiting: { until, reason, prompt }` for a pending resume, and per-account Claude session ids
  (`claudeSessionIds: { [providerId]: id }`) so a later switch back resumes the right file.

### Login for extra accounts

`server/accounts.mjs` `login(kind)` takes an optional provider id; for an extra account it opens the console with
`CLAUDE_CONFIG_DIR` / `CODEX_HOME` set to that account's `configDir`. Status checks run with the same env.
`processEnv()` (Claude) and `runEngineTurn()` (engines) add the env var when the provider has a `configDir`.
Creating a Claude `configDir` makes junctions to `~/.claude/plugins` and `~/.claude/skills` and copies `settings.json`.

### Switching

1. **Before a turn** (`sendRaw`): if the chat's account is marked exhausted or its utilization ≥ `switchAt`, pick
   the first entry (chat's own model first, then `failover.queue` in order) whose account is not exhausted, set
   `s.options.provider/model` to it for this chat, and add a note "Claude (main) is at 96% of its limit; switched to
   ChatGPT · gpt-5.1-codex."
2. **During a turn:** when a limit error arrives (Claude result/error, engine `done` with a limit error), mark the
   account exhausted, pick the next entry the same way, and re-send the same user prompt prefixed with
   "The previous answer was cut off by a usage limit; continue where it stopped." A turn is retried on at most every
   queue entry once.
3. **Context on switch:**
   - Same app + `full`: copy the CLI session jsonl from the old account's dir to the new one's (Claude:
     `<configDir>/projects/<cwd-slug>/<sessionId>.jsonl`), then `--resume` it.
   - Other app + `full`: send the whole transcript as plain text (same format as `recentHistory`, without the
     12 000-char cap; trimmed from the oldest side to ~60% of the target model's context window when known).
   - `summary`: the current `recentHistory` path.
4. Loops: the loop continues on the new account; iteration count is unchanged. Swarm lanes switch independently.

### Waiting

When no entry is usable and `failover.wait` is on: set `s.waiting = { until, reason, prompt }`, status `waiting`,
show the waiting card. `until` = the earliest known `resetsAt` among queue accounts plus 1 minute; when no reset time
is known, retry after 30 min, then 60, then every 120 min. A timer (reusing `server/scheduler.mjs` if it fits)
resumes the turn. On server start, waiting sessions are re-armed. *Resume now* tries immediately; *Cancel* clears
the wait and leaves the chat idle. Without `failover.wait`, the chat stops with an error note, as today.

### Plan → fresh execution session

In the project-creation flow the first chat is marked `planKickoff: true` (sent by `NewProject.jsx`). When its
`ExitPlanMode` request is approved:
1. Let the plan agent finish writing PROJECT.md, which the kickoff prompt already asks for. The plan text from the
   `ExitPlanMode` input is also kept.
2. End the plan chat's process; the plan chat stays in the list, titled "Plan: …".
3. Create a new session with the project's default options (not plan mode), titled "Execute plan", and send:
   the approved plan text + "Execute this plan. PROJECT.md holds the goals; update statuses as you go."
4. The UI switches the chat panel to the new session (same mechanism as `localStorage mb-chat:<id>`, via a
   broadcast event).

### UI

- Settings → AI Accounts & Models: "Add another account" per app that supports it (with the terms notice for a
  second account of the same app), a name field, and a sign-in button.
- New section "When a limit runs out": the fallback order (drag to reorder, add from connected models), context
  mode A/B with one sentence each (A says that the first turn on the new account reads the whole context without
  cache), the switch threshold, and "Wait for the limit and continue".
- Chat: switch notes; waiting card with a countdown; the model pill shows the account actually answering.
- Token Usage: limits shown per account.

## Calls made by the assistant (the user can correct them)

- **Going back to the better account:** a switch only lasts until the chat's own account has its limit back.
  At the next turn after its `resetsAt` the chat returns to it. With `full`, it resumes its old session and gets
  the turns made elsewhere as text; with `summary`, the usual summary.
- Failover also works in Quick Chat. Background calls (Auto-pick, auto-capture) use the account the chat is on at that moment.
- Plan handoff only applies when the planning chat runs on Claude (other apps have no plan approval step).
- Notice for a second account of the same app: one line, not a blocker.

## Left to the builder

- Exact limit-error patterns per app (collect real messages; keep them in one table with tests like
  `engines.test.mjs`).
- Whether Codex sessions can be moved between `CODEX_HOME` dirs; if not, use the cross-app path.
- Which of Gemini/Copilot/Qwen support a separate login dir.
- Context-window sizes for trimming (known for Claude aliases and OpenRouter; a safe default otherwise).
- Tests: queue selection, exhausted/reset bookkeeping, wait-time computation, session-file copy, kickoff handoff.

## Builder notes (2026-12-11)

- Second accounts: only Claude Code (`CLAUDE_CONFIG_DIR`) and Codex (`CODEX_HOME`). Gemini CLI, Copilot CLI and Qwen Code keep one login per Windows user, so the UI does not offer "Add another account" for them.
- Codex conversations are not moved between `CODEX_HOME` folders: a second Codex account gets the transcript as text (the cross-app path).
- Claude Code conversations move between accounts by copying `<config dir>/projects/<cwd slug>/<id>.jsonl`; done in `spawnProcess` whenever the login folder changes, so a manual model switch is covered too. In mode `summary` the new account starts fresh with the last messages instead.
- Turns another app answered while a conversation store ("claude" or one engine account) was idle are sent to it as text when it takes over again (`holderAt` in the session index).
- Limit patterns: one table in `server/failover.mjs` (`LIMIT_PATTERNS`), checked only on error results, on the CLI's `<synthetic>` limit message, or on stderr when the process quits. Tests: `server/failover.test.mjs`.
- When no account is under the switch threshold, an account that is nearly full is still used before waiting.
- Plan handoff: approving `ExitPlanMode` in the kickoff chat answers "deny + approved, only save the plan" and sends `set_permission_mode` (acceptEdits), so the plan chat writes PROJECT.md but does not start coding; after that turn the new "Execute plan" chat opens. The plan text comes from `input.plan` or `input.planFilePath`.
- Not verified live yet: an actual limit hit on a second account, and the handoff end to end in the app.
