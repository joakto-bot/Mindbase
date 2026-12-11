# Memory and plan views: subtle palette and a set of 2D/3D layouts

Date: 2026-12-10. The user's request (in Polish): add the new research on persistent memory to what the project
already has, redo how the memory and the plan are shown, choose a subtle colour palette, and build many good-looking
memory layouts, 2D and 3D. The user said "dalej" (go on) instead of discussing details, so the calls below are mine.

## Intent

The memory tab is where the user reads and edits what Claude knows. Today it works, but the colours are loud
(a ten-colour saturated mind-map palette and a coral-pink-violet gradient on the root), the graph views colour by
source group rather than by topic, and the plan view is a plain list. The goal is a calm, readable set of views where
one colour always means one memory space, in every layout.

## Goals

- One subtle categorical palette (8 slots, OKLCH chroma about 0.10–0.12), validated with the dataviz validator in
  light and dark mode (adjacent CVD ΔE ≥ 10.9, normal-vision ΔE ≥ 17.8, contrast ≥ 3:1).
- Colour follows the memory space everywhere (mind map branch = graph node = timeline lane = card stripe).
  The plan and the non-space branches (research reports, Claude memory) use neutral tones; status keeps the reserved
  status palette with icons.
- A layout gallery in the memory tab, grouped: Maps (mind map, orbits, bubbles, mosaic), Networks (constellation,
  threads), 3D (force space, cone tree, galaxy, globe), Time (timeline, freshness), Lists (cards, table), Tools
  (search, schema).
- A new plan view: a roadmap of the goals in order with segmented progress, the board, the goal map, and the log.
- The research report saved in research/ (it shows up in the Research branch), its findings merged into
  docs/MEMORY-RESEARCH.md, and memory notes for the lessons.

## Non-goals

- No change to how the memory engine stores, ranks or injects notes. The research says to measure before changing
  that; the plan already has a goal for it (goal 6).
- No new dependencies. d3, react-force-graph-2d/3d and three are already there.

## Approaches

1. Swap the palette in the existing views only. Cheapest, but it does not give new layouts or a new plan view.
2. A shared model (branch tree plus colour assignment) feeding a gallery of layouts built on the libraries already
   in the project. **Chosen:** one source of truth for colour and structure, and each new layout is small.
3. A new graph library (sigma.js, cytoscape). Rejected: a new dependency for things d3 and three already do.

## Design

- `src/components/viz/model.js`: `buildTree` (moved out of MindMap), `spaceSlots` (a space keeps its slot by age:
  the oldest space gets slot 1; a ninth space and later fold to a neutral "other"), `branchOf(node)`, and
  `useMemColors()` reading CSS variables so themes can override.
- CSS variables `--mem-1` … `--mem-8`, `--mem-plan`, `--mem-research`, `--mem-claude`, `--mem-other` in tokens.css.
- 3D layouts share one component on react-force-graph-3d with fixed positions (cone tree, galaxy, globe) or forces
  (space), with text sprites for labels.
- Freshness shows age since the last update per space, because stale memory was the most common failure in the
  research (16 of 25 errors).
- The side bar note list opens the memory tab with that note selected (today it ignores the note).
