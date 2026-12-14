# E. Context, tokens and routing (2026-12-13)

Second half of topic E. The memory half is in `research/E-memory-and-agent-config.md` and is not repeated here. This file covers prompt caching, context trimming, sub-agent isolation, repo maps and model routing, and what they mean for goal 6 "Smart context". Numbers come from the sources listed at the end. Many papers are preprints. Numbers I could not check in the primary source are marked "(unverified)".

## Main conclusions

- **The cache matters more than prompt size.** Cache reads cost 0.1× the input price on Claude (0.05× or less on the newest models) [1], and up to 95% less on OpenAI [4]. In 600 coding-agent runs, 98.6% of input tokens came from the prefix cache, and the number of turns explained 84% of cost differences while observation size explained 4% [9]. So for Claude Code chats, the biggest token lever is "don't break the cache, and use fewer turns", not "make prompts shorter".
- **Mindbase's Auto routing can break the cache.** Each model has its own cache [2]. Auto asks an orchestrator (Opus by default) before every message, and a model change restarts the CLI with `--resume`, so the new model reads the whole history uncached (`server/sessions.mjs` autoRoute, `server/router.mjs` orchestratorEntry). Routing should be sticky and happen at task boundaries.
- **Trimming helps quality more than cost when caching works.** Masking old tool outputs halved cost and matched LLM summaries on SWE-bench Verified [13]. Clearing tool results raised Anthropic's internal agentic-search score by 29% [12]. Long context also hurts accuracy by itself [19][20]. But masking changes earlier messages, so it breaks the cache from that point. Do it rarely and in large steps.
- **Keep tool lists small and loaded on demand.** Five MCP servers with 58 tools cost about 55K tokens before the chat starts. Tool search cut that by 85% and raised MCP accuracy (Opus 4: 49% → 74%) [14]. Claude Code already defers MCP tools and loads skill bodies only when used [3][15]. Mindbase adds to this list with its own MCP servers and Auto-pick.
- **Sub-agents cost more tokens. They pay off only for parallel, loosely coupled work.** Multi-agent research used about 15× the tokens of a chat but scored 90.2% higher on Anthropic's research eval [17]. Claude Code agent teams use about 7× the tokens of a normal session [3]. Delegation raised cost in half of the coding settings measured in [9]. Most coding tasks have few truly parallel parts [17][18].
- **Routers save money in papers, but often do not beat "one good model".** RouteLLM cut costs by over 2× [26], FrugalGPT by up to 98% on one dataset [27]. A 2026 benchmark found several routers, including commercial ones, fail to beat the best single model [28]. Coding-agent cascades (try cheap, escalate) saved 16–33% of GPU-hours on SWE-bench Verified without accuracy loss [30].
- **Repo maps and embeddings help mostly on large repos.** Cursor's semantic search added 12.5% accuracy on codebase questions over grep alone, but only +0.3% code retention overall (+2.6% on repos with 1,000+ files) [23]. Claude Code uses grep and glob on demand, with no index [11]. Most Mindbase projects start small, so a repo map is a later experiment.
- **Measure first.** Mindbase already logs uncached input, cache reads, cache writes and output per turn (`server/usage.mjs`). Add a fixed benchmark with task success, and judge every change by success rate and cost-weighted tokens per solved task.

## Prompt caching

### How it works

- **Anthropic.** The cache is a prefix in the order tools → system → messages [1]. A breakpoint (`cache_control`) marks where the cached prefix ends. Up to 4 breakpoints, each looking back at most 20 blocks [1]. A top-level `cache_control` makes the API place and move the breakpoint itself ("automatic caching") [1].
- **Price (Anthropic) [1].** 5-minute writes cost 1.25× the input price, 1-hour writes 2×, reads 0.1×. Opus 5.5 and Sonnet 5.5 reads are 0.05×, Fable/Mythos 5.1–5.2 reads 0.025×. A write that is never read costs more than no cache.
- **Lifetime (Anthropic).** 5 minutes by default, refreshed free on every hit. 1 hour as an option [1].
- **Minimum size.** 512 tokens on the 5.5 models and Fable 5.x; 1,024–4,096 on older ones. Shorter prompts are silently not cached [1].
- **OpenAI [4].** Automatic, no code changes. From 1,024 tokens on GPT-5.6+. Cached input is "discounted up to 95%"; reads are 0.1× on GPT-5.6+. GPT-5.6+ has a 30-minute (write 1.25×) or 12-hour (write 2.5×) option. Older models keep entries about 5–10 minutes idle, up to an hour, or longer with `24h` retention. `prompt_cache_key` helps route related requests to the same cache on older models; the guide suggests about 15 requests per minute per key. Usage reports `cached_tokens`.
- **Latency.** OpenAI's cookbook measured 7% faster responses at 1,024 tokens and 67% faster time to first token at 150K+ tokens on older models [5] (older data). Across four flagship models, caching cut agent cost by 41–80% and time to first token by 13–31% [7].
- **DeepSeek [6].** Caching on disk, on by default. Usage reports `prompt_cache_hit_tokens` and `prompt_cache_miss_tokens`. Entries live hours to days. It is best effort.

