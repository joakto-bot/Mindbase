---
name: github-repo
description: Build a polished GitHub repository from a new or existing project. Create the README, product demo, onboarding, contributor files, CI and GitHub metadata, then test the result. Trigger for "zrób repo na GitHuba", "przygotuj projekt do publikacji", repository makeovers and README redesigns. Skip routine Git operations.
metadata:
  pack: documentation
  version: 2
---
# Build a GitHub repository people can use

Work directly in the target project. A broad request calls for finished files and a tested first use. A narrow request such as “rewrite About” stays narrow. Run comparisons only when requested. Use the patterns in [examples](references/examples.md) to make editorial choices without repeating the research.

## 1. Find the strongest demonstration

Read the project instructions, current diff, tracked tree, entry points, manifests, tests and docs. Inspect releases and existing GitHub settings when accessible. Identify who would try the project, what they struggle with and which shipped behavior solves it. For an empty project, implement the requested minimal working example if specified. If the purpose itself is missing, ask for it.

Try the main workflow with disposable sample data. Record the input, action, result and supporting file or test. Pick the most compelling observable result. Use that same example across the opening, demo and quick start so readers can reproduce what they saw.

## 2. Build the first screen

Write the actual README in the repository's language. Draft three different openings privately, one each focused on the outcome, the mechanism and a concrete use case. Keep the one a user could recognize with the name hidden. Delete generic adjectives and unverified comparisons.

- Use the existing identity, one clear title, one specific promise and one obvious action. Link directly to a working installer, hosted demo or runnable example. If only source exists, say so.
- Put proof near the promise. For an app, run it with sample content and capture the screen where the value is visible. Trim empty chrome, check for private details, store a lightweight asset under the project's docs tree and write meaningful alt text. If capture is impossible, show an actual input and result from a test or fixture. Never fabricate a product screen.
- For a CLI, show a copyable command with real output. For a library, ship an executable example with an assertion. For a service, show a local request and the useful part of its response.
- Preview the rendered page at desktop and phone widths where possible. Check image legibility in both themes. Remove decorative badge rows, repeated headings, empty sections and wide feature grids. Use badges only when their destination proves useful live information.
- Continue with two or three distinct user tasks. Explain each through an action and result. Move reference detail into linked guides. Keep critical setup limits and costs visible before installation.

## 3. Make the repository work

Adapt the file set to the project. Reuse existing conventions and amend useful files in place. Avoid unrelated restructuring.

- Provide the shortest reproducible setup from a fresh checkout. Include prerequisites, working directory, exact commands, expected first result and a fix for the likeliest failure. Separate packaged installation from development.
- Supply missing fixtures, sample configuration with dummy values, ignore rules for local state and a smoke test for the example where appropriate. Check that the release includes required resources.
- For projects accepting contributions, write a concrete path from checkout to a passing test in CONTRIBUTING.md or the existing development guide. Add issue forms and a PR template only when they help collect project-specific reproduction steps or evidence.
- Add or repair CI for the supported platform using the project's actual lockfile, install, test and build commands. Use read-only permissions for verification. Keep publishing separate. Preserve existing license and credits. Flag missing owner decisions without inventing a license, contact, release date or support commitment.
- Write a concise About description and relevant topics. Use an existing verified homepage. If GitHub edits are authorized, apply them and verify the remote result. Otherwise deliver the exact values. Respect the requested scope for commits, pushes, visibility and releases.

## 4. Prove a stranger can use it

Run the documented commands in an isolated copy containing the intended files without relying on local build products. Run relevant tests and builds. Check the first result against the demonstration. Fix failures and repeat. Keep existing user edits intact.

Run `node <skill-directory>/scripts/check-readme.mjs <project-root>` for Git projects with Node available. It checks common inline local links against the Git index. Review new files before staging. Without staging authorization, report untracked assets separately. Manually check anchors, reference links, external destinations and rendered output.

Read the opening once as a new user. Can they identify the product, see why it matters, try it and recognize success? Revise any part that fails. Finish with links to the work, commands actually verified and specific outstanding limits. Never substitute a checklist for implementing the requested changes.
