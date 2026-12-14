# D. Generated UI quality: web-verified additions (2026-12-13)

Adds to [D-ui-quality-anti-slop.md](D-ui-quality-anti-slop.md). "Verified" means the repo or official page was read on 2026-12-13. Nothing was installed or run. Pages were read through a fetch helper. Where a number came from its summary of a long page, the text says "(page summary)".

## Main conclusions

- A screenshot critique loop helps, but the gain is modest and not steady. A middle round can beat the last one [19][20].
- The critic should be separate from the builder and have a rubric. Vision judges are better at looks than at behaviour [19][21][33].
- The biggest gap we see is behaviour: loading, error, validation and empty states. A good-looking screen says little about them [28].
- Agent-built sites fail accessibility by default. In one study none of 90 sites was clean. Skills helped the score but broke some features [27].
- A design skill alone may change little. In one benchmark, web design skills scored close to no skill [23]. Mindbase should measure its own.
- Models repeat themselves. Changing the prompt did not make the designs differ much [22].
- DESIGN.md now has a public format with a lint tool (alpha) [10]. Mindbase writes a different shape.
- The tools in the digest exist. Some counts changed: Impeccable now states 63 rules (not 59) [1], kill-ai-slop 33 tells (not 35) [8].

## Tools checked

| Tool | Repo | Licence | What it really does | Verified |
|---|---|---|---|---|
| Impeccable | github.com/pbakaus/impeccable | Apache-2.0 | 63 deterministic detector rules (source scan and browser) plus 6 review patterns and 24 agent commands. Can add a hook on UI file edits and download an engine. Telemetry unless declined [1][2] | yes |
| taste-skill | github.com/Leonxlnx/taste-skill | MIT | Skill plus Node scripts: render in headless Chrome at 5 widths, copy lint, layout and speed checks. Part is model judgment. Defines a Stop hook [3] | yes |
| frontend-design | github.com/anthropics/skills | Apache-2.0 (LICENSE.txt) | Guidance text only. No scripts, no checks. Names 5 clusters of AI-looking design [4] | yes |
| Web Interface Guidelines | github.com/vercel-labs/web-interface-guidelines | MIT | A list of about 100 rules (our count) in `command.md`: forms, focus, animation, content, navigation, touch and more. An LLM applies it. No code [5] | yes |
| web-design-guidelines skill | github.com/vercel-labs/agent-skills | README says MIT; no LICENSE file found | Applies a pinned, bundled copy of the rules. The bundled copy was not read [6] | partly |
| Hallmark | github.com/Nutlope/hallmark | MIT | Skill that lints in a real browser (script) and adds a fresh-eyes LLM review. No rule count stated [7] | yes |
| kill-ai-slop | github.com/yetone/kill-ai-slop | Apache-2.0 | 33 tells. Dependency-free scanner that never edits files [8] | yes |
| avoid-ai-design | github.com/funboy322/avoid-ai-design | MIT | Catalogue of 90 tells ranked by who notices them. Zero-dependency scanner for the code-certain ones [9] | yes |
| design.md | github.com/google-labs-code/design.md | Apache-2.0 | Alpha format: YAML tokens plus prose. CLI: lint (11 rules, incl. contrast and broken references), diff, export to Tailwind and DTCG [10] | yes |
| axe-core | github.com/dequelabs/axe-core | MPL-2.0 | Rules engine run in the page. The project says it finds on average 57% of WCAG issues [12] | yes |
| axe MCP Server | github.com/dequelabs/axe-mcp-server-public | Proprietary | Scan and fix tools. Needs Docker and an API key. README says paid; a Deque blog says there is a free plan [13][14] | yes (conflict) |
| Chrome DevTools MCP | github.com/ChromeDevTools/chrome-devtools-mcp | Apache-2.0 | Has `lighthouse_audit`: accessibility, SEO, best practices, agentic browsing. Not performance [15][16] | yes |
| native-feel-skill | github.com/yetone/native-feel-skill | MIT | Guidance for cross-platform desktop apps, with a 75-item ship audit. Not a linter [17] | yes |
| win-dev-skills (WinUI) | github.com/microsoft/win-dev-skills | MIT | WinUI design skill (guidance) and a build-time analyzer for WinUI 3 pitfalls [18] | yes |

