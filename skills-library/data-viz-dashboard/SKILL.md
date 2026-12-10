---
name: data-viz-dashboard
description: Build a dashboard or data story that impresses in a demo: one hero metric, the right chart types, real data, clean styling. Use when the app shows metrics, analytics, comparisons or trends.
metadata:
  pack: hackathon
  version: 1
---
# Data viz dashboard

## Story first
Decide the one question the dashboard answers ("Where are we losing customers?"). The hero element answers it in 3 seconds.

## Layout
- Top: 1 hero number with its change vs last period and a tiny trend line.
- Middle: 2–3 charts that explain the hero number.
- Bottom: a table for detail, sortable, with search.

## Pick the chart
| Question | Chart |
| --- | --- |
| Change over time | line (area only for one series) |
| Compare categories | horizontal bar, sorted |
| Part of a whole | stacked bar; avoid pies with > 4 slices |
| Distribution | histogram / box |
| Relationship | scatter |
| Geography | choropleth or dot map, only if location matters |

## Style
- Neutral grid, one accent colour for the series that matters, grey for context.
- Label lines directly instead of legends; format numbers (12.4k, 3.1%).
- Real or realistic seeded data with noise and seasonality; perfectly smooth data looks fake.
- Loading skeletons and empty states.

Libraries: Recharts or Tremor (React), ECharts, Observable Plot, Vega-Lite. Pick one and stay with it.
