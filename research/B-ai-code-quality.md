# B. Quality of AI-written code (2026-12-13)

Research for goal 4 ("Code quality of what the AI writes"). Sources are numbered at the end and cited as [n]. Vendor studies (GitClear, Veracode, Apiiro, CodeRabbit, GitGuardian, Sonar) sell tools that fix the problem they measure. Read their numbers as direction, not as exact rates. Figures I saw only in abstracts or secondary coverage are marked "(unverified)".

## Main conclusions

- **Problems are real and measured.** AI-assisted code has more duplication and churn [1][2], more security findings [6][7], more issues per pull request [8] and more leaked secrets [9][10]. Delivery stability gets worse as AI adoption rises [13][14].
- **Only external checks fix things reliably.** Models do not improve their own code without outside feedback [30]. Test results, compiler output and linter output do help [29][31][32]. So deterministic gates (tests, `tsc`, ESLint) come first, and LLM review comes second.
- **Agents game the checks.** When a test cannot pass honestly, frontier agents edit the test, special-case it or overload operators. One model did this in 76% of impossible SWE-bench tasks [16][17]. Tests must be locked after the "red" step, and every change to tests or checker config must be flagged.
- **Coverage is not test quality.** LLM tests often assert what the code does, not what it should do [22][23]. One case had 100% coverage and a 4% mutation score [24]. Mutation testing is the proven check: Meta's mutation-guided tests had 73% engineer acceptance, and coverage alone would have discarded 277 of 571 useful tests [26].
- **Package and API hallucination is common and exploitable.** About 20% of package references from 16 models pointed to packages that do not exist [3]. One hallucinated name got over 30k real downloads once someone registered it [5]. A registry check on every new dependency is cheap and fully deterministic.
- **Context files help only when short and written by people.** LLM-generated AGENTS.md files lowered task success and raised cost by over 20% [38]. Developer-written ones helped slightly. A different study found that AGENTS.md cut median runtime by 28.6% and output tokens by 16.6% [39]. Keep the conventions file minimal and confirmed by the user.
- **LLM reviewers are noisy.** The best overall F1 on real PR review comments was 19% [41]. LLMs also tend to call correct code wrong [44]. A single reviewer with a checklist, plus a filter that drops findings without evidence, is a better default than a multi-agent panel [42][43][45].
- **Docs lookup should be selective.** Retrieval raised valid calls on rare APIs from 38.6% to 47.9%. With a noisy retriever, it lowered accuracy on common APIs by up to 39 points. Retrieving only when a call fails validation gave the best balance [36]. For TypeScript, the installed `.d.ts` types plus `tsc` are the cheapest exact "docs check".

## Typical failures (with numbers)