## New findings

### Safety of the tools
Several "design skills" do more than give advice. Impeccable can add an edit hook and download code [1]. taste-skill defines a Stop hook [3]. This supports the earlier choice to build Mindbase's own rules.

### Does screenshot critique work?
- A paper (ICLR 2026 workshop, 600 test tasks) used a vision model as critic for 3 rounds. The judge score rose up to 17.8% for a small 14B model, 9.8% for Haiku 4.5 and 10.8% for Sonnet 4.5. Without the critic the small model gained 1.5% [20].
- Limits: the 17.8% is the best round per task, picked by the same model judge. The third round alone gave +8.7%. The judge matched human choice in 69.5% of 200 cases. Accessibility was not checked. Code quality dropped slightly [20].
- Anthropic (March 2026) used a separate evaluator that browsed and screenshotted the page, with four criteria: design quality, originality, craft, functionality. It ran 5 to 15 rounds. Scores were not linear, and the author often preferred a middle round [19].
- The same article says the evaluator needed examples to stay calibrated, the wording of criteria steered the designs, and in full-stack runs it sometimes talked itself into approving [19].

### Can a model judge UI quality?
- Working web apps: humans agreed on 84.56% of pairs, the best model judge on 70.34% [21].
- Mobile screens: models came close to experts on visual points but were unreliable on interaction from static images (search summary, page not opened) [33].
- UI similarity: the best model judge scored 0.885 accuracy, but its scores did not move consistently when designs were changed on purpose (page summary) [22].

### Sameness
- 15 models, 160 designs each: originality 0.592 between models, 0.764 between humans and models. The authors did not test prompts that ask for variety. They sell a UI tool (declared) [22].

### Do skills help?
- OpenSkillEval tested 8 web design skills on 8 tasks. Three scores without a skill: 4.65 / 4.32 / 4.91. Best skill: 4.67 / 4.41 / 4.88. Some skills scored lower than no skill. Across all task types, skills used about 3–5× more tokens (page summary; check the table before quoting) [23].
- Small sample. It does not say these skills never help.

### DESIGN.md and tokens
- design.md sections: Overview, Colors, Typography, Layout, Elevation, Shapes, Motion, Voice, Components, Do's and Don'ts. All optional. On Windows the README advises `npx -p @google/design.md designmd lint DESIGN.md` [10].
- The Design Tokens (DTCG) format reached its first stable version, 2025.10, on 2025-10-28. It is a W3C Community Group report, not a W3C standard (search result) [11].

### Accessibility in agent loops
- 90 sites from Codex, Claude Code and OpenCode: none fully accessible. Contrast (WCAG 1.4.3) failed in all 90 runs, name/role/value in 58 (page summary for the per-rule counts) [27].
- A general accessibility skill raised the mean score from 88.06 to 92.13, but functional correctness fell from 97.44 to 78.43 and tokens rose 53.4%. A narrow contrast skill cut contrast failures from 12.53% to 3.98% with a much smaller functional loss (page summary) [27].
- Lesson: run a deterministic checker, fix narrowly, then re-run the tests.
- Lighthouse can now be called by agents through Chrome DevTools MCP [15][16].

### UX beyond looks
- WebRISE (442 tasks, 14 models): even the strongest model reached only 65.6% transition validity and 66.3% requirement coverage. "Visual quality is not a proxy for interaction correctness" [28].
- Its checks include validation, loading, errors, confirmations and empty states. It gives no pass rate for each of these [28].
- Design Theater (5 tools, 120 interfaces): about 25% of the design reasons the tools told users were not in the code, and 34% for functional requirements [24].

### Desktop app GUIs
- Good material exists: a native-feel audit [17] and Microsoft's WinUI skill and analyzer [18]. No benchmark of desktop GUI quality from agents was found.

