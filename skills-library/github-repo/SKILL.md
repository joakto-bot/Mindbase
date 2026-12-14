---
name: github-repo
description: Audit or improve a public GitHub repository's presentation, README, About description, topics, demo and quick start. Use for repository positioning or peer comparisons, including "popraw opis repo na GitHubie". Exclude routine Git operations and hackathon submissions.
metadata:
  pack: documentation
  version: 1
---
# Present a project on GitHub

Identify the intended reader and the first useful action. Respect the requested scope. For an About-only request, produce a paste-ready description without rewriting the README.

## Establish evidence

- Read the existing README, project guidance, manifest, relevant implementation and release instructions. Check current repository metadata and published assets when available. Separate shipped behavior, source-only features and plans.
- Identify one task where the product changes the user's workflow. Trace the claim to working code, tests or a real demonstration. Drop unsupported superlatives, performance numbers and licensing claims.
- For requested comparisons, inspect actual peer About sections and READMEs. Record selection criteria, date, direct links, first action and one transferable choice per peer. State coverage and gaps. Popularity alone cannot establish that a layout works.

## Write for the first visit

1. **About** — Name the product category, a specific outcome and the mechanism that makes it possible. Include platform limits when relevant. Choose topics that describe supported use cases and technology. Preserve unrelated topics.
2. **README opening** — Let the heading promise an outcome. Follow with one short input, action and observable result. A useful test is whether a competing product's name could replace this project's name without changing any detail. If so, add a verified mechanism.
3. **Proof** — Use an existing screenshot, example, test or demo that shows the result. Add descriptive alt text. Omit missing assets and speculative badges.
4. **First success** — Lead with the simplest supported path. Distinguish release downloads from source builds. Give prerequisites, commands, expected output and a recovery link. Split alternatives only where steps differ. For a library show a minimal call. For a registry explain submission.
5. **Depth** — Link to setup variants, data handling, development, support and licensing where applicable. Keep attribution accurate and follow the project's language and branding.

## Verify and deliver

Check local paths, heading links, image rendering and consistency with manifests. Test the documented path in a clean environment when feasible. Explicitly identify untested steps. Keep external publication within the user's authorization. After publishing, read back the remote metadata and default-branch README. Report what changed and what remains unverified.
