---
name: agents-and-tools
description: Build an AI agent that uses tools: a tool-use loop, tool schemas, an MCP server, guardrails and step limits. Use when an app needs the model to take actions, call APIs or work in several steps.
metadata:
  pack: hackathon
  version: 1
---
# Agents and tools

## Start from the smallest loop
1. Send the conversation + tool definitions (name, description, JSON input schema).
2. If the model returns tool calls, run them, append the results, repeat.
3. Stop when the model answers without tool calls, or after N steps (e.g. 8).

## Tool design
- Few, clear tools (3–7). Each does one thing; descriptions say when to use it and what it returns.
- Inputs are validated; errors are returned as text the model can read and recover from.
- Return compact results (summaries, IDs, top rows), not megabytes.
- Read tools are safe; write tools (send email, pay, delete) need confirmation or a dry-run mode.

## MCP
Expose your tools as an MCP server when they should work in Claude Code/Desktop or other agents too. Use the official SDK; one server per domain (e.g. "inventory"), stdio transport for local use.

## Guardrails
- Step and cost limits per task; log every tool call.
- Allow-list domains/paths for tools that touch the web or files.
- Human approval for irreversible actions.

## Demo
Show the agent's steps live (a timeline of tool calls with short labels). Visible reasoning-in-action is a strong wow moment.