### What breaks the cache

- **Anthropic's table [1].** Changing tool definitions invalidates everything. Toggling web search, citations or speed invalidates system and messages. Changing tool choice, adding or removing images, thinking settings or effort invalidates messages (some are model-specific).
- **Claude Code [2].** Switching models: yes, each model has its own cache. Effort change: yes on most models (kept on Opus 5.5, Sonnet 5.5, Haiku 5.5 and Fable 5.1+). Compaction: yes. Adding an MCP server: no while tool search defers tools, yes when tools load up front. A bare deny rule such as `Bash`: yes when tool search is off. Editing CLAUDE.md: no (it reloads only after `/clear`, `/compact` or a restart). A Claude Code upgrade: yes, on the first turn.
- **Common bugs in real agents [8].** 120 merged fixes in 10 open-source agents (ICSE 2027): provider compatibility 39%, prefix stability 34% (rebuilt prefix 13%, volatile values such as timestamps or UUIDs 11%, unstable JSON key order 8%), usage miscounting 19%. 90% of these failures raised no error.
- **Manus [10].** Keep the prefix stable (no timestamp at the top), make the context append-only, serialize JSON deterministically, and mask tools instead of removing them mid-task.
- **Full-history caching can backfire [7].** Caching dynamic tool results led to cache writes that were rarely reused and could raise latency. Caching only the system prompt gave the most consistent gains in that study.

### What Claude Code does by itself

- Caches automatically. On a Claude subscription the main chat uses a 1-hour TTL and sub-agents 5 minutes; on an API key both use 5 minutes [2].
- Headless `-p` and SDK turns use the main-chat bucket. API-key users can set `CLAUDE_CODE_PROMPT_CACHE_TTL=1h` (or `promptCacheTtl`) [2].
- `/usage` shows the cache hit ratio and the likely cause of the last miss (v2.1.260+). `-p --output-format json` reports cache writes per TTL [2].
- On resume, the conversation keeps its original system prompt; a changed `--append-system-prompt` applies only after compaction or in a new conversation [2] (from a model summary of the page; check before relying on it).

### What Mindbase controls

Read from `server/sessions.mjs`, `server/router.mjs`, `server/autopick.mjs`, `server/openai-bridge.mjs` (not changed).

- **Process restarts.** A chat's CLI process restarts when its signature changes: model, provider, effort, permission mode, Auto-pick result, plugins, skills, MCP, extensions (`signature()`). Each restart uses `--resume`. A model or effort change also means a cache miss on the whole history [2].
- **Auto routing per message.** `autoRoute()` calls the orchestrator before each message. The default orchestrator is the strongest model (Opus on the subscription) unless the user chose one. The routing prompt gets only the task text and the model list. It does not know the context size or that switching costs a full re-read. A switch from Sonnet to Opus on a 100K-token chat means about 100K tokens written to Opus's cache (cost depends on the plan; on a subscription it uses plan limits, not dollars).
- **Auto-pick runs once per chat** (unless the user re-picks), so the tool set stays stable within a chat. Good for caching.
- **The memory brief and USER.md are in `--append-system-prompt`.** They are built at process start. They do not contain timestamps. If [2] is right, a resumed chat keeps its old system prompt, so a newer brief only shows up after compaction or in a new chat.
- **The OpenAI bridge drops cache information.** It maps `prompt_tokens` to `input_tokens` and never fills `cache_read_input_tokens`, so Token Usage shows zero cache and too much input for OpenAI, DeepSeek and similar providers. It reads neither `prompt_tokens_details.cached_tokens` [4] nor DeepSeek's `prompt_cache_hit_tokens` [6]. It sends no `prompt_cache_key`. Its message conversion is a pure function, so the prefix stays stable (good).
- **Helper calls** (Auto-pick, routing, summaries) use `claude -p --safe-mode --tools ''`, which keeps them small. Their exact base size was not measured (unverified).

