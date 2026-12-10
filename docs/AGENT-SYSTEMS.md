# What Mindbase took from other agent systems

Mindbase is a desktop workbench on top of Claude Code. This note compares it with two popular open-source
"personal agent" systems, lists what they do that pays off most, and records what Mindbase adopted and how.

Systems reviewed (December 2026):

- **Hermes Agent** (Nous Research): a self-improving terminal and messaging agent.
  Source: <https://github.com/NousResearch/hermes-agent>
- **OpenClaw** (formerly Clawdbot, then Moltbot): a self-hosted personal assistant that lives in your chat apps.
  Source: <https://github.com/openclaw/openclaw>
- Memory research used for the memory design: Mem0 (arXiv 2504.19413), Zep/Graphiti (arXiv 2501.13956),
  LongMemEval (arXiv 2410.10813). Benchmark numbers in these projects are self-reported; we used the ideas,
  not the claims.

## Summary

| Capability | Hermes | OpenClaw | Mindbase |
| --- | --- | --- | --- |
| Long-term memory in Markdown | MEMORY.md + USER.md | MEMORY.md + daily logs | Notes per project (typed, linked, versioned) + USER.md |
| Search over memory | FTS5 | keyword + vector | FTS5 (BM25) + local embeddings, fused (RRF) |
| Search over past chats | FTS5 session search | daily logs | `session_search` (FTS5 over every transcript) |
| User model across projects | USER.md | profile in memory | USER.md, injected into every chat, editable in Settings |
| Automatic memory capture | agent decides | end-of-day summaries | After each turn a fast model extracts facts and supersedes stale notes |
| Self-written skills | yes, refined on reuse | via ClawHub | `learned-*` skills, refined on reuse, security-scanned |
| Skill curator | stale 30 d, archive 90 d | no | stale 30 d, archive 90 d, restorable |
| Skill registry | agentskills.io | ClawHub | Built-in pack + import from Git repos with a security scanner |
| Checkpoints / rollback | `/rollback` | no | Shadow Git per project, "Restore files to here" in the chat, undoable |
| Scheduled tasks | cron | cron | Interval, daily (with weekdays) or cron, per project |
| Heartbeat | no | HEARTBEAT.md every ~30 min | HEARTBEAT.md, active hours, HEARTBEAT_OK = silent |
| Messaging gateway | Telegram, Discord, Slack… | WhatsApp, Telegram, Discord, Slack… | Telegram and Discord, allowlist + pairing, /allow /deny |
| Background daemon | gateway process | gateway daemon | Tray icon, start with Windows |
| Tool/skill selection per task | toolsets | per-agent config | Auto-pick: a fast model picks skills and plugins per task |
| Editor | no (terminal) | no | Monaco editor + embedded VSCodium with Open VSX extensions |

## What pays off most, and what we did

### 1. Memory that survives sessions without manual work

Both systems treat memory as plain Markdown the user can read and edit. That is the right base: Mindbase already
had typed notes in `memory/` with an SQLite index. What was missing, compared with Hermes and the research:

- **Search by meaning.** Keyword search misses "how does login work" vs. a note titled "Supabase magic links".
  Mindbase now embeds every note with a small multilingual model (`multilingual-e5-small`, 384 dimensions, about
  130 MB) that runs locally through ONNX: free, offline, nothing leaves the computer. Search fuses the keyword
  ranking and the vector ranking with reciprocal rank fusion; vector-only hits must pass a similarity floor, so
  unrelated notes do not leak in.
- **Search over past conversations** (Hermes' session search). Every chat transcript is indexed incrementally in
  FTS5; Claude calls `session_search` when you refer to an earlier conversation.
- **A user model** (Hermes' USER.md). Facts about you (preferences, role, tools, goals) live in
  `~/.mindbase/USER.md`, are injected into every chat and Quick Chat, and Claude adds to them with
  `user_profile_update`. You can edit the file in Settings → AI.
- **Automatic capture** (Mem0's extraction step). When a turn ends and Claude saved nothing itself, Haiku reads
  the exchange, sees the most related existing notes, and returns at most three notes and three user facts. It
  supersedes outdated notes instead of duplicating them. Notes are marked `source: auto`.

### 2. Skills that improve with use

Hermes' strongest idea is the learning loop: after a hard task the agent writes the procedure down as a skill and
refines it the next time. Mindbase does the same after any turn with 10+ tool steps: a model decides whether a
reusable, non-obvious procedure emerged and writes `learned-<name>/SKILL.md` into the library. If a learned skill
was used and the task still took many steps, it is refined (the old version is kept as a `.bak.md`). The curator
marks learned skills stale after 30 days without use and archives them after 90.

Security: OpenClaw's ClawHub had reports of malicious skills (credential theft, remote shell scripts). So every
imported or learned skill goes through a scanner (pipe-to-shell, encoded execution, credential files, environment
exfiltration, webhooks, raw-IP URLs, destructive commands, persistence, prompt injection, hidden Unicode, binaries).
High-risk skills are blocked unless you read the findings and accept the risk.

### 3. Picking the right tools per task

Hermes groups tools into toolsets; loading everything wastes context and confuses the model. Mindbase's
**Auto-pick** toggle (chat toolbar) asks a fast model to choose up to 8 library skills and 4 installed plugins for
the task before the turn starts, shows the choice and the reason in the chat, and lets you pick again.

### 4. Undo for the agent's changes

Hermes' `/rollback` is the feature people miss most once they have it. Mindbase snapshots the project files into
a shadow Git repository (`.mindbase/checkpoints.git`, separate from your own Git) before every turn that can edit
files. "Restore files to here" in the chat shows exactly which files change, saves the current state first, and
can be undone from the notification.

### 5. Working while you are away

OpenClaw's heartbeat and both systems' cron are what turn a chat tool into an assistant. Mindbase has:

- **Schedules**: a prompt that runs every N minutes, daily at a time on chosen weekdays, or on a cron expression,
  in a project or Quick Chat, with a permission level for unattended runs.
- **Heartbeat**: every N minutes inside active hours Claude reads `HEARTBEAT.md` and acts only on what is due;
  `HEARTBEAT_OK` means nothing to report, so you are not disturbed.
- **Background mode**: closing the window keeps Mindbase in the tray; it can start hidden with Windows.
  Notifications open the chat the run happened in. An unattended run that stops for a permission notifies you.

### 6. Talking to it from the phone

Both systems' gateways are their most-used feature. Mindbase's gateway uses your own Telegram or Discord bot
(tokens stay in `~/.mindbase/gateway.json`). Only allowlisted user IDs are served; strangers get their ID and the
attempt appears in Automations with an Allow button (OpenClaw's pairing). Commands: `/projects`, `/use`, `/new`,
`/status`, `/stop`, and `/allow` / `/deny` to answer Claude's permission questions.

## What we did not adopt, and why

- **Many chat platforms** (WhatsApp, Signal, iMessage, Slack): each needs a bridge or business account. Telegram
  and Discord cover most users with an official free bot API.
- **Running other models as the agent**: Mindbase stays on Claude Code; other models are available as providers.
- **A public skill registry**: the scanner plus Git import gives the benefit without the supply-chain risk of an
  open upload registry.
- **Profiles (several agent personas)**: Mindbase's projects already separate memory, skills and plugins.
