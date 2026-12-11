# Auto and Multi models, sectioned model menu, provider scan: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Auto (an orchestrator picks one model per message) and Multi (the orchestrator splits a task into parallel lanes, one model per lane) to the chat model menu. Split that menu into provider sections, replace the Swarm mode with Multi, and make the provider scan show the newest models first.

**Architecture:** A new `server/router.mjs` holds the pure prompt, validation and lane helpers plus one IO function, `askOrchestrator`. `server/sessions.mjs` calls it in `startTurn` (Auto) and in new Multi plan/run functions, which replace `startSwarm`. The UI changes stay in `ChatPanel.jsx` (menu, notes, plan card), with a pure section helper in `src/lib/modelMenu.mjs`, and in `ProjectModels.jsx`/`Models.jsx` (rescan, orchestrator picker).

**Tech Stack:** Node ESM server, `node --test`, React (Vite), Electron, Claude CLI (`claude -p`).

**Spec:** `docs/superpowers/specs/2026-12-11-auto-multi-models-design.md`

## Global Constraints

- The routing choice is stored as `s.options.route = 'auto' | 'multi' | null`. Never use a sentinel in `options.model`, because failover and `processEnv` read it.
- Auto and Multi only pick models from `project.config.models`. An invalid pick means the project's default model (`project.config.defaults` provider/model, or the first project model).
- When the orchestrator fails, the chat goes on with its current model and adds a `note` with tone `warn` that gives the reason.
- Multi has 2–8 parts. Not YOLO (`permissionMode !== 'bypassPermissions'`): wait for Run. YOLO: start right away.
- New setting `'models.orchestrator': null`. `null` means the strongest available model: the first of `opus`, `fable`, `sonnet` on the `subscription` provider when it's in the providers list, else the first project model.
- Usage of routing calls is recorded with `source: 'router'`.
- UI copy says "AI", not "Claude", unless it means the Claude account (memory: Mindbase is a general AI workbench).
- Old saved chats with `mode: 'swarm'` items must still render.

## Review Focus

- The orchestrator returns prose or a model outside the project list: the turn still runs on the default model, with a warn note (Task 1 tests `validatePick`/`validateParts` with junk input).
- A failover switch during an Auto chat must not reset `route`. The next message is still routed (Task 2 test on `withPick`).
- The user picks a normal model from the menu in an Auto chat: `route` becomes `null` and no more routing happens (Task 2, `setSessionOptions`).
- Multi with only one project model: no orchestrator split call. One lane runs with that model after the same confirmation (Task 3 test `planParts` short-circuit).
- A project with a provider that was removed: the menu section helper skips models whose provider is missing, so the menu doesn't crash (Task 4 test).

---

### Task 1: Router core (`server/router.mjs`)

**Files:**
- Create: `server/router.mjs`, `server/router.test.mjs`
- Modify: `server/util.mjs:86` (`runClaude` gets an `env` option), `server/autopick.mjs` (use the shared `parseJsonAnswer`), `server/settings.mjs:7` (add `'models.orchestrator': null`)

**Interfaces:**
- Produces:
  - `parseJsonAnswer(out: string) -> object`: moved from autopick's `parseAnswer`. Export it from `server/util.mjs`.
  - `runClaude(args, { cwd, input, timeoutMs, env })`: `env` is passed to `spawn`, defaulting to `process.env`.
  - `strongestEntry(providers: [{id, kind}], projectModels: [{provider, model}]) -> {provider, model} | null`
  - `orchestratorEntry(settings, providers, projectModels) -> {provider, model} | null`: `settings['models.orchestrator']` if its provider still exists, else `strongestEntry`.
  - `describeModels(projectModels, providers, modelInfo?: Map<string,{context,free,created}>) -> string`: one line per model, `- <provider>/<model>: <label>, <kind>, <ctx>k ctx, free|paid`.
  - `routePrompt(task, modelsText, current: {provider, model}) -> string`: asks for `{"provider","model","why"}` only.
  - `splitPrompt(task, modelsText, max = 8) -> string`: asks for `{"parts":[{"task","provider","model","why"}]}`, 2..max parts.
  - `validatePick(answer, projectModels) -> {provider, model, why} | null`
  - `validateParts(answer, projectModels, fallback: {provider, model}) -> [{task, provider, model, why}]`: drops empty tasks, replaces invalid models with `fallback`, cuts to 8 parts, and returns `[]` if no valid task is left.
  - `async askOrchestrator(prompt, { projectId, entry }) -> object` (parsed JSON): Claude-compatible providers go through `runClaude(['-p','--model',model,'--output-format','json','--no-session-persistence','--safe-mode','--tools',''], { input: prompt, env, timeoutMs: 90000 })` with `env` from `processEnv(entry.provider, entry.model)`, then `trackJson(out, { source: 'router', projectId })`. Engine kinds go through `askOnce(kind, { model, prompt, cwd: DATA_DIR, env: accountEnv(kind, configDir) })`, as `testProvider` does in `server/providers.mjs:355`.