### How people judge "AI-made" UIs
- 92 students rated 10 prototypes (5 human, 5 AI). Usability scores were positive; enjoyment and novelty were mostly neutral or negative. Authorship did not decide the result: one AI tool scored highest and one human design lowest. Static screens only [25].
- A website study found that telling people about AI images moved trust toward photo sites (ACM page blocked; unverified) [26].
- No study was found that directly tests "this whole site looks AI-made". Treat rule lists about the "AI look" as expert opinion, not proven user perception.

### v0, Lovable, Bolt
- Lovable: browser testing (February 2026, page summary), three design directions for open prompts (May), design systems on paid plans (August), test users for browser testing (November). A model summary says design directions were removed in October (unverified) [29]. The preview lets users select elements, edit text, draw and comment [30].
- v0: uses your design system (tokens and components). The shadcn registry guide is now called legacy, replaced by "Design Systems 2.0" (not read) [31].
- Bolt: "Design System Agents" read your components, packages, Storybook and brand files so output uses them (March 2026). No benchmark given [32].
- None of the pages read reports a measured design-quality gain.

## What Mindbase still lacks

Checked against `extensions/ui-quality/`, `extensions/designer/` and `electron/capture.mjs` (read-only).

| Area | Today | Missing |
|---|---|---|
| Screenshot tool | Loads a page, scrolls, turns animations off | No click, typing, Tab or submit. No dark or reduced-motion variant |
| Accessibility | Own checks: contrast on solid backgrounds, tap targets, alt, a few source rules | No axe-core. No check of names, roles or form labels. No reduced-motion rule in `ui_check` |
| States and forms | Skill asks for input labels | Skill and DESIGN.md template say nothing about loading, error or empty states |
| Tokens | Skill says "use only these tokens" | `ui_check` does not read DESIGN.md, so drift is not caught |
| DESIGN.md | Markdown tables | No YAML tokens, no design.md or DTCG export |
| Critique | The building agent judges its own work, up to 3 rounds | No separate critic, no calibration, no "keep the best round" |
| Existing design systems | Screenshot or site as reference | No import from the project's own CSS, theme or components |
| Editing the result | Pinned comments on Designer files | No element picking on the running app (none found in `src/`, `server/`, `electron/`) |
| Desktop apps | "Not web?" paragraph | No native-app checklist; capture is web only |
| Proof | Rules and skills | No test that they improve output |

## Backlog candidates

Impact and effort are our estimate, not measured.

| Item | Impact (1-5) | Effort (S/M/L) | Goal | Source |
|---|---|---|---|---|
| State and form rules in the skill and DESIGN.md: loading, empty, error for every data view; inline errors; input kept on failure; no double submit | 5 | S | 5 Non-AI-look output | [28][5] |
| Run axe-core inside `ui_screenshot` and report violations; re-run tests after fixes | 5 | S | 4 Code quality | [12][27] |
| Actions for `ui_screenshot` (click, type, Tab, submit, failed request) to capture states and focus order | 5 | M | 4 Code quality | [28][19] |
| Separate UI critic sub-agent with a 4-point rubric and examples; keep every round and offer the best one | 4 | M | 3 Autonomy levels | [19][20][21] |
| Off-token check: flag colours, fonts, radii and spacing not in DESIGN.md | 4 | M | 5 Non-AI-look output | [1][2][10] |
| Import a design system from the project (CSS variables, Tailwind theme, components) into DESIGN.md | 4 | M | 6 Smart context | [29][31][32] |
| Pick an element in the running app, comment, send selector and crop to the chat | 4 | L | 3 Autonomy levels | [30] |
| Claims check in the final report: each design or function claim needs a check result | 4 | S | 3 Autonomy levels | [24] |
| UI benchmark: same tasks with and without the skill; blind pairs, axe count, state pass rate, tokens | 4 | M | 6 Smart context | [23][22] |
| Dark mode, reduced motion and large-text variants in screenshots | 3 | S | 4 Code quality | [5] |
| DESIGN.md compatible with design.md (YAML tokens) plus DTCG export | 3 | S | 7 Public release | [10][11] |
| Desktop GUI checklist: window resizing, keyboard shortcuts, context menus, system theme, high contrast, title bar | 3 | M | 5 Non-AI-look output | [17][18] |
| Check Mindbase's own UI and landing page with axe, `ui_check` and the state rules before release | 3 | S | 7 Public release | [27] |