## Context trimming

### Techniques and evidence

| Technique | Evidence | Source |
| --- | --- | --- |
| Observation masking (replace old tool outputs with a placeholder) | Halved cost compared with the raw agent and matched or slightly beat LLM summarization on SWE-bench Verified (5 model setups). Tool outputs were ~84% of an average SWE-agent turn. A hybrid cut cost another 7% (vs masking) and 11% (vs summary). Whether cache pricing was included: unverified. | [13] preprint |
| Tool-result clearing (context editing) | +29% on an internal agentic-search eval, +39% with the memory tool. A 100-turn web-search eval used 84% fewer tokens (vendor numbers). | [12] |
| Compaction (summarize history) | Claude Code keeps decisions, unresolved bugs and implementation details, drops redundant tool output, and re-reads the 5 most recently used files. Too aggressive compaction loses details needed later. | [11] |
| Cut old tool results first, summarize later | Large gains at a 32K window, small at 128K. | Fan 2026 in `E-memory-and-agent-config.md` |
| Tool search / deferred tools | 77K → 8.7K tokens (85% less). MCP accuracy Opus 4 49% → 74%, Opus 4.5 79.5% → 88.1%. | [14] |
| Programmatic tool calling | 43,588 → 27,297 tokens (37% less) on complex research tasks, with small accuracy gains. | [14] |
| Skills with progressive disclosure | ~100 tokens per skill at startup (name + description). Body under 5K tokens, loaded only when used. | [15] |
| Shell output caps and hooks | Claude Code reads back at most 30,000 characters of Bash output by default (`BASH_MAX_OUTPUT_LENGTH`). The docs show a hook that keeps only the last 100 lines of test output. | [3] |
| Token-level compression (LLMLingua) | Up to 20× compression with small loss on its benchmarks; LongLLMLingua +17.1% with ~4× fewer tokens on NaturalQuestions. Not tested on coding agents in these sources. It changes text each turn, so it fights caching. | [32] |

### Why less context is better even when it is cheap

- All 18 models in Chroma's study got less reliable as input grew, even on trivial tasks. Similar distractors hurt most [19].
- Models use the start and end of the context best and the middle worst [20].
- Anthropic calls context "a finite resource with diminishing marginal returns" [11].

### Trimming vs caching

- Every edit to an earlier message (masking, summary, compression) breaks the cache from that point [4][10]. OpenAI's guide says summarization, compaction or truncation can reset reuse [4].
- With caching, observation size explained only 4% of cost differences [9]. So on the Claude Code engine, trimming is mainly for quality and for staying under the window.
- Where there is no cache, trimming saves real tokens: providers without caching and small-window local models behind the bridge.
- Rule: trim in big, rare steps (for example, when the context passes a threshold), not a little every turn. Then the prefix stays stable between steps.

### What Mindbase can change