- [ ] **Step 1: Write the failing tests in `server/router.test.mjs`**

```js
const PM = [{ provider: 'subscription', model: 'opus' }, { provider: 'subscription', model: 'haiku' }, { provider: 'or1', model: 'qwen/qwen3-coder:free' }];
test('validatePick accepts a project model', () => {
  assert.deepEqual(validatePick({ provider: 'or1', model: 'qwen/qwen3-coder:free', why: 'cheap' }, PM), { provider: 'or1', model: 'qwen/qwen3-coder:free', why: 'cheap' });
});
test('validatePick rejects models outside the project', () => {
  assert.equal(validatePick({ provider: 'subscription', model: 'sonnet' }, PM), null);
  assert.equal(validatePick('nonsense', PM), null);
  assert.equal(validatePick(null, PM), null);
});
test('validatePick treats a missing provider as subscription', () => {
  assert.equal(validatePick({ model: 'haiku' }, PM).provider, 'subscription');
});
test('validateParts replaces bad models with the fallback and caps at 8', () => {
  const parts = Array.from({ length: 10 }, (_, i) => ({ task: `t${i}`, provider: 'x', model: 'y' }));
  const out = validateParts({ parts }, PM, PM[0]);
  assert.equal(out.length, 8);
  assert.deepEqual([out[0].provider, out[0].model], ['subscription', 'opus']);
});
test('validateParts drops empty tasks and returns [] for junk', () => {
  assert.deepEqual(validateParts({ parts: [{ task: '  ' }] }, PM, PM[0]), []);
  assert.deepEqual(validateParts('x', PM, PM[0]), []);
});
test('strongestEntry prefers opus on the subscription', () => {
  assert.deepEqual(strongestEntry([{ id: 'subscription', kind: 'subscription' }], PM), { provider: 'subscription', model: 'opus' });
  assert.deepEqual(strongestEntry([{ id: 'or1', kind: 'openrouter' }], [PM[2]]), PM[2]);
  assert.equal(strongestEntry([], []), null);
});
test('orchestratorEntry falls back when the saved provider is gone', () => {
  const s = { 'models.orchestrator': { provider: 'gone', model: 'm' } };
  assert.deepEqual(orchestratorEntry(s, [{ id: 'subscription', kind: 'subscription' }], PM), { provider: 'subscription', model: 'opus' });
});
test('parseJsonAnswer reads the CLI json envelope and bare JSON in prose', () => {
  assert.deepEqual(parseJsonAnswer(JSON.stringify({ result: 'ok {"model":"haiku"} done' })), { model: 'haiku' });
  assert.throws(() => parseJsonAnswer('no json here'));
});
```

- [ ] **Step 2: Run** `node --test --no-warnings server/router.test.mjs`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the Produces list above. Move `parseAnswer` from `server/autopick.mjs` to `parseJsonAnswer` in `server/util.mjs`, and make autopick import it. Keep the prompts under ~25 lines each. The strongest model is the default orchestrator, so every word costs tokens.
- [ ] **Step 4: Run** `npm test`. Expected: all pass, including the existing autopick-related tests.
- [ ] **Step 5: Commit** `feat: router core for Auto/Multi model selection`

### Task 2: Auto routing in sessions

**Files:**
- Modify: `server/sessions.mjs` (`startTurn` at ~1036, `setSessionOptions` at ~1237, `meta()` at ~91 to expose `route` and `autoPick`), `server/router.mjs` (add `withPick`), `server/router.test.mjs`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:
  - `withPick(options, pick: {provider, model}) -> options`: returns `{ ...options, provider, model }` and keeps `route`.
  - Session meta fields `route` (`'auto' | 'multi' | null`) and `autoPick` (`{provider, model, why} | null`).
  - A chat item `{ kind: 'note', tone: 'info', route: { provider, model, why }, text: 'Auto → <label>: <why>' }`.