## Sources

Dates are publication or submission dates. "No date" means the page showed none. All read or searched on 2026-12-13.

1. pbakaus/impeccable, no date: https://github.com/pbakaus/impeccable
2. Impeccable, AI design tells catalogue, no date: https://impeccable.style/slop
3. Leonxlnx/taste-skill, 2026: https://github.com/Leonxlnx/taste-skill
4. anthropics/skills, frontend-design, no date: https://github.com/anthropics/skills/tree/main/skills/frontend-design
5. vercel-labs/web-interface-guidelines, no date: https://github.com/vercel-labs/web-interface-guidelines
6. vercel-labs/agent-skills, no date: https://github.com/vercel-labs/agent-skills
7. Nutlope/hallmark, no date: https://github.com/Nutlope/hallmark
8. yetone/kill-ai-slop, no date: https://github.com/yetone/kill-ai-slop
9. funboy322/avoid-ai-design, no date: https://github.com/funboy322/avoid-ai-design
10. google-labs-code/design.md, no date: https://github.com/google-labs-code/design.md
11. W3C Community Group, "Design Tokens specification reaches first stable version", 2025-10-28: https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/
12. dequelabs/axe-core, no date: https://github.com/dequelabs/axe-core
13. dequelabs/axe-mcp-server-public, no date: https://github.com/dequelabs/axe-mcp-server-public
14. Deque, "Axe MCP Server now has a free plan", 2026-11-16: https://www.deque.com/blog/axe-mcp-server-now-has-a-free-plan/
15. Chrome for Developers, "Automate Lighthouse audits with AI agents", no date: https://developer.chrome.com/docs/devtools/agents/use-cases/lighthouse-audit
16. ChromeDevTools/chrome-devtools-mcp, no date: https://github.com/ChromeDevTools/chrome-devtools-mcp
17. yetone/native-feel-skill, no date: https://github.com/yetone/native-feel-skill
18. Microsoft, WinUI agent plugin, 2026-05-13: https://devblogs.microsoft.com/ifdef-windows/build-native-windows-apps-with-ai-agents-for-winui-and-windows-app-sdk/ (repo: https://github.com/microsoft/win-dev-skills)
19. Anthropic, "Harness design for long-running application development", 2026-03-24: https://www.anthropic.com/engineering/harness-design-long-running-apps
20. Sansford et al., "Vision-Guided Iterative Refinement for Frontend Code Generation", 2026-04-07: https://arxiv.org/abs/2604.05839
21. Li et al., "WebDevJudge", 2025-10-21 (v3 2026-03-03): https://arxiv.org/abs/2510.18560
22. Rusia et al., "Design Creativity Bench", 2026-10-08: https://arxiv.org/html/2610.11539v1
23. Ying et al., "OpenSkillEval", v2 2026-05-28: https://arxiv.org/html/2605.23657v2
24. Imteyaz et al., "Design Theater", 2026-07-24: https://arxiv.org/abs/2607.22928
25. Romero et al., "Usable but Conventional", 2026-05-14: https://arxiv.org/abs/2605.15124
26. "How AI-generated images affect human preference and trust in websites", 2026: https://dl.acm.org/doi/10.1145/3772363.3798849
27. Huq et al., "Can Vibe Coding Produce Accessible Websites", 2026-11-22: https://arxiv.org/abs/2611.29822
28. Meng et al., "WebRISE", 2026-06-02: https://arxiv.org/html/2606.03220
29. Lovable changelog, entries 2025–2026: https://docs.lovable.dev/changelog
30. Lovable, "Edit from the preview", no date: https://docs.lovable.dev/features/design
31. v0, design systems, last updated 2026-12-12: https://v0.app/docs/design-systems
32. Bolt, "Design System Agents", 2026-03-26: https://bolt.new/blog/bolt-design-system-agents
33. "Can Multimodal LLMs Model Expert Ratings in Mobile UI Usability Evaluation?", 2026: https://dl.acm.org/doi/10.1007/978-3-032-30549-7_12
