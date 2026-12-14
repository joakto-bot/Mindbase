# Benchmark suite

Three reference projects that Mindbase builds from a fixed first message, so every change can be judged by numbers (goal 1). Full design: [docs/superpowers/specs/2026-12-13-benchmark-suite-design.md](../docs/superpowers/specs/2026-12-13-benchmark-suite-design.md).

| Project | What the AI builds | Hidden acceptance tests |
| --- | --- | --- |
| `landing` | One-page site for a bicycle workshop from `content/brief.md` | 12 |
| `crud` | Tool lending library: Node server, REST API, data on disk, browser UI | 23 |
| `cli` | `dupfind`, a duplicate-file finder CLI | 16 |

Each project has `task.md` (the message sent), `content/` (inputs copied in first), `acceptance/` (copied in only after the build), `reference/` (a small correct solution that proves the tests are fair; never shown to the AI) and `bench.json` (budget, start command, pages to screenshot).

## Run

Start Mindbase first (the screenshot audit needs the desktop app). The runner spends your AI subscription.

```
node scripts/bench.mjs --project cli --config baseline-chat --reps 1      # one quick run
node scripts/bench.mjs                                                    # all: 3 projects × 3 configs × 3 reps
node scripts/bench-report.mjs bench/results/<batch>-baseline-chat --write research/baseline.md
```

Use the exact folders printed by the runner. Reports require a new output filename.

Configurations are in `configs.json`. Pinned lint, type, coverage and duplication tools are in `tools/` and install on the first run. `node --test scripts/bench.test.mjs` checks the helpers and that each reference solution passes and an empty folder fails.
