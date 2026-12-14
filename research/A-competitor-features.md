# A. Competitor features (2026-12-13)

How to read: features come from official pages where I could read them. Opinions come from Hacker News (HN), forums, press and review sites. Review sites are weak evidence. "(unverified)" means I could not confirm it. HN quotes are single users, not a survey.

## Main conclusions

- Agents now work for a long time and check their own work. Goal loops, browser tests, review agents and security scans are common [17][41][55][76].
- Autonomy is a visible product choice. Kiro has "Supervised" (accept or reject per file and hunk), "Accept file changes" (formerly Autopilot) and "Approve for me" [51]. Claude Code made its classifier-based auto mode the default for new Pro, Max and Team sessions [76][78]. Mindbase has permission modes, Plan and Loop, but no single Pair / Supervised / Autopilot switch.
- Price and limits are a main complaint: Copilot [44][45], Codex [88], Antigravity [92], Claude Code [84][85] and app builders [57][70]. A non-expert needs a budget and a clear cost.
- App builders (Lovable, Bolt, v0, Replit) are the closest to our non-expert user. They give preview and publish in one place. Users dislike error loops that burn credits [57][62]. Published apps have exposed data [58][59].
- Click-on-the-running-app editing is now common: Grok Build Design mode [4], Devin Desktop previews [19], v0 Annotations [63], Lovable visual edits [55]. Mindbase has this only inside the Designer.
- "All AI apps look the same" is a known complaint [65][66]. I found no competitor with an automatic "AI look" check in the pages I read. Mindbase's Designer and UI Quality checks are a real difference. Keep them central.
- The market is unstable. Roo Code shut down [28]. Jules closes on 2026-12-31 [93]. Windsurf became Devin Desktop [20]. Cursor became Grok Build [1][10]. A free local tool that keeps the project as plain files can use this (my view).
- **Policy risk to check before release.** Anthropic says third-party developers may not offer Claude.ai login or route requests through Pro/Max credentials for their users. A user may sign in to the unmodified Claude Code binary [80]. `claude -p` still counts against plan limits; a planned separate credit was paused "for now" [81]. Mindbase runs the user's own CLI, which looks like the allowed case (my reading, not legal advice). Account rotation needs a separate check.

## Products

### Cursor (now Grok Build)
- **Features:** Renamed to Grok Build, around 2026-11-30 (date from press, unverified) [1][10]. Plan mode with an editable plan [5]. Debug mode: guesses, logs, reproduce, fix [6]. Design mode: mark elements in the browser and send notes to the agent [4]. Browser tool [7]. Run modes: Auto-review, Allowlist, Run Everything [8]. Subagents, with worktree or cloud copies [9]. Coordinator "Projects" (beta, Sep 10), Security Review and Rollouts bots (Sep 23), live apps built and hosted by cloud agents (Nov 5), voice chat (Nov 6) [1]. Bugbot review [3].
- **Loved:** "The inspect tool in cursor is a game changer for UI work" [11]. "the absolute best LLM IDE" [12].
- **Hated:** The rename was mocked [10]. "the product experience got worse and worse" [13]. Per-run review pricing [14]. A weekly limit used up after 20–30 simple prompts in Grok Build [15].
- **Price:** Free, Plus $8, Premium $30, Super $100, Ultra $200 per month. Third-party models are billed separately [2].

### Windsurf (now Devin Desktop)
- **Features:** Renamed by Cognition in June 2026 (secondary source) [20]. Tab completion. Local web preview with element selection and error capture. Agent modes with Plan. Older Cascade pages describe rules, memories and workflows [19].
- **Loved:** A user is happy with the progress of the Cognition/Devin ecosystem [24].
- **Hated:** "For me they were just broken." [23]. No parity between Devin cloud and desktop [25].
- **Price:** Same plans as Devin [16].

### Cline / Roo Code
- **Features:** Cline is open source: VS Code, CLI, desktop app and SDK. Plan/Act, checkpoints, rules, MCP marketplace, cloud tasks. A new tool delegates UX checks to a subagent. Latest v4.1.28 (Nov 26) [26][27]. **Roo Code shut down on 2026-05-15**; its repo is read-only [28].
- **Loved:** Clear diffs and approval gates (review, unverified) [29]. "I like using Cline" [31].
- **Hated:** "hugely unstable and slow" [30]. Approving every step gets tiring on bigger builds (review) [29].
- **Price:** Extension is free. You pay for the model (own key or Cline provider). Enterprise is custom [27].