- [ ] **Step 1: Failing test:** `withPick({ route: 'auto', provider: 'subscription', model: 'opus', permissionMode: 'acceptEdits' }, { provider: 'or1', model: 'q' })` deep-equals `{ route: 'auto', provider: 'or1', model: 'q', permissionMode: 'acceptEdits' }`.
- [ ] **Step 2: Run** `node --test --no-warnings server/router.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - In `startTurn`, before the autopick block: if `s.options.route === 'auto'` and the project has 2 or more models, broadcast the transient text `Choosing a model for this task…`. Then call `askOrchestrator(routePrompt(...))`, run `validatePick`, and on success set `s.options = withPick(s.options, pick)`, `s.autoPick = pick`, `s.home = null`, and add the route note. If the pick is null or the call throws, add a warn note: `Auto could not pick a model (<reason>). Using <current label>.`
  - The existing `signature()` check in `sendRaw` already restarts the process with `--resume` when the model changes.
  - In `setSessionOptions`: if `options.model` or `options.provider` is set and `options.route` is not, set `route: null`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Auto picks a project model per message`

### Task 3: Multi (replaces the process swarm on the server)

**Files:**
- Modify: `server/sessions.mjs` (replace `startSwarm` at ~1070 with `startLanes`, add `planMulti`, `runMulti`, `cancelMulti`, and Multi handling in `send` at ~992), `server/index.mjs:322` (routes), `server/router.mjs` (add `lanePrompt`, `planParts`), `server/router.test.mjs`

**Interfaces:**
- Produces:
  - `lanePrompt(i: number, parts: [{task}]) -> string`: the same text as today's swarm prompt (`[Mode: Multi, agent i of n]`, the task, the list of the other parts, and the "work only on your task…" rule copied from `startSwarm`).
  - `async planParts(task, projectModels, { ask, fallback }) -> parts`: with 1 project model it returns `[{ task, ...projectModels[0], why: 'only model in the project' }]` without calling `ask`. Otherwise it returns `validateParts(await ask(splitPrompt(...)), …)`. `ask` is injected so it can be tested.
  - `startLanes(projectId, parts, { group, parentKey }) -> meta[]`: one session per part, with `s.group`, `s.lane`, `s.parent = parentKey`, `s.options.provider/model` from the part and `route: null`, title `Multi i/n: <task>` (70 chars max).
  - A chat item `{ kind: 'multi-plan', id, parts, status: 'pending' | 'started' | 'cancelled', lanes?: [key] }` on the parent chat.
  - Routes: `POST /api/projects/:id/sessions/:key/multi/run` with body `{ itemId, parts }` returns `meta[]`; `POST /api/projects/:id/sessions/:key/multi/cancel` with body `{ itemId }` returns `{ ok: true }`.
  - In `send`, when `s.options.route === 'multi'`: add the user item, run `planParts` (in an empty message, use the PROJECT.md todo tasks as part texts, which needs `fromPlan` logic moved from `startSwarm`, then ask the orchestrator only to assign models), add the `multi-plan` item, and run it right away if YOLO. Never call `sendRaw` on the parent.
- [ ] **Step 1: Failing tests:**
  - `planParts('x', [PM[0]], { ask: () => { throw new Error('must not call'); }, fallback: PM[0] })` returns 1 part with the model `opus`.
  - `planParts` with `ask` returning junk returns `[]`.
  - `lanePrompt(1, [{task:'a'},{task:'b'}])` includes `agent 2 of 2` and `a`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the list above. An empty parts list adds a warn note `Multi could not split this task (<reason>).` and nothing starts. `runMulti` accepts edited parts from the client, validates them again with `validateParts`, and refuses an item that isn't `pending`. Remove the `/swarm` route.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Multi splits a task into parallel lanes with a model each`

### Task 4: Chat UI: sectioned menu, Auto/Multi, notes, plan card, Swarm removed

**Files:**
- Create: `src/lib/modelMenu.mjs`, `server/modelmenu.test.mjs` (lives in `server/` because `npm test` only scans `memory-engine/ server/ scripts/`)
- Modify: `src/chat/ChatPanel.jsx` (`MODES` at line 19 drops `swarm`; the swarm state at ~709, the send branch at ~797, the `canSend` at ~852 and the swarm UI at ~965–990 go; `pickModel` at ~866 is rewritten; the pill at ~1049; item rendering at ~332 gets the `route` note and the `multi-plan` card), `src/styles/workbench.css` (card styles, using the existing tokens)

**Interfaces:**
- Consumes: the session meta `route` and `autoPick`, the `multi-plan` item, and the Multi routes from Task 3.
- Produces: `modelMenuSections(projectModels, providers) -> [{ provider: {id, name}, models: [{provider, model, label}] }]`. Providers come in the order of the providers list, providers without project models are skipped, models whose provider is missing are dropped, and `label` is `modelLabel(...).split(' · ')[0]`. Pass `modelLabel` in, or reimplement the 3-line label logic inside the `.mjs`, so the test doesn't import JSX.

