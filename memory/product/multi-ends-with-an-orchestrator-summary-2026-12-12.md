---
id: multi-ends-with-an-orchestrator-summary-2026-12-12
title: Multi ends with an orchestrator summary (2026-12-12)
type: decision
space: product
tags: [multi, orchestrator]
status: active
source: claude
session: 2bf237c4-d8b6-469c-b2ee-9b4be0c09b17
created: "2026-12-12T14:51:05.574Z"
updated: "2026-12-12T14:51:05.574Z"
valid_from: 2026-12-12
---
Asked by the user 2026-12-12: once every Multi lane is done, the orchestrator reads what the agents did and writes a summary in the Multi chat that started them.

- server/sessions.mjs: afterLaneTurn(s) runs after each lane turn ends: onResult, the process exiting, spawn or engine errors, and failover with waiting turned off. A lane counts as ended when its transcript has a result or an error note and it is not running, waiting for permission or queued. When every lane in the multi-plan item (status 'started') has ended, summarizeMulti calls askOrchestrator with summaryPrompt (server/router.mjs) and adds the summary as an assistant item (multiSummary: itemId) to the parent chat. The plan status then goes started → summarizing → done.
- If the orchestrator fails, the parent chat gets a warning note plus each lane's raw report.
- The summary is a one-shot call with no tools, so it does not verify the work. Rejected option: a full agent turn in the parent chat, because it costs more. Change this if summaries need to check files.
- The summary runs once per plan. Later turns in a lane do not summarize again.

part_of [[Auto and Multi model routing implemented (2026-12-11)]]

## Relations
- part_of [[Auto and Multi model routing implemented (2026-12-11)]]