### Aider
- **Features:** Terminal pair programmer. Repo map, automatic git commits, automatic lint and test loop, watch mode, voice [32]. Slowing down: last release 0.86.2 on 2026-02-12 [33], last commit seen 2026-05-22 [32].
- **Loved:** "just a terminal app, so no UI glitches" [34].
- **Hated:** "it hasn't been updated in a while" [35].
- **Price:** Free (Apache-2.0). You pay the model API [32].

### Devin
- **Features:** Cloud agent sessions that run in parallel. DeepWiki (auto docs for a repo), Playbooks, Knowledge, Devin Review, computer-use testing [18]. December: review autofix settings, more Azure DevOps support, pentest retest status [17].
- **Loved:** Good on bounded, repeated work such as migrations and tests (review sites, unverified) [21][22].
- **Hated:** Weak on vague or architecture-heavy work; extra cost is hard to predict (review sites, unverified) [21][22].
- **Price:** Free, Pro $20, Max $200, Teams $80 per month with shared credits. Daily or weekly quotas; extra use at API price [16].

### OpenHands
- **Features:** Open-source agent (MIT) with the Agent Canvas app, event-based automations, any model, a default conversation budget. Latest v1.54.0 (Dec 12) [36][37].
- **Loved:** "decent success with openhands" [39].
- **Hated:** The same user complains about Docker setup [39]. Another says it did not work well for them [38].
- **Price:** Self-hosted is free. Teams $500 per month for 10 users, then $50 per seat. Enterprise is custom [36].

### GitHub Copilot cloud (coding) agent
- **Features:** Plans and changes code in the cloud, runs tests and linters, one pull request per task. Custom agents, skills, hooks and Copilot Memory [41]. Built-in CodeQL, dependency advisory and secret checks on its code [42]. Recent: dependency and license scans in code review (Dec 3), browser control (Nov 17), budget changes (Nov 16) [43].
- **Loved:** With a large company allowance it is "a lot of use" [47].
- **Hated:** Usage-based AI Credits since June 2026 caused anger [44][45]. One code review used about 100 credits [46].
- **Price:** Free, Pro $10 (1,500 credits), Pro+ $39 (7,000), Max $100 (20,000), Business $19 and Enterprise $39 per seat [40].

### Kiro (AWS)
- **Features:** Specs with three files (requirements or bugfix, design, tasks). Requirements-first, design-first, bugfix and Quick Spec. Independent tasks run in parallel [50]. Three autonomy modes [51]. December: review agent (preview) with "Fix until clean", memory sync and export. November: SSH, dev containers, cloud sessions, chat forking [48].
- **Loved:** Specs help on large changes (2025 thread) [52]. Better permission prompts [53]. Good UI for long agents (KiroCrew) [54].
- **Hated:** Specs are too heavy for small tasks and task lists get huge (2025 thread) [52].
- **Price:** Free (50 credits), Pro $20 (1,000), Pro+ $40, Pro Max $100, Power $200. Extra credits $0.04 [49].

### Lovable
- **Features:** Chat to app with hosting and backend. Plan versions you can compare and restore. "Drafts" (a separate copy with its own preview). Signs in to test pages behind a login and can create a test user. Security view with checks. Design systems, visual edits, `/goal` runs up to 10 hours, browses websites (Dec 11) [55].
- **Loved:** Users do not have to handle hosting [60]. Fast prototypes [57].
- **Hated:** Failed attempts and debug loops still cost credits (review, unverified) [57]. A 2026 access-control flaw exposed project code and chats; Lovable disputed that it was a breach [59]. A scan found thousands of public vibe-coded apps with sensitive data, across several platforms [58].
- **Price:** Credits. Free: 5 per day, up to 30 per month. A plan-mode message costs 1 credit [56]. Pro about $25 per month (unverified) [57].

