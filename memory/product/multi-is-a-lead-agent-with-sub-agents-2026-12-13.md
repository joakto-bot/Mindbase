---
id: multi-is-a-lead-agent-with-sub-agents-2026-12-13
title: Multi is a lead agent with sub-agents (2026-12-13)
type: decision
space: product
tags: [model-routing, multi, subagents, orchestrator]
status: active
importance: 4
source: claude
session: 7fe7ed3b-6036-4f8f-bdac-b7a126f45002
created: "2026-12-12T23:25:32.832Z"
updated: "2026-12-12T23:25:32.832Z"
valid_from: 2026-12-12
supersedes: [Auto and Multi model routing implemented (2026-12-11)]
---
Changed 2026-12-13 at the user's request: the old Multi (orchestrator splits the task into a plan card of 2–8 lanes, then summarizes) did not reliably get the task done.

Now (server/sessions.mjs "Multi: a normal lead agent", server/agents-mcp.mjs):
- A Multi message is a normal agent turn. The lead runs on the orchestrator model (`models.orchestrator`, else strongest), falling back to the first project model that runs in Claude Code; Codex/Gemini/Copilot/Qwen cannot lead (no MCP) and get a warn note.
- The lead's Claude process gets the `agents` MCP server (auto-allowed) and an extra system prompt section: agent_models, agent_start (task + provider/model), agent_wait (long-poll, max 240 s, then call again), agent_send, agent_stop. Calls go to POST /api/agents/:action with a per-chat random token (MINDBASE_AGENT_TOKEN) mapped to the session key in memory.
- Each sub-agent is a real chat: parent = lead key, depth = lead depth + 1, group `agents-<root lead key>`, title "Agent N: …", options copied from the lead (permission mode included) with its own model. Any project model works, including non-Claude apps. Without a project model list any connected account's model is accepted.
- `agentPending` on the lead = agents it started or messaged and has not read. When the lead is idle and all pending agents ended, it gets a "[Sub-agents finished]" message with their reports and continues (wakeLead in afterLaneTurn). Stopping the lead clears pending so it is not woken.
- Settings > Models (Orchestrator and Multi lead panel): `multi.depth` 1–3 (1 = only the lead starts sub-agents; default) and `multi.maxAgents` (running at once per chat, default 6).
- Old multi-plan cards still render and runMulti/cancelMulti/summarize still work for old transcripts; planMulti was removed.
- Auto routing is unchanged (see the superseded note for its decisions).

Verified with a fake claude.exe shim: lead gets tools, sub-agents on different models, wait reports, wake of an idle lead, nesting obeys the depth setting. Not checked live with a real AI turn.

Reason for change: The user said Multi did not do the task (it only split it into a plan of lanes) and asked for a normal agent that starts sub-agents, with nested sub-agents as a setting.