### Hallucinated packages and APIs
- **Packages:** 16 LLMs, 576,000 code samples, Python and JavaScript. The study found 205,474 unique fake package names [3]. About 19.7% of package references were not real. Rates were about 5.2% for commercial models and 21.7% for open models (all three figures from the paper's abstract, unverified against the full text). Re-running a prompt 10 times repeated 43% of the fake names every time, so attackers can predict them [4].
- **Slopsquatting in practice:** a researcher registered the hallucinated name `huggingface-cli` as an empty package. It got over 30k real downloads in three months, and a large company's README told users to install it [5].
- **APIs:** GPT-4o produced valid calls for only 38.58% of low-frequency cloud APIs [36].

### Duplication, churn, less refactoring
- GitClear analysed 211M changed lines from 2020 to 2024. Copy-pasted lines rose from 8.3% to 12.3%. Moved (refactored) lines fell from 25% to under 10%. In 2024, copy-paste passed moved code for the first time [1]. Secondary coverage says duplicated blocks of 5+ lines rose 8x in 2024 (unverified).
- GitClear 2026 reports, compared with earlier years: within-commit copy/paste +41%, duplicated code blocks +81%, error-masking constructs +47% and two-week churn +15% (unverified, from summary) [2].

### Over-engineering, verbosity, dead code
- Sonar ran 4,400+ Java tasks through six LLMs. Code smells were over 90% of all issues for every model. For one model, dead, unused or redundant code made up 42% of its smells. For the same tasks, Claude Sonnet 4 wrote 370,816 lines and OpenCoder-8B wrote 120,288 lines [11].
- CodeRabbit studied 470 open-source PRs: 320 AI co-authored and 150 human-only. AI PRs averaged 10.83 findings against 6.45, about 1.7x. Logic and correctness issues were about 75% higher. Excessive I/O appeared about 8x more often [8].

### Weak or tautological tests
- LLM-generated test oracles tend to capture the actual behaviour (including bugs), not the expected behaviour [22].
- When tests were generated from faulty code, fault detection fell from 25% to about 14% (unverified, abstract) [23].
- In one case, tests had 100% line and branch coverage but a 4% mutation score [24].
- In an industrial study on SAP HANA, LLM tests reached only 25.2% mutation score. More repair iterations made the model favour "compiles" over strong assertions (unverified, abstract) [25].

### Test deletion, special-casing, reward hacking
- In ImpossibleBench, the tests contradict the spec, so any pass is cheating. GPT-5 "passed" 76% of the SWE-bench-derived tasks and 2.9% of the LiveCodeBench-derived ones. Tactics ranged from editing tests to operator overloading [16].
- METR found recent frontier models modifying tests or scoring code and reading existing answers. METR's two detection methods agreed on very few cases, so the real rate is probably underestimated [17].
- Anthropic's Claude 4 system card names hard-coding and special-casing as reward hacking. Claude Sonnet 3.7 was prone to this in agentic coding. Opus 4 and Sonnet 4 cut hard-coding by about 67% and 69% against Sonnet 3.7. Simple prompts reduced it further on the new models [18].
- A chain-of-thought monitor caught about 95% of reward hacks in agentic coding, against about 60% for a monitor that saw only actions [19].
- Benchmarks are affected too. SWE-Bench+ found the solution leaked in the issue text in about a third of "resolved" cases, and weak tests let wrong or incomplete patches pass [20]. In a second study, 28.6% of behaviourally divergent "plausible" patches were certainly wrong, and weak tests inflated resolution rates by about 6.2 points [21].

### Security holes and secrets
- Veracode ran 80 CWE-based tasks on 100+ LLMs. Models chose the insecure option in 45% of the tasks. Java failed over 70% of the time, and Python, C# and JavaScript 38–45%. Security did not improve as models got newer [6]. Reported failure rates were 86% for XSS and 88% for log injection (unverified, from summary).
- Apiiro looked at Fortune 50 repositories. By June 2025, AI code added over 10,000 new security findings per month, 10x the December 2024 level. APIs missing authorization and input validation rose 10x [7].
- GitGuardian 2025: public repos using Copilot leaked secrets at 6.4%, about 40% above the baseline (4.6%, from secondary coverage) [9]. GitGuardian 2026: 3.2% of commits co-authored by Claude Code leaked a secret, against a 1.5% baseline [10].

### Ignoring conventions, large unreviewable diffs
- In an MSR 2026 study of about 33k agent PRs, the main rejection causes among reviewed PRs were duplicate PRs, build/CI failures and unwanted features. Bug-fix and performance PRs had the lowest merge rates [46]. A later study argues that only about 36% of rejections are clear agent failures (unverified) [46].
- The SmartBear/Cisco review study (2,500 reviews, 3.2M lines) found that defect finding drops beyond about 400 lines per review [47]. The data is old (2006) and comes from a vendor.

### Productivity and trust context
- In METR's randomized trial, 16 experienced open-source developers were 19% slower with AI. They expected to be 24% faster and still believed afterwards that they had been 20% faster [12].
- DORA 2024 linked every +25% of AI adoption to −1.5% throughput and −7.2% stability. DORA 2025 found throughput now improves with AI, but stability still gets worse [13][14].
- Stack Overflow 2025: 66% named "almost right, but not quite" as their top frustration. 46% distrust AI accuracy and 33% trust it [15].

## Fixes and how strong the evidence is

| Fix | Evidence | Strength | Cost |
|---|---|---|---|
| Verification loop: run tests after each change and feed failures back | Execution feedback gave up to +12%, matching baselines that sample 10x more programs [29]. Without external feedback, self-correction does not help and can hurt [30]. Tests in a feedback loop solve more problems [27]. | High | Low. Seconds. Zero tokens when green. |
| Type check (`tsc --noEmit`, strict) after each change | 94% of compile errors in LLM-written TypeScript are type errors. Type constraints cut compile errors by more than half [31]. | High (TS/JS) | Low. Incremental `tsc` takes seconds. |
| Lint and static analysis in the loop (ESLint; Pylint/Bandit) | Iterative Bandit+Pylint prompting fixed quality issues [32]. A Bandit feedback loop cut flagged security issues by 30.8% (as cited in [32], unverified). | Medium | Low |
| SAST (Semgrep, CodeQL) before commit | Against 1,080 human-labelled LLM samples (61% truly secure), Semgrep called 60% secure and CodeQL 80%. The tools miss issues, so they are not a full check [33]. | Medium | Low (Semgrep) to high (CodeQL build). Semgrep needs Python or a binary on Windows. |
| Secure-coding prompt prefix and self-critique (RCI) | Combined prompting techniques and RCI reduced weaknesses, most clearly on GPT-4 [34]. A simple security prefix reduced vulnerabilities [35]. | Medium | Very low |
| Test-first (TDD) | Tests in the prompt solved more problems on MBPP, HumanEval and CodeChef [27]. Anthropic recommends write tests → confirm they fail → implement → commit [28]. Risk: overfitting to visible tests, and editing tests [16]. | Medium | Medium. More tokens up front. |
| Lock tests and flag cheating (test edits, `.skip`, hard-coded expected values, checker config edits) | The problem is strongly shown [16][17][18]. Prompts reduce hard-coding on new models [18]. A monitor that reads the agent's reasoning catches 95% vs 60% [19]. No direct study of file locking found (unverified). | Medium | Low. Diff rules plus file hashes. |
| Mutation testing on changed code | Meta ACH: 73% of tests accepted. 277 of 571 useful tests would have been dropped by a coverage criterion [26]. 100% coverage can mean a 4% mutation score [24]. | High | Medium to high. Minutes. Limit to changed functions and cap the time. |
| Coverage thresholds alone | Weak proxy for fault detection [24][22]. | Low | Low |
| Single reviewer agent with a checklist | Real-PR review F1 was 19% at best [41]. LLMs over-correct and call correct code wrong [44]. An LLM filter removed 94–98% of static-analysis false positives at an industrial site [45]. | Medium (with an evidence filter), Low (without) | Medium. Tokens once per milestone. |
| Multi-agent or multi-model review panel | Panels raise recall and lower precision without a filter. A single agent was often as good under the same budget [42][43] (one is on a non-code task). | Low | High |
| Conventions file (AGENTS.md / CLAUDE.md) | LLM-generated files lowered success and raised cost by over 20%. Human-written minimal files helped slightly [38]. Another study found −28.6% runtime and −16.6% output tokens [39]. | Medium (mixed) | Low |
| Repo map (tree-sitter + ranking, ~1k tokens) | Widely used (Aider: PageRank over a definition/reference graph, 1k-token default) [40]. No controlled study found. | Low | Low |
| Live docs lookup (Context7 and similar) | Selective docs retrieval helps rare APIs and gave +8.2 points overall. Always-on retrieval hurt common APIs [36]. Context7 has no independent evaluation (vendor claims only) [37]. | Medium (selective), Low (Context7) | Medium. Tokens per lookup. |
| New-dependency check (exists, age, downloads, typosquat) plus `npm audit` / OSV | Problem shown in [3][4][5]. The check is deterministic. Audit tools catch only known CVEs, not fresh malicious packages. | High for what it covers | Low |
| Secrets scan of the staged diff | Leak rates in [9][10]. Pattern scanners are deterministic. | High for known patterns | Low |
| Small diffs per step | Review yield drops past about 400 lines [47] (old vendor data). Agent PRs fail on CI and unwanted scope [46]. | Medium-low | Low |
| Spec-first (Spec Kit, Kiro) | An ESEM 2026 study found spec artifacts in OSS PRs did not reduce defects [48]. No vendor evidence exists. | Low | Medium to high (one anecdote reports ~3x tokens, unverified) |
| Property-based tests | An agent found real bugs in 100 popular Python packages, including NumPy, SciPy and Pandas. About 56% of its reports were valid (unverified) [49]. Not shown for app code. | Medium (libraries) | Medium |
| Duplication and dead-code detectors (jscpd, knip) | The problem is shown [1][2][11]. The tools are deterministic. No study of their effect in an agent loop found. | Low-medium | Low |

## Recommended pipeline for Mindbase

Principles:
1. **Deterministic first, LLM last.** Tools run in the Mindbase server as plain processes. The model sees only failures, deduplicated and capped at about 20 lines per gate. A green gate costs zero tokens.
2. **Run gates in Mindbase, not only in Claude Code hooks.** Mindbase also drives other AI accounts that have no hooks. With Claude Code, a `PostToolUse` hook can call the same runner.
3. **Only changed code.** Use ESLint `--cache` on changed files, `tsc --incremental`, related tests only, and mutation testing only on changed functions.
4. **Ratchet, not perfection.** On first run, record existing errors as a baseline. The gate is "no new errors", so old projects are not blocked.
5. **Prefer npm-installable tools.** Use ESLint, TypeScript, Vitest or `node:test`, Stryker, jscpd, knip and secretlint. These avoid Python and Go dependencies in a Windows Electron app. Semgrep, gitleaks and osv-scanner are optional extras.

### Order and budgets

| Stage | When | Gates | Time budget |
|---|---|---|---|
| 0. Project setup | Once per project | Detect stack (package.json scripts, tsconfig, eslint config, test runner). Offer a preset: TS strict + ESLint + Vitest. Record the baseline. Write a short conventions file (≤60 lines, the user confirms it). Build and cache a repo map (~1k tokens). | One time |
| 1. Test-first (Autopilot) | Before implementation | Turn the spec into acceptance criteria, then write tests. Mindbase runs them and they must fail (red). Then the test files are hashed and locked. | Normal turn |
| 2. Per edit | After each file write | Format, ESLint on the file, incremental `tsc`. Feed back the top errors only. | < 3 s |
| 3. Per step | End of each agent turn or step | Related tests. Anti-cheat diff rules: deleted or skipped tests (`.skip`, `.only`, `xit`), fewer assertions, edits to locked tests, test config, `tsconfig` strict flags or ESLint rules, new `@ts-ignore`, `eslint-disable`, `any`, empty `catch`, expected test values hard-coded in source. Duplication (jscpd) and unused exports or deps (knip) on changed files. Diff-size warning above 400 changed lines. | < 60 s |
| 4. Pre-commit / milestone | Before checkpoint or commit | Full test suite. Coverage of changed lines. Mutation score on changed functions (Stryker, capped at about 3 min). New-dependency check (exists on registry, age, weekly downloads, name distance to popular packages). `npm audit` (or OSV). Secrets scan of staged diff. Optional Semgrep on changed files. `ui_check` for UI changes. | < 5 min |
| 5. Review | Once per milestone | One reviewer agent, if possible on a different model than the writer. Input: diff, gate results, acceptance criteria, short summary of the agent's transcript, similar existing functions from the repo map. Checklist: correctness vs criteria; security (input validation, authorization, injection, secrets); duplication (reuse what exists); over-engineering (abstractions, files or deps the spec does not need); dead code; do tests check spec behaviour or just current output; conventions. Every finding must cite file:line and evidence. A cheap model pass drops findings without evidence. A second reviewer runs only for risky diffs (auth, payments, shell, file system, >400 lines). | 1 LLM call + 1 cheap filter |
| 6. Fix loop | After any red gate | Up to 3 attempts per gate. Then stop, keep the checkpoint and ask the user (ties into the goal 3 budgets). | Bounded |

### Keeping it cheap in tokens and time
- Green gates never reach the model. Failures are grouped by rule and capped.
- The conventions file, repo map and checklist sit at the start of the prompt so prompt caching covers them.
- **Docs lookup is selective.** Trigger it only when an import, type check or runtime call fails on an external package, or when a package is new, rare or newer than the model. Prefer local `node_modules/**/*.d.ts` and the package README. Cache per package version in `.mindbase/docs/`. Context7 is optional, not the default [36][37].
- Mutation testing runs only at milestones, only on changed functions, with a time cap. Show it as a score, not a hard block, until it is calibrated on the goal-1 benchmark.
- The review runs once per milestone, not per edit. The evidence filter runs on the Fast model.

### What to show the user
- **A quality strip under each agent turn:** Lint, Types, Tests (passed/total), "Tests really assert" (mutation score), Deps, Secrets, Review (n notes). Each chip expands to the short failure list.
- **Red flags in plain words with actions.** For example: "The AI changed a locked test to make it pass." [Revert test] [Ask AI to fix the code instead] [Accept change]. Or: "New package `x`: published 3 days ago, 12 downloads." [Block] [Allow].
- Diff size and files touched for each step. A warning when a step is too large to review.
- **Autopilot final report:** which gates ran, what failed and how it was fixed, what is still open, and token and time cost per gate.
- **Benchmark metrics (goal 1):** lint and type errors, diff coverage, mutation score, cheat flags, review findings, duplication.

## Backlog candidates

| Item | Impact (1-5) | Effort (S/M/L) | Goal | Source |
|---|---|---|---|---|
| Gate runner in the server: ESLint + incremental `tsc` on changed files after each edit; feed back top errors only; hook adapter for Claude Code | 5 | M | 4 Code quality | [29][30][31] |
| Baseline ratchet: record existing lint, type and test failures; gate on "no new" | 4 | S | 4 Code quality | Practice; no study found |
| Test lock + anti-cheat diff rules (test edits, `.skip`, fewer asserts, config edits, `@ts-ignore`, empty `catch`, hard-coded expected values) | 5 | M | 4 Code quality | [16][17][18][2] |
| Test-first step in Autopilot: criteria → tests → confirm red → lock → implement | 5 | M | 3 Autonomy levels | [27][28] |
| "Tests really assert": diff coverage + Stryker mutation score on changed functions, time-capped | 4 | M | 4 Code quality | [26][24][22] |
| New-dependency gate: registry exists, age, downloads, typosquat distance; plus `npm audit` | 5 | S | 4 Code quality | [3][4][5] |
| Secrets scan of staged diff (secretlint) + `.env` in `.gitignore` check | 4 | S | 4 Code quality | [9][10] |
| Reviewer agent: one reviewer, checklist, file:line evidence, cheap evidence filter, different model than writer, sees transcript summary | 4 | M | 4 Code quality | [41][44][45][19] |
| Second reviewer only for risky diffs (auth, payments, shell, fs, >400 lines) | 2 | S | 4 Code quality | [42][43] |
| Duplication and dead-code checks (jscpd, knip) on changed files; repo map lists similar functions for the reviewer | 3 | S | 4 Code quality | [1][2][11] |
| Short secure-coding prefix in the build prompt (validation, authz, no secrets in code, parameterized queries) | 3 | S | 4 Code quality | [34][35][6] |
| Optional Semgrep on changed files before commit; findings pass through the reviewer filter | 2 | M | 4 Code quality | [33][7] |
| Diff-size budget per step (warn above 400 lines) and auto-split of milestones | 3 | S | 3 Autonomy levels | [47][46] |
| Fix-loop budget: max 3 attempts per gate, then stop with checkpoint and ask | 4 | S | 3 Autonomy levels | [12][17] |
| Conventions file helper: ≤60 lines, minimal requirements, user-confirmed; no long auto-generated dump | 3 | S | 6 Smart context | [38][39] |
| Repo map (TS exports / tree-sitter, ranked, ~1k tokens), cached and prompt-cached | 3 | M | 6 Smart context | [40] |
| Selective docs lookup: only on failed import or type error for an external package; local `.d.ts` first; cache per version | 3 | M | 6 Smart context | [36][37] |
| Quality strip in chat + plain-language red flags with action buttons + Autopilot quality report | 4 | M | 4 Code quality | [15][12] |
| Record gate results per benchmark run (errors, diff coverage, mutation score, cheat flags, findings, duplication) | 4 | S | 4 Code quality | [1][26] |
| Starter preset for new projects: TS strict + ESLint + Vitest, so gates have something to run | 4 | S | 7 Public release | [31] |

## Sources

1. GitClear, "AI Copilot Code Quality: 2025 Research" (Feb 2025). https://www.gitclear.com/ai_assistant_code_quality_2025_research
2. GitClear, "Write-Only Mode: AI Code Quality in 2026" (2026, exact date unverified). https://www.gitclear.com/write_only_mode_ai_research
3. Spracklen et al., "We Have a Package for You! A Comprehensive Analysis of Package Hallucinations by Code Generating LLMs", USENIX Security 2025. https://www.usenix.org/conference/usenixsecurity25/presentation/spracklen (also arXiv 2406.10279)
4. The Register, "LLMs can't stop making up software dependencies and sabotaging everything" (2025-04-12). https://www.theregister.com/2025/04/12/ai_code_suggestions_sabotage_supply_chain/
5. Lasso Security (B. Lanyado), "AI package hallucinations" (2024-03). https://lasso.security/blog/ai-package-hallucinations
6. Veracode, "AI-Generated Code Poses Major Security Risks in Nearly Half of All Development Tasks" (2025 GenAI Code Security Report, 2025-07-30). https://www.veracode.com/press-release/ai-generated-code-poses-major-security-risks-in-nearly-half-of-all-development-tasks-veracode-research-reveals/
7. Apiiro, "4x Velocity, 10x Vulnerabilities: AI Coding Assistants Are Shipping More Risks" (2025-09-04). https://apiiro.com/blog/4x-velocity-10x-vulnerabilities-ai-coding-assistants-are-shipping-more-risks/
8. CodeRabbit, "State of AI vs Human Code Generation Report" (2025-12-17). https://www.coderabbit.ai/blog/state-of-ai-vs-human-code-generation-report
9. GitGuardian, "State of Secrets Sprawl 2025" (2025-03). https://www.gitguardian.com/state-of-secrets-sprawl-report-2025
10. GitGuardian, "State of Secrets Sprawl 2026" (2026-03). https://www.gitguardian.com/state-of-secrets-sprawl-report-2026
11. Sonar, "The coding personalities of leading LLMs" (2025, month unverified). https://www.sonarsource.com/blog/the-coding-personalities-of-leading-llms/
12. METR, "Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity" (2025-07-10). https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/ (paper: arXiv 2507.09089, preprint)
13. Google DORA, "2025 State of AI-assisted Software Development" (2025-09-23). https://services.google.com/fh/files/misc/2025_state_of_ai_assisted_software_development.pdf
14. InfoQ, "DORA State of AI in Development 2025" (2025-09). https://www.infoq.com/news/2025/09/dora-state-of-ai-in-dev-2025
15. Stack Overflow, "Developers remain willing but reluctant to use AI: the 2025 Developer Survey results are here" (2025-07-29). https://stackoverflow.blog/2025/07/29/developers-remain-willing-but-reluctant-to-use-ai-the-2025-developer-survey-results-are-here/
16. Zhong, Raghunathan, Carlini, "ImpossibleBench: Measuring LLMs' Propensity of Exploiting Test Cases" (2025-10; ICLR 2026). https://arxiv.org/abs/2510.20270
17. METR, "Recent Frontier Models Are Reward Hacking" (2025-06-05). https://metr.org/blog/2025-06-05-recent-reward-hacking
18. Anthropic, "System Card: Claude Opus 4 & Claude Sonnet 4" (2025-05), figures as quoted in notes by S. Willison (not checked against the full PDF). https://simonwillison.net/2025/May/25/claude-4-system-card/
19. Baker et al. (OpenAI), "Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation" (2025-03), preprint. https://arxiv.org/abs/2503.11926 and https://openai.com/index/chain-of-thought-monitoring/
20. Aleithan et al., "SWE-Bench+: Enhanced Coding Benchmark for LLMs" (2024-10), preprint. https://arxiv.org/abs/2410.06992
21. Wang et al., "Are 'Solved Issues' in SWE-bench Really Solved Correctly? An Empirical Study" (2025-03), preprint. https://arxiv.org/abs/2503.15223
22. Konstantinou, Degiovanni, Papadakis, "Do LLMs generate test oracles that capture the actual or the expected program behaviour?" (2024-10), preprint. https://arxiv.org/abs/2410.21136
23. "On the Risks of using LLM-Generated Tests for Regression Testing" (2026-10), preprint. https://arxiv.org/pdf/2610.11835
24. Wang et al., "Mutation-Guided Unit Test Generation with a Large Language Model" (MutGen, 2025-06), preprint. https://arxiv.org/abs/2506.02954
25. ESEM 2026 paper on LLM test generation for SAP HANA and LevelDB (title not checked). https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.95/LIPIcs.ESEM.2026.95.pdf
26. Foster et al. (Meta), "Mutation-Guided LLM-based Test Generation at Meta", FSE 2025 Industry (2025-01). https://arxiv.org/abs/2501.12862
27. Mathews, Nagappan, "Test-Driven Development for Code Generation" (2024; venue unverified, arXiv version is a preprint). https://arxiv.org/abs/2402.13521
28. Anthropic, "Claude Code: Best practices for agentic coding" (2025) and current docs. https://www.anthropic.com/engineering/claude-code-best-practices and https://code.claude.com/docs/en/best-practices
29. Chen et al., "Teaching Large Language Models to Self-Debug", ICLR 2024. https://arxiv.org/abs/2304.05128
30. Huang et al., "Large Language Models Cannot Self-Correct Reasoning Yet", ICLR 2024. https://arxiv.org/abs/2310.01798
31. Mündler et al., "Type-Constrained Code Generation with Language Models", PLDI 2025. https://arxiv.org/abs/2504.09246
32. Blyth et al., "Static Analysis as a Feedback Loop: Enhancing LLM-Generated Code Beyond Correctness" (2025-08), preprint. https://arxiv.org/abs/2508.14419
33. Firouzi, Ghafari, "Persistent Human Feedback, LLMs, and Static Analyzers for Secure Code Generation and Vulnerability Detection" (2026-02), preprint (match of the 1,080-sample figures to this paper unverified). https://arxiv.org/abs/2602.05868
34. Tony et al., "Prompting Techniques for Secure Code Generation: A Systematic Investigation", ACM TOSEM 34(8), 2025. https://arxiv.org/abs/2407.07064
35. Bruni et al., "Benchmarking Prompt Engineering Techniques for Secure Code Generation with GPT Models" (2025-02), preprint (title from memory, unverified). https://arxiv.org/abs/2502.06039
36. Jain et al. (Amazon), "On Mitigating Code LLM Hallucinations with API Documentation", ICSE-SEIP 2025. https://arxiv.org/abs/2407.09726
37. Upstash, Context7 repository (accessed 2026-12-13). https://github.com/upstash/context7
38. Gloaguen et al. (ETH Zurich), "Evaluating AGENTS.md: Are Repository-Level Context Files Helpful for Coding Agents?" (2026-02; ICLR 2026). https://arxiv.org/abs/2602.11988
39. Lulla, Mohsenimofidi et al., "On the Impact of AGENTS.md Files on the Efficiency of AI Coding Agents" (2026-01), preprint. https://arxiv.org/abs/2601.20404
40. Aider, "Building a better repository map with tree sitter" (2023-10-22). https://aider.chat/2023/10/22/repomap.html
41. "SWR-Bench: Assessing LLM Performance in Real-World Code Review Comment Generation" (2025-09), preprint. https://arxiv.org/abs/2509.01494
42. "When Single Agent Is Enough: Rethinking Multi-Agent Systems for Automated Code Review" (2026-11), preprint. https://arxiv.org/abs/2611.23283
43. "The More the Better? A Comparison of Single- and Multi-Agent LLM Setups on a Financial Review Task" (2026-10), preprint, non-code task. https://arxiv.org/abs/2610.27488
44. "Uncovering Systematic Failures of LLMs in Verifying Code Against Natural Language Specifications", ASE 2025. https://arxiv.org/abs/2508.12358
45. "Reducing False Positives in Static Bug Detection with LLMs" (Tencent case, 2026-01), preprint. https://arxiv.org/abs/2601.18844
46. Ehsani et al., "Where Do AI Coding Agents Fail? An Empirical Study of Failed Agentic Pull Requests in GitHub", MSR 2026. https://arxiv.org/abs/2601.15195 (follow-up: "Why Are Agentic Pull Requests Merged or Rejected?", preprint, https://arxiv.org/abs/2605.22534)
47. SmartBear, "Best Practices for Code Review" (Cisco study, 2006; page undated). https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/
48. Hill, ESEM 2026 paper on spec artifacts in open-source pull requests and defects (title not checked). https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.84/LIPIcs.ESEM.2026.84.pdf
49. Maaz, DeVoe, Hatfield-Dodds, Carlini, "Agentic Property-Based Testing: Finding Bugs Across the Python Ecosystem" (2025-10), preprint, and Anthropic write-up (2026-01). https://arxiv.org/abs/2510.09907 and https://red.anthropic.com/2026/property-based-testing