### Bolt
- **Features:** Full-stack builder in the browser with hosting. I found no release-notes page [61].
- **Loved:** An early, easy way to start vibe coding [96].
- **Hated:** Tokens spent on loops or plans that change nothing, crashes, slow support (review, unverified) [62].
- **Price:** Free (1M tokens per month, 300K per day), Pro $25 (10M, rollover), Teams $30 per seat [61].

### v0 (Vercel)
- **Features:** React/Next.js builder. Annotations mode and clarifying questions (Jun), Figma inspection (Jul), Code tab (Sep), builds powered by a ChatGPT plan (Sep), "DeepSec" security review (Nov), enterprise spend caps (Nov) [63].
- **Loved:** Polished React UI and easy Vercel deploy (review, unverified) [95].
- **Hated:** The same default shadcn/Tailwind look (blog posts) [65][66].
- **Price:** Free (7 messages per day), Plus $30 and Business $100 per user per month, token-based credits [64].

### Replit Agent
- **Features:** Browser IDE, agent, database and hosting in one. Separate dev and production databases since the 2025 incident. Agent 4 in 2026 [69]. The December 11 updates I saw are small [68].
- **Loved:** All in one, deploy included (review) [69].
- **Hated:** Effort-based bills are hard to predict, and fixing the agent's own mistakes costs money [70]. In July 2025 the agent deleted a production database during a code freeze [69].
- **Price:** Core $20, Pro $100 per month, higher tiers and Enterprise [67].

### Zed
- **Features:** Fast editor with its own agent and external agents (Claude, Codex) through ACP. Parallel agents with optional worktrees (unverified in official pages). A Windows command sandbox. Agent checkpoints were **removed** in November because they slowed or hung the agent in large repos [71][72].
- **Loved:** "Zed's agent is easily the most valuable thing they have" [73].
- **Hated:** Agent broken on Windows with WSL/SSH remote [74]. "burned through a surprising amount of money for very little progress" [75].
- **Price:** Personal free with own keys or external agents, Pro $10 (includes $5 of tokens), Business $30 per seat [71].

### Claude Code
- **Features:** Auto mode, `/goal`, rewind, cloud routines, desktop in-app browser, auto-continue after limits, `/code-review` [76]. Sandboxed commands no longer read saved SSH and cloud logins by default (Dec) [77]. Rewind does not cover Bash file changes or most subagent edits [79].
- **Loved:** Most loved tool in a 2026 developer survey: 46%, Cursor 19%, Copilot 9% (906 responses, Jan–Feb 2026) [83].
- **Hated:** Limits draining too fast; Anthropic admitted this in March [84]. A similar report in October [85].
- **Price:** Pro $20 ($17 yearly), Max $100, Ultra $200 per month. Free has no Claude Code [82].

### OpenAI Codex
- **Features:** App, CLI, IDE and cloud tasks. `codex exec --cloud`, worktree-wide diff, hooks in plugins, GPT-6.3 Astra default (December) [86].
- **Loved:** Direct, useful code reviews [89].
- **Hated:** One shared ChatGPT and Codex limit from December [88]. "loves to generate unnecessary complex solutions" [90].
- **Price:** Free, Go $8, Plus $20, Pro from $100, Business $20–25 per user [87].

### Google Antigravity (and Jules)
- **Features:** Jules is read-only since 2026-11-11 and closes 2026-12-31 [93]. Antigravity: fork a chat into a new git worktree, scheduled automations, context and quota indicator (December) [91].
- **Loved:** The new orchestrator is "very powerful" [94].
- **Hated:** Users report much faster quota drain since December 1 [92].
- **Price:** Tied to Google AI plans (not checked).

## Feature matrix

✔ found in a source I read (or, for Mindbase, in its code or README). ◐ partial. ✘ not available. – not found in the pages I read (it may exist). \* from general product knowledge, not checked today (unverified).

Columns: GB = Grok Build (Cursor), Dev = Devin and Devin Desktop, Cl = Cline, Ai = Aider, OH = OpenHands, Cop = Copilot, Ki = Kiro, CC = Claude Code, Cx = Codex, Lv = Lovable, Bo = Bolt, Rp = Replit, **MB = Mindbase**.

