# Split editor groups + AI Chats status colours (design)

Date: 2026-12-11. Agreed with the user in chat.

## Intent
Run several AI chats at once and watch them side by side (e.g. 4 chats in a 2x2 grid), the way VS Code splits editors. In the AI Chats side view, see at a glance which chats need attention.

## Goals
1. **Nested editor splits like VS Code.** Any editor group can split right/down again, any depth. Each group has its own tabs and active tab. Sashes resize splits. Works for every editor type, chats are the main use.
2. **Status colours in AI Chats (ChatsView rows):**
   - **red**: work broke: turn ended with an error, the AI process died mid-turn, or Mindbase closed while it was working.
   - **blue**: usage limit: chat is waiting for a limit reset (`status: 'waiting'`) or the turn gave up on a limit.
   - **green**: the turn finished normally and the user has not seen the chat since.
   - Stop pressed by the user: no colour (normal).
   - Colour clears when the chat is shown (side bar chat or a visible tab in any group), and red/blue also clear when a new turn starts.

## Non-goals
- No floating / detached windows.
- No same tab open in two groups at once (tab ids stay unique; split *moves* the tab, except the Welcome tab).
- No change to the chat engine or failover logic beyond recording the outcome.

## Approaches
- **A. Own layout tree (chosen).** Flat `tabs` list stays (all other code keeps using `wb.tabs`); new `layout` tree places tab ids into groups. Reuses `Sash` from `parts.jsx`. No new dependency.
- B. Library (flexlayout-react / react-mosaic): fast, but new dep, own styling that fights the VS Code look, and it would own tab state that `wb.jsx` already owns. Rejected.
- C. Grid presets only (max 4 groups): cheaper, but the user chose full nested splits.

## Design

### Layout state (`src/workbench/wb.jsx`)
```
layout = { type:'split', dir:'row'|'col', sizes:[0.5,0.5], children:[node,...] }
       | { type:'group', id:'g1', tabs:['tabId',...], active:'tabId'|null }
focusedGroup: 'g1'
```
- `wb.tabs` stays the flat list of all tab objects. `wb.active` = active tab of the focused group (keeps StatusBar, Explorer, commands working).
- Persist with the tabs: `mb-layout-tree:<project>`; on load drop unknown tab ids; tabs not in any group go to the first group. Old saved state (no tree) = one group with all tabs.
- `openEditor(type, input, {group})` opens in the focused group (or `group`); if the tab already exists in another group, focus that group instead of moving it.
- `closeEditor` removes the id from its group; an empty group is removed and its parent split collapses (a split with one child becomes that child). Last group never removed.
- New actions: `splitEditor(dir)` (move active tab to a new group right/down of the focused one; Welcome or empty group → new group with Welcome-free empty state), `moveTabToGroup(tabId, groupId, index)`, `focusGroup(id)`, `setSplitSizes(path, sizes)`, `joinAllGroups()`.

### Rendering (`src/workbench/EditorArea.jsx`)
- `EditorArea` renders the tree recursively: split → flex row/column with `Sash` between children (min ~120px per child); group → the current tab bar + breadcrumbs + bodies, scoped to that group's tabs.
- Inactive tabs stay mounted hidden (as today). Moving a tab between groups remounts it; acceptable (chat state lives on the server).
- Focused group gets a subtle top border/highlight; clicking anywhere in a group focuses it.
- Group tab bar actions (right side, like VS Code): Split Right, More (Split Down, Close Group, Close All).
- Drag & drop: tab onto another group's tab bar → move there; onto a group body → drop overlay with 5 zones (center = move into group, left/right/top/bottom = split that group and place the tab). Also accept drag of a chat row from ChatsView (`text/mindbase-chat` with key) the same way.
- `visible` passed to editors = tab is the active tab of its group (not "focused group"), so 4 chats all stream live.

### Commands / keys (`Workbench.jsx`)
- `workbench.action.splitEditorRight` Ctrl+\\, `splitEditorDown`, `focusNextGroup` / `focusPreviousGroup`, `focusGroup1..4` Ctrl+1..4, `joinAllGroups`, `closeGroup`. Next/previous editor commands act inside the focused group.
- ChatsView context menu: "Open in Editor to the Side" (new group right). Middle-click / Ctrl+click on a chat row = open to the side.

### Chat outcome (`server/sessions.mjs`)
- Add `s.outcome` and `s.outcomeAt` to `meta(s)` and the persisted index:
  - `'done'` when `onResult` ends normally (no error, not interrupted by user).
  - `'error'` when the result is an error (not limit, not user stop), the process exits while running and it is not a limit / not `killedOnPurpose`, or on load a stored session whose status was `running`/`permission` (Mindbase closed mid-turn).
  - `'limit'` when the chat enters `waiting` or a limit failover gives up.
  - `null` (cleared) when a new turn starts or the user stopped it (`interrupt` / close sets a flag that `onResult`/exit read).
- `status: 'waiting'` already exists; blue shows for `waiting` or `outcome === 'limit'`.

### Seen tracking (client)
- `localStorage['mb-chat-seen']` = `{ "<pid>:<key>": isoTime }`. When a chat is visible (side bar chat panel shown, or active tab of any group, and window focused), write `now`.
- Green = `outcome === 'done' && outcomeAt > seen`. Red/blue = their outcome regardless of seen until shown, then cleared by writing seen (> outcomeAt); a new outcome makes it colour again.
- Put the helper in `src/lib/chatStatus.js`: `chatColor(s, seen) → 'error'|'limit'|'done'|null`, used by ChatsView (dot + left border + title tint) and optionally the Activity Bar badge (count of red+green+blue).
- Colours: use theme tokens (`--wb-error` red, `--wb-info`/link blue, a green token; add to `tokens.css` if missing). Running/permission dots keep their current look and win over colours.

## Left to the builder
- Exact CSS of drop overlay and focus highlight (follow existing workbench.css).
- Whether Activity Bar badge is added (nice-to-have).
- Size minimums for sashes.

## Done when
- 4 chats can be open in a 2x2 layout built by splits/drag, all streaming at once, layout survives restart.
- Nested split (split a group that is already in a split) works; closing groups collapses cleanly.
- ChatsView: an errored chat is red, a limit-waiting chat blue, a finished unseen chat green; opening it clears the colour; user stop gives no colour.
- `npm run build` passes; checked in the running app (Playwright via electron/cli.js).