- [ ] **Step 1: Failing tests:** sections follow the providers order; an unknown provider is dropped; an empty project gives `[]`.
- [ ] **Step 2: Run** `node --test --no-warnings server/modelmenu.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement the helper.** Then the menu: `Auto` and `Multi` checked by `opts.route`, which set `{ route }`. Then `'-'`, then for each section a disabled header item with the provider name (check what `openMenu` supports for headers, and add a `header: true` item style if needed), its models, `'-'`, `Other Model…`, and `Edit Project Models…`.
  - Pill: `Auto`, `Multi`, or the model name. With Auto and an `autoPick`, show `Auto · <label>`.
  - Route note: a compact line `Auto → <label> · <why>`. Clicking it opens the same menu. A pick there sets `route: null` as in Task 2, so the user has deliberately left Auto.
  - Plan card: each part has its task text (editable textarea) and a model `<select>` with the project models, plus **Run** and **Cancel** while `pending`. Once `started` it shows the lane links (open each lane chat). Old `swarm` items keep their current rendering.
- [ ] **Step 4: Verify.** Run `npm test` and `npm run build` with no errors. Then run the app (`run` skill). Check that the menu shows the sections, that Auto adds a route note on send, that Multi in a non-YOLO chat shows the card and Run starts the lanes in the chats list, that YOLO starts them right away, and that the Swarm mode is gone.
- [ ] **Step 5: Commit** `feat: sectioned model menu with Auto and Multi; Swarm mode replaced`

### Task 5: Provider scan: newest first, rescan, current CLI lists

**Files:**
- Modify: `server/providers.mjs` (`ENGINE_MODELS` at 261, `modelsOf` at ~284: add `created` and sort; export `clearModelCache(providerId)`, which also resets `orCache`), `server/index.mjs` (add `POST /api/providers/:pid/rescan`), `src/components/ProjectModels.jsx` (a **Rescan** button in `ProviderModels`), `src/components/Models.jsx` (`clearModelsCache(id?)` clears one provider)
- Test: `server/providers-sort.test.mjs`

**Interfaces:**
- Produces: `sortNewest(list: [{id, created?}]) -> list`. Entries with `created` come first, newest first. The rest keep their input order. Export it from `server/providers.mjs`.
- [ ] **Step 1: Failing tests:** `sortNewest([{id:'a'},{id:'b',created:1},{id:'c',created:5}])` gives the ids `['c','b','a']`. A list with no dates keeps its order.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement.** Map `created`:
  - OpenRouter: `m.created * 1000`.
  - Anthropic `/v1/models`: `Date.parse(m.created_at)`. With the `anthropic` kind, return the aliases and then the scanned dated models.
  - OpenAI-compatible: `m.created * 1000`.

  Then update `ENGINE_MODELS` to current ids. Check each CLI's `--help` or docs. If a CLI prints model choices, parse them in `modelsOf`, cache them for 1 hour, and fall back to the list. Keep `default` first.
- [ ] **Step 4: Verify.** Run `npm test`. Then, in the app, open Settings > Project models: OpenRouter's newest models come first and Rescan refreshes the list.
- [ ] **Step 5: Commit** `feat: provider scan lists newest models first, with rescan`

### Task 6: Orchestrator picker in Settings > Models

**Files:**
- Modify: `src/components/Models.jsx` (a new "Orchestrator" row at the top of the Models screen, built from `ModelPicker` at line 62 plus a "Strongest available" default option), `server/settings.mjs` (already has the key from Task 1)

- [ ] **Step 1: Implement.** A row labelled `Orchestrator (Auto and Multi)` with a select: `Strongest available (default)` saves `null`, else any provider/model through `ModelPicker`, saving `{ provider, model }` to `'models.orchestrator'` through the existing settings API. The help text says the orchestrator runs once per Auto message and once per Multi task, so a strong model costs more.
- [ ] **Step 2: Verify.** Run `npm run build`. Then pick a different orchestrator in the app, send an Auto message, and check in Settings > Token usage that a `router` entry is billed to that provider.
- [ ] **Step 3: Commit** `feat: choose the orchestrator model for Auto and Multi`

### Task 7: Wrap-up

- [ ] Run `npm test` and `npm run build`. Expected: all green.
- [ ] Add to `PROJECT.md` `## Log`: `- 2026-12-11: Auto/Multi model routing, sectioned model menu, Swarm replaced by Multi, newest-first provider scan.` Mark the matching goal or task `[x]` if one exists.
- [ ] Write a `memory_write` note of type `decision`, part_of the Smart context hub: Auto/Multi via `options.route`, the orchestrator is the strongest model by default, and Swarm was removed in favour of Multi.
- [ ] Commit `docs: log Auto/Multi work`