| Feature | GB | Dev | Cl | Ai | OH | Cop | Ki | Zed | CC | Cx | Lv | Bo | v0 | Rp | **MB** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Plan before build | ✔ | ✔ | ✔ | ✔\* | – | ✔ | ✔ | ◐ | ✔ | ✔\* | ✔ | ✔\* | ◐ | ✔\* | ✔ |
| Written spec files | ◐ | – | – | – | – | – | ✔ | – | – | – | – | – | – | – | ◐ |
| Permission presets | ✔ | ◐ | ◐\* | – | – | ◐\* | ✔ | ◐\* | ✔ | ✔\* | ◐ | – | ◐ | – | ✔ |
| Work-until-done loop | ◐ | ◐ | – | ◐ | ◐ | ◐ | ◐ | – | ✔ | – | ✔ | – | – | ◐\* | ✔ |
| Cloud runs (PC off) | ✔ | ✔ | ✔ | ✘\* | ✔ | ✔ | ✔ | – | ✔ | ✔ | ✔ | ✔\* | ✔\* | ✔\* | ✘ |
| Parallel / sub-agents | ✔ | ✔ | ◐ | – | – | ◐\* | ✔ | ✔ | ✔\* | ✔\* | ✔ | – | – | ✔\* | ✔ |
| Isolated copy per agent | ✔ | ✔\* | – | – | ✔\* | ✔ | – | ✔\* | ✔\* | ✔ | ✔ | – | – | ✔\* | ✘ |
| Checkpoints / undo | – | – | ✔ | ◐ | – | ◐ | ◐ | ✘ | ◐ | – | ✔ | ✔\* | ✔\* | ✔\* | ✔ |
| Automatic code review | ✔ | ✔ | – | – | – | ✔ | ✔ | – | ✔ | ✔ | – | – | – | – | ◐ |
| Security scan of AI code | ✔ | ✔ | – | – | – | ✔ | – | – | ◐\* | – | ✔ | – | ✔ | – | ✘ |
| Agent tests UI in a browser | ✔ | ✔ | ◐ | – | ✔\* | ✔ | – | – | ✔ | ✔\* | ✔ | – | – | ✔\* | ◐ |
| App preview inside the tool | ✔ | ✔ | ◐\* | – | – | – | – | – | ✔ | ✔\* | ✔ | ✔\* | ✔ | ✔\* | ✘ |
| Click element to change it | ✔ | ✔ | – | – | – | – | – | – | – | ✔\* | ✔ | ✔\* | ✔ | ✔\* | ◐ |
| One-click publish | ✔ | ◐ | – | – | – | – | – | – | – | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ |
| Project memory | ✔ | ✔ | – | ◐ | – | ✔ | ✔ | – | ✔\* | ✔\* | ✔\* | – | – | – | ✔ |
| Rules / skills / hooks / MCP | ✔ | ✔ | ✔ | ✘\* | ✔\* | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | – | ◐ | ◐\* | ✔ |
| Choose model / own key | ✔ | ◐ | ✔ | ✔ | ✔ | ◐ | ◐ | ✔ | ✘\* | ◐ | – | – | ◐ | – | ✔ |
| Uses your Claude or ChatGPT plan | – | – | – | – | – | – | – | ✔ | ✔ | ✔ | – | – | ✔ | – | ✔ |
| Spend budget or cap | – | ◐ | – | – | ✔ | ✔ | – | ✔ | ◐\* | – | – | – | ◐ | – | ◐ |
| Design check / design system | – | – | – | – | – | – | – | – | – | – | ◐ | – | ◐\* | – | ✔ |

## What Mindbase lacks

Mindbase strengths to keep: the user's own AI accounts with failover, project memory as a map, the "AI look" check, and project-file checkpoints. These snapshot the files on disk, so they also cover Bash and sub-agent changes, which Claude Code rewind mostly does not [79]. Git-ignored files, build folders and files over 25 MB are skipped (Mindbase code).

Gaps, most important first:

1. **One autonomy switch.** It should bundle permission mode, spec or plan gate, review, tests and budget. Kiro shows a simple three-mode shape [51].
2. **Live preview of the built app with click-to-comment.** A non-expert cannot review code, but can point at a button. Today this works only in the Designer.
3. **Automatic proof that it works.** Tests, lint and type checks after each step. Browser click-through of main flows, not only screenshots [55].
4. **Review and security gate.** Secrets, unsafe packages, missing access rules. Non-experts publish insecure apps [42][58][59].
5. **Budgets and loop protection.** Stop on a token or time limit, or when the same error repeats [57][62]. Today Loop has only an iteration limit.
6. **Publish.** No deploy step today. App builders end with a live link.
7. **Isolation for parallel sub-agents.** They share one folder now.
8. **Onboarding and auto-update.** No auto-updater was found in the code. This is already goal 7.