- Claude Code engine: compaction, tool search, skill loading and output caps are built in. Mindbase can set environment variables (`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, `BASH_MAX_OUTPUT_LENGTH`) and add hooks that trim noisy output. Its own MCP servers (memory, ui-quality, agents, extensions) should return short results.
- OpenAI bridge: the bridge sees the full request on every turn, so it can mask old tool results before forwarding. This helps small-window and local models most.
- Other CLI engines (Codex, Gemini, Qwen, Copilot): Mindbase has no control beyond the prompt.

## Sub-agent isolation

- **How it works.** Each Claude Code sub-agent has its own context window, system prompt and tools. Only its final message goes back to the parent [16]. Non-fork sub-agents use a separate cache; forks share the parent's cache [2] (from a model summary of the docs).
- **Ideal case.** A sub-agent uses "tens of thousands of tokens or more" and returns a 1,000–2,000-token summary [11]. The parent's window stays clean.
- **Token multipliers.** Agents use about 4× the tokens of chat, multi-agent systems about 15× [17]. Claude Code agent teams use about 7× the tokens of a normal session when teammates work in plan mode [3]. On BrowseComp, token use alone explained 80% of score differences [17].
- **When it costs more.** Each sub-agent starts cold: it reloads the system prompt and tools and re-reads files. Delegation raised cost in half of the coding settings in [9]. If a sub-agent returns a long report, the saving disappears (secondhand example: 10K tokens of work and an 8K report saves only 2K). Sub-agent descriptions also sit in the main context; Claude Code warns above 15,000 tokens of them [16].
- **When it fails.** Cognition: share full context, because "actions carry implicit decisions" and parallel agents make conflicting choices [18]. Anthropic: domains where all agents need the same context or have many dependencies fit badly, and "most coding tasks involve fewer truly parallelizable tasks than research" [17]. Kim 2025 saw every multi-agent setup lose 39–70% on step-by-step planning (in `E-memory-and-agent-config.md`).
- **For Mindbase Multi.** The lead should choose between "do it myself" and "delegate". Delegate search and reading to cheap models, return short reports with file paths, and avoid parallel edits to shared files. Measure tokens per solved task against a single agent.

## Repo maps

- **Aider.** Tree-sitter extracts definitions and references. A graph ranking (personalized PageRank, seeded by files in the chat) picks the most important symbols to fit a token budget [21]. The default budget is about 1K tokens (`--map-tokens`) [21]. One report saw the map use over 16K tokens with a 1,024-token setting [22].
- **Claude Code.** No index. It uses grep, glob, head and tail on demand ("just in time"), plus CLAUDE.md loaded up front [11]. Secondhand reports say the team tried a local vector database early and dropped it (unverified).
- **Semantic search.** Cursor: +12.5% accuracy on codebase questions vs grep alone (6.5–23.5% by model); the best results came from grep plus semantic search. Code retention +0.3% overall, +2.6% on repos with 1,000+ files [23].
- **Code graphs.** RepoGraph (ICLR 2025) improved every SWE-bench system it was plugged into [24]. LocAgent reported 92.7% file-level localization and +12% issue resolution at Pass@10 [25] (venue unverified).
- **For Mindbase.** Most projects are new builds that start small, where grep is enough. A repo map pays off later, on big existing repos. Mindbase already ships local embeddings for memory, which could be reused for code search. Start with an on-demand tool (a short tree-sitter map), not a map injected every turn, because an injected map that changes also breaks the cache.

## Model routing

### Evidence

| Study | Setting | Result | Source |
| --- | --- | --- | --- |
| RouteLLM | Strong/weak router trained on Chatbot Arena preferences | Costs cut by over 2× without much quality loss; over 85% cost cut on MT Bench, 45% MMLU, 35% GSM8K. | [26] ICLR 2025 |
| FrugalGPT | Cascade of LLMs | Up to 98% cost cut while matching GPT-4 (one dataset), or +4% accuracy at equal cost. | [27] |
| LLMRouterBench | 10 routers, 33 models, 21 datasets | Several routers, including commercial ones, fail to beat a simple baseline. Best methods ~+4% accuracy or up to 31.7% cheaper (unverified). OpenRouter auto −24.7% vs best single model (unverified). | [28] preprint |
| Timeout cascades | 36 open-weight models, SWE-bench Verified | Up to 33% fewer GPU-hours on easy tasks, 16.4% on all tasks, no accuracy loss. | [30] preprint |
| SWE-Router | Cheap model runs a few turns, a learned judge decides to escalate | Better routing quality (Route-AUC 0.780, +15.3 pp over baseline). No dollar figure in the abstract. | [29] ICML 2026 workshop |
| Architect/editor (Aider) | Strong model plans, second model writes the edits | 85% on Aider's editing benchmark vs 79.7% for o1-preview alone. | [31] |
| Scout-and-route (secondhand) | SWE-bench Pro | 159 vs 158 solved at ~1/5 the cost per solve (unverified, benchmark-specific). | [34] preprint, secondhand |

### What this means

- Routing works best per role, not per message. Examples: a strong lead with cheap sub-agents [3][17], an architect and an editor [31], a cheap first try with escalation on failure [30].
- Per-message routing in a long chat pays a cache re-read on every switch [2]. With 98.6% of input tokens normally cached [9], a switch can cost more than the cheaper model saves. This was not measured for Mindbase.
- The router itself costs a call. Mindbase uses Opus as the default orchestrator, so every routed message adds one strong-model call. A fast model is enough for picking a tier.
- Routers rarely beat one good model on quality [28]. The safe goal is the same quality for less cost, checked on the benchmark.

## Measuring

### Metrics per run

- **Success.** Tests pass, the task's acceptance checklist, a reviewer grade, and for GUI work a screenshot check (goal 5). Report pass@k (at least one success in k runs) and pass^k (success in all k runs). A tool used by people needs pass^k [33].
- **Tokens.** Uncached input, cache reads, cache writes (5m and 1h), output, per model. Mindbase's `usage.jsonl` already stores `in`, `out`, `cacheRead`, `cacheWrite`, `cost` per turn.
- **Cost-weighted tokens.** Input×1 + cache read×0.1 + cache write×1.25 (or 2 for 1h) + output×(output/input price ratio), per model [1]. Count helper calls (Auto-pick, router, summaries) as well. On a subscription this is a proxy for plan usage (that plan limits weigh tokens this way is unverified).
- **Cache hit ratio.** cache reads ÷ (cache reads + cache writes + uncached input). Also count misses after a model switch or a restart.
- **Other.** Turns, tool calls, peak context, number of compactions, wall time, time to first token.
- **Auto-pick.** Precision and recall of picked skills against a hand-labelled "needed skills" list per benchmark task.
- **Memory recall.** A fixed set of questions with known answer notes: recall@k and MRR for `memory_search`, plus the share of tasks where the needed note was in the brief.

### How to compare

- Use the goal-1 benchmark: about 10 typical tasks, each run with and without one change, 3 runs each (from `E-memory-and-agent-config.md`).
- Change one thing at a time. Use the same tasks, models and Mindbase version for both arms (a Claude Code upgrade itself breaks the cache [2]).
- 10 tasks × 3 runs = 30 runs per arm. One task more or less is about 3.3 points, so small differences are noise. Keep a change only if success does not drop and cost-weighted tokens per solved task fall clearly, or if success rises clearly.
- Read transcripts of failed runs before trusting a grader [33].
- Tag benchmark runs in `usage.jsonl` (for example `source: 'bench'` and a variant name) so Token Usage can compare arms.

## Recommended plan for Mindbase

1. **Benchmark harness first (goal 6 depends on it).** A script runs the fixed task set headless with a variant flag, collects success plus the usage ledger, and writes one comparison table. Without it no later change can be kept or dropped.
2. **Cache hygiene (small and cheap).**
   - Make Auto sticky: route on the first message of a task and when the user starts a clearly new task; otherwise keep the current model. Give the router the context size and tell it that switching costs a full re-read.
   - Default the routing call to a fast model (Haiku or the project's cheapest model); keep the strong orchestrator for Multi planning.
   - Show the cache hit ratio per chat in Token Usage, and mark turns that followed a model switch or restart.
   - Fix the bridge usage mapping: read cached tokens from OpenAI and DeepSeek responses and report them as cache reads; send a stable `prompt_cache_key` per chat for OpenAI.
   - For Anthropic API-key accounts, offer a 1-hour cache option (`CLAUDE_CODE_PROMPT_CACHE_TTL=1h`). It pays off when the user often pauses 5–60 minutes between messages. Check it on the benchmark.
3. **Trim noisy output.** A hook that keeps the head and tail of long test and build output. Try a lower `BASH_MAX_OUTPUT_LENGTH`. Cap the size of answers from Mindbase's own MCP tools.
4. **Tune Auto-pick.** A/B a cap of 3 skills vs 8 (the memory report saw 2–3 skills beat 4+). Measure precision and recall of the picks.
5. **Bridge-side observation masking** for OpenAI-compatible and local models: when the request passes a share of the model's window, replace old tool results with a placeholder in one big step.
6. **Multi gating.** The lead delegates only clearly independent parts, sub-agents use cheaper models, reports stay short. Compare tokens per solved task with a single agent.
7. **Later experiments:** an escalation cascade in Autopilot (cheap model first, strong model when tests fail), an on-demand repo-map tool for big repos, code search with the existing local embeddings.

## Backlog candidates

| Item | Impact (1-5) | Effort (S/M/L) | Goal | Source |
| --- | --- | --- | --- | --- |
| Benchmark harness: run the fixed tasks per variant, success + usage table, `bench` tag in usage.jsonl | 5 | M | 6 Smart context | [33], E-memory report |
| Sticky Auto routing: route at task start and on new tasks only; give the router context size and switching cost | 5 | S | 6 Smart context | [2][9] |
| Fast model as default for the Auto routing call (strong orchestrator only for Multi) | 3 | S | 6 Smart context | [26][28] |
| Cache hit ratio per chat in Token Usage, with misses after model switch or restart marked | 4 | S | 6 Smart context | [2][8][10] |
| OpenAI bridge: map `cached_tokens` and DeepSeek `prompt_cache_hit_tokens` to cache reads; fix input counts | 3 | S | 6 Smart context | [4][6][8] |
| OpenAI bridge: stable `prompt_cache_key` per chat | 2 | S | 6 Smart context | [4] |
| 1-hour cache option for Anthropic API-key accounts | 3 | S | 6 Smart context | [1][2] |
| Hook that trims long test/build output to head + tail; try a lower `BASH_MAX_OUTPUT_LENGTH` | 3 | S | 6 Smart context | [3][13] |
| Short-answer limits for Mindbase's own MCP tools (memory, ui-quality, agents, extensions) | 2 | S | 6 Smart context | [11][14] |
| Auto-pick A/B: cap 3 vs 8 skills, with pick precision/recall on labelled tasks | 4 | S | 6 Smart context | [15], E-memory report |
| Memory recall test set (questions + expected notes; recall@k, MRR) | 4 | M | 6 Smart context | E-memory report |
| Bridge-side observation masking in big steps for small-window and local models | 3 | M | 6 Smart context | [12][13] |
| Autocompact threshold experiment (`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`) on long Autopilot runs | 2 | S | 3 Autonomy levels | [3][11] |
| Multi gating: lead decides single vs delegate; cheap sub-agents; reports under ~2K tokens | 4 | M | 3 Autonomy levels | [3][9][17][18] |
| Escalation cascade in Autopilot: cheap model first, strong model when tests fail | 3 | L | 4 Code quality | [29][30][31] |
| Architect/editor pairing option (strong plans, cheaper model edits) | 2 | M | 4 Code quality | [31] |
| On-demand repo-map tool (tree-sitter, ~1K-token budget) for big repos, A/B on the benchmark | 2 | L | 6 Smart context | [21][23][24] |
| Code search with the existing local embeddings, combined with grep, for repos over ~1,000 files | 2 | L | 6 Smart context | [23] |
| Route log: store each Auto/Multi pick with task outcome, as data for later tuning | 3 | S | 6 Smart context | [28][29] |
| Docs page "How Mindbase saves tokens" for the public release | 2 | S | 7 Public release | [1][2][3] |

## Sources

1. Anthropic. "Prompt caching" (Claude API docs). https://platform.claude.com/docs/en/build-with-claude/prompt-caching (read 2026-12-13)
2. Anthropic. "Prompt caching" (Claude Code docs). https://code.claude.com/docs/en/prompt-caching (read 2026-12-13)
3. Anthropic. "Manage costs effectively" (Claude Code docs). https://code.claude.com/docs/en/costs (read 2026-12-13)
4. OpenAI. "Prompt caching" (API guide). https://developers.openai.com/api/docs/guides/prompt-caching (read 2026-12-13)
5. OpenAI. "Prompt Caching 101" (cookbook, older models). https://developers.openai.com/cookbook/examples/prompt_caching101 (date not checked)
6. DeepSeek. "Context Caching" (API guide). https://api-docs.deepseek.com/guides/kv_cache (read 2026-12-13)
7. Lumer, E. et al. "Don't Break the Cache: An Evaluation of Prompt Caching for Long-Horizon Agentic Tasks." arXiv 2601.06007, 2026-01-09 (v2 2026-01-31). Preprint. https://arxiv.org/abs/2601.06007
8. Zhang, Y. et al. "Silent and Costly: Characterizing and Detecting Prompt-Caching Mis-Integration in LLM Agents." arXiv 2610.34817, 2026-10-26. Accepted at ICSE 2027. https://arxiv.org/abs/2610.34817
9. Kumar, P., Pandey, R. K. "TurnCost: Turns, Not Observations: Cache-Aware Loop Engineering for Coding Agents." arXiv 2610.15093, 2026-10-10. Preprint. https://arxiv.org/abs/2610.15093
10. Ji, Y. (Manus). "Context Engineering for AI Agents: Lessons from Building Manus." 2025-07-18. https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus
11. Anthropic Applied AI team. "Effective context engineering for AI agents." 2025-09-29. https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
12. Anthropic. "Managing context on the Claude Developer Platform" (context editing and memory tool). 2025 (exact date not checked). https://www.anthropic.com/news/context-management
13. JetBrains Research and TU Munich. "The Complexity Trap: Simple Observation Masking Is as Efficient as LLM Summarization for Agent Context Management." arXiv 2508.21433, 2025-08 (v1–v3 differ). Preprint. https://arxiv.org/abs/2508.21433
14. Anthropic. "Introducing advanced tool use on the Claude Developer Platform." 2025-11-24. https://www.anthropic.com/engineering/advanced-tool-use
15. Anthropic. "Agent Skills overview" (docs). https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview (read 2026-12-13)
16. Anthropic. "Subagents" (Claude Code docs). https://code.claude.com/docs/en/sub-agents (read 2026-12-13)
17. Anthropic. "How we built our multi-agent research system." 2025-06-13. https://www.anthropic.com/engineering/multi-agent-research-system
18. Yan, W. (Cognition). "Don't Build Multi-Agents." 2025-06-12. https://cognition.com/blog/dont-build-multi-agents
19. Hong, K., Troynikov, A., Huber, J. (Chroma). "Context Rot: How Increasing Input Tokens Impacts LLM Performance." 2025-07-14. Technical report. https://research.trychroma.com/context-rot
20. Liu, N. F. et al. "Lost in the Middle: How Language Models Use Long Contexts." TACL 12 (2024), 157–173. https://aclanthology.org/2024.tacl-1.9/
21. Aider. "Repository map" (docs) and "Building a better repository map with tree sitter" (2023-10-22). https://aider.chat/docs/repomap.html , https://aider.chat/2023/10/22/repomap.html
22. Aider GitHub issue #752 (repo map larger than `--map-tokens`). https://github.com/Aider-AI/aider/issues/752
23. Cursor. "Improving agent with semantic search." 2025-11-06. https://cursor.com/blog/semsearch
24. Ouyang, S. et al. "RepoGraph: Enhancing AI Software Engineering with Repository-level Code Graph." ICLR 2025. arXiv 2410.14684. https://arxiv.org/abs/2410.14684
25. "LocAgent: Graph-Guided LLM Agents for Code Localization." arXiv 2503.09089, 2025. Preprint (venue not checked). https://arxiv.org/abs/2503.09089
26. Ong, I. et al. "RouteLLM: Learning to Route LLMs with Preference Data." ICLR 2025. arXiv 2406.18665. https://arxiv.org/abs/2406.18665 ; project page https://sky.cs.berkeley.edu/project/routellm/
27. Chen, L., Zaharia, M., Zou, J. "FrugalGPT: How to Use Large Language Models While Reducing Cost and Improving Performance." arXiv 2305.05176, 2023 (TMLR 2024). https://arxiv.org/abs/2305.05176
28. Li, H. et al. "LLMRouterBench: A Massive Benchmark and Unified Framework for LLM Routing." arXiv 2601.07206, 2026-01-12. Preprint. https://arxiv.org/abs/2601.07206
29. Son, S. et al. "SWE-Router: Routing in Multi-turn Agentic Software Engineering Tasks." arXiv 2607.00053, 2026-06-30. ICML 2026 Deep Learning for Code workshop. https://arxiv.org/abs/2607.00053
30. Zhou, B. et al. "Reducing Inference Cost of Coding Agents with Timeout Cascades." arXiv 2611.24324, 2026-11-18. Preprint. https://arxiv.org/abs/2611.24324
31. Aider. "Separating code reasoning and editing" (architect/editor). 2024-09-26. https://aider.chat/2024/09/26/architect.html
32. Jiang, H. et al. "LLMLingua: Compressing Prompts for Accelerated Inference of Large Language Models." EMNLP 2023. arXiv 2310.05736; Microsoft project page with LongLLMLingua results. https://arxiv.org/abs/2310.05736 , https://www.microsoft.com/en-us/research/project/llmlingua/
33. Anthropic. "Demystifying evals for AI agents." 2026-01 (date from a secondary source). https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents
34. "Engineering Reliable Coding Agents: Evaluating and Operating the System Around the Model." arXiv 2608.13867, 2026. Preprint; the scout-and-route figure was seen only in a search summary. https://arxiv.org/abs/2608.13867