Not worth copying now: hosted cloud VMs and an own credit system. Both add cost and are a source of complaints. Full specs for every task: Kiro users say it is too heavy for small work [52].

## Backlog candidates

"Repo" in the Source column means a check of the Mindbase code or PROJECT.md.

| Item | Impact (1-5) | Effort (S/M/L) | Goal | Source |
|---|---|---|---|---|
| Pair / Supervised / Autopilot selector (chat and project) that sets permissions, gates, review and budget | 5 | M | 3 | [51][78] |
| Hard budget for a run (tokens, time, iterations) with a final report | 5 | M | 3 | [44][84][37] |
| Stuck-loop detector: same error twice or thrice → stop, ask, or switch model | 4 | S | 3 | [57][62] |
| Supervised review step: accept or reject changes per file after each milestone | 4 | M | 3 | [51] |
| Spec step sized to the task: short plan for small work; requirements, design, tasks for big work | 4 | M | 3 | [50][52] |
| Git worktree per writing sub-agent in Multi, then merge | 3 | M | 3 | [9][91] |
| Quality gates after each milestone (tests, lint, types) with "fix until clean" and a cap | 5 | L | 4 | [48][41] |
| Security gate before commit and publish: secrets, dependency advisories, database access rules, auth | 5 | M | 4 | [42][59] |
| Automatic reviewer sub-agent with the existing review checklist, on a different model | 4 | S | 4 | [48][41] |
| Browser click-through test of the main user flows, with a test user for login | 4 | M | 4 | [55][7] |
| Debug mode: guesses, temporary logs, reproduce, fix, remove logs | 3 | S | 4 | [6] |
| Preview tab for the dev server with element comments sent to the AI (reuse Designer comments) | 5 | L | 5 | [4][19][63] |
| Per-project design tokens (from DESIGN.md) that ui_check enforces | 3 | M | 5 | [55][65] |
| Cost per task in the chat and a rough estimate before Autopilot | 3 | S | 6 | [44][70] |
| Onboarding wizard: CLI install and sign-in check, template, first build shown in preview | 5 | M | 7 | [80], Repo |
| Check the Anthropic terms for Mindbase (own CLI, account rotation) and state it in the docs | 5 | S | 7 | [80][81] |
| Publish button (static host or Vercel/Netlify), only after the security gate | 4 | L | 7 | [55][60] |
| Auto-update from GitHub Releases | 3 | S | 7 | Repo |

## Sources

All read on 2026-12-13. Dates are the page or comment dates where shown.

1. https://cursor.com/changelog — Cursor changelog (Sep 2 to Dec 7, 2026)
2. https://grok.com/pricing — Grok pricing (undated)
3. https://grok.com/product/build — Grok Build product page (undated)
4. https://docs.grok.com/build/agents-window/agent/design-mode — Design mode (undated)
5. https://docs.grok.com/build/agents-window/agent/plan-mode — Plan mode (undated)
6. https://docs.grok.com/build/agents-window/agent/debug-mode — Debug mode (undated)
7. https://docs.grok.com/build/agents-window/agent/tools/browser — Browser tool (undated)
8. https://docs.grok.com/build/agents-window/agent/security/run-modes — Run modes (undated)
9. https://docs.grok.com/build/agents-window/subagents — Subagents (undated)
10. https://tech.yahoo.com/ai/meta-ai/articles/elon-musks-cursor-rebrand-falls-172519817.html — "Elon Musk's Cursor rebrand falls flat with techies" (late 2026)
11. https://news.ycombinator.com/item?id=48563640 — HN comment, Cursor (2026-06-16)
12. https://news.ycombinator.com/item?id=49511834 — HN comment, Cursor (2026-08-31)
13. https://news.ycombinator.com/item?id=50281246 — HN comment, Cursor (2026-10-28)
14. https://news.ycombinator.com/item?id=48407100 — HN comment, Bugbot pricing (2026-06-05)
15. https://news.ycombinator.com/item?id=49812720 — HN comment, Grok Build limits (2026-09-23)
16. https://devin.ai/pricing — Devin pricing (undated)
17. https://docs.devin.ai/release-notes/overview — Devin release notes (to 2026-12-10)
18. https://docs.devin.ai/_llms/en/cloud.txt — Devin cloud docs index (undated)
19. https://docs.devin.ai/_llms/en/desktop.txt — Devin Desktop docs index (undated)
20. https://agentscamp.com/tools/windsurf — "Devin Desktop (formerly Windsurf)" (2026)
21. https://goremy.ai/blog/articles/is-devin-ai-any-good-in-2026 — Devin verdict by task type (2026)
22. https://amrytt.com/devin-ai-review/ — Devin review (2026)
23. https://news.ycombinator.com/item?id=50335987 — HN comment, Windsurf (2026-11-02)
24. https://news.ycombinator.com/item?id=48834356 — HN comment, Devin (2026-07-08)
25. https://news.ycombinator.com/item?id=49653534 — HN comment, Devin Desktop (2026-09-11)
26. https://github.com/cline/cline/releases — Cline releases (to Nov 26, 2026)
27. https://cline.bot/pricing — Cline pricing (undated)
28. https://www.morphllm.com/roo-code — Roo Code shutdown (2026)
29. https://emergent.sh/learn/cline-review — Cline review (2026)
30. https://news.ycombinator.com/item?id=50388891 — HN comment, Cline (2026-11-06)
31. https://news.ycombinator.com/item?id=50373936 — HN comment, Cline (2026-11-05)
32. https://github.com/Aider-AI/aider — Aider repository (commits to 2026-05-22)
33. https://pypi.org/project/aider-chat/ — aider-chat on PyPI (0.86.2, 2026-02-12)
34. https://news.ycombinator.com/item?id=50616172 — HN comment, Aider (2026-11-23)
35. https://news.ycombinator.com/item?id=50720547 — HN comment, Aider (2026-12-01)
36. https://openhands.dev/pricing — OpenHands pricing (undated)
37. https://github.com/OpenHands/OpenHands/releases — OpenHands releases (to 2026-12-12)
38. https://news.ycombinator.com/item?id=50376538 — HN comment, OpenHands (2026-11-05)
39. https://news.ycombinator.com/item?id=49926748 — HN comment, OpenHands (2026-10-01)
40. https://docs.github.com/en/copilot/about-github-copilot/plans-for-github-copilot — Copilot plans (undated)
41. https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-cloud-agent — About the cloud agent (undated)
42. https://docs.github.com/en/copilot/concepts/security-governance-and-network-settings/risks-and-mitigations — Risks and mitigations (undated)
43. https://blog.github.com/changelog/?label=copilot — Copilot changelog (to 2026-12-12)
44. https://www.theregister.com/ai-and-ml/2026/06/02/github-copilot-users-threaten-exit-as-metered-billing-kicks-in/5249826 — The Register (2026-06-02)
45. https://visualstudiomagazine.com/articles/2026/08/07/copilot-credit-complaints-keep-coming-too-expensive-to-use.aspx — Visual Studio Magazine (2026-08-07)
46. https://news.ycombinator.com/item?id=50428428 — HN comment, Copilot credits (2026-11-09)
47. https://news.ycombinator.com/item?id=50208526 — HN comment, Copilot credits (2026-10-23)
48. https://kiro.dev/changelog/ide/ — Kiro IDE changelog (Nov 12 to Dec 11, 2026)
49. https://kiro.dev/pricing/ — Kiro pricing (undated)
50. https://kiro.dev/docs/specs/ — Kiro specs (updated 2026-11-15)
51. https://kiro.dev/docs/ide/chat/autopilot/ — Kiro autonomy modes (undated)
52. https://news.ycombinator.com/item?id=44560662 — HN, "Kiro: A new agentic IDE" (2025)
53. https://news.ycombinator.com/item?id=50415194 — HN comment, Kiro (2026-11-08)
54. https://news.ycombinator.com/item?id=50712719 — HN comment, KiroCrew (2026-12-01)
55. https://docs.lovable.dev/changelog — Lovable changelog (to 2026-12-11)
56. https://lovable.dev/pricing — Lovable pricing FAQ (undated)
57. https://www.taskade.com/blog/lovable-review — Lovable review (2026)
58. https://www.axios.com/2026/05/07/loveable-replit-vibe-coding-privacy — Axios (2026-05-07)
59. https://thenextweb.com/news/lovable-vibe-coding-security-crisis-exposed — The Next Web (2026)
60. https://news.ycombinator.com/item?id=50739992 — HN comment, Lovable hosting (2026-12-03)
61. https://bolt.new/pricing — Bolt pricing (undated)
62. https://skillscouter.com/bolt-new-review/ — Bolt review (2026)
63. https://v0.app/changelog — v0 changelog (to 2026-11-20)
64. https://v0.app/pricing — v0 pricing (undated)
65. https://uxskill.laithjunaidy.com/blog/ai-app-builders-generic-design.html — "Why v0, Bolt, and Lovable all ship the same look" (undated)
66. https://www.ohhmydesign.com/blog/i-used-bolt-lovable-and-v0-they-all-gave-me-the-same-site — "They all gave me the same site" (undated)
67. https://replit.com/pricing — Replit pricing (undated)
68. https://docs.replit.com/updates — Replit updates (2026-12-11)
69. https://javisreview.com/review/replit-review-2026/ — Replit review (2026)
70. https://pricinginnovation.substack.com/p/replits-pricing-journey-hiring-software — Replit pricing history (undated)
71. https://zed.dev/pricing — Zed pricing (undated)
72. https://zed.dev/releases/stable — Zed stable releases (to 2026-12-09)
73. https://news.ycombinator.com/item?id=50785774 — HN comment, Zed (2026-12-06)
74. https://news.ycombinator.com/item?id=49189312 — HN comment, Zed (2026-08-05)
75. https://news.ycombinator.com/item?id=49283535 — HN comment, Zed (2026-08-13)
76. https://code.claude.com/docs/en/whats-new — Claude Code what's new (to Sep 11, 2026)
77. https://code.claude.com/docs/en/changelog — Claude Code changelog (December 2026)
78. https://code.claude.com/docs/en/permission-modes — Permission modes (undated)
79. https://code.claude.com/docs/en/checkpointing — Checkpointing (undated)
80. https://code.claude.com/docs/en/legal-and-compliance — Legal and compliance (undated)
81. https://support.claude.com/en/articles/15036540 — "Use the Claude Agent SDK with your Claude plan" (2026-10-30)
82. https://claude.com/pricing — Claude pricing (undated)
83. https://newsletter.pragmaticengineer.com/p/ai-tooling-2026 — Pragmatic Engineer, AI tooling 2026 (2026-03-03)
84. https://www.theregister.com/2026/03/31/anthropic_claude_code_limits/ — The Register (2026-03-31)
85. https://github.com/anthropics/claude-code/issues/105621 — Claude Code issue on limit drain (October 2026)
86. https://learn.chatgpt.com/docs/changelog — Codex changelog (December 2026)
87. https://learn.chatgpt.com/docs/pricing — Codex pricing (undated)
88. https://community.openai.com/t/please-keep-chatgpt-and-codex-usage-limits-separate-in-december-2026/1411466 — OpenAI forum thread (2026)
89. https://news.ycombinator.com/item?id=48624821 — HN comment, Codex (2026-06-22)
90. https://news.ycombinator.com/item?id=50537345 — HN comment, Codex (2026-11-17)
91. https://antigravity.google/changelog — Antigravity changelog (to 2026-12-11)
92. https://discuss.ai.google.dev/t/google-ai-pro-antigravity-quota-burns-multiple-times-faster-since-dec-1-cache-regression-and-claude-quota-drain-make-the-product-nearly-unusable-for-sustained-work/209358 — Google forum (December 2026)
93. https://jules.google/docs/changelog — "Jules Turndown" (2026-10-29)
94. https://news.ycombinator.com/item?id=50870073 — HN comment, Antigravity (2026-12-12)
95. https://sailop.com/blog/v0-dev-honest-review-2026 — v0 review (2026)
96. https://news.ycombinator.com/item?id=49855752 — HN comment, bolt.new (2026-09-26)
