# Charts and graphs

[StratiGraph](../../README.md) / [Progress](PROGRESS.md) / [Screens](SCREENS.md)

Charts are hand-written SVG and HTML in `src/charts.tsx`, except where noted. All data comes from the engine or from timings measured in this session. "Before" is the old app and "Now" is what was built.

| Chart | Question it answers | Data | Before | Now |
|---|---|---|---|---|
| Files by language (Overview, Metrics) | What is this repository made of? | `report.languages`, `metrics.languages` | Donut with a list | One stacked bar with a labeled list. Lengths are easier to compare than angles, and small shares stay readable |
| Scan outcomes (Overview) | How much of the repository can I trust the results for? | `report.indexed`, `failed`, `skipped` | Bars, one accent color | A plain table with a reason for each. The counts span too wide a range for bars. Failed uses the error color and an icon in the heading |
| Graph timing (Overview) | Is the graph slow on this machine? | Session timings, `telemetry.ts` | Line | Keep the line, but move it out of the main view. It is a diagnostic, not a project fact |
| Highest ranked files (Metrics) | Which files are largest or most complex? | `metrics.rows` | Bars beside a table with the same rows | Merge: put the bar inside the ranked table |
| Hotspot map (Metrics) | Which files are both large and complex? | `metrics.chart` | Treemap, five fixed fills for both themes | Keep the treemap. Use one sequential color per theme, a hatched "Unavailable" tile, and keyboard selection |
| Retained revision trend (Metrics) | Is this getting bigger or more complex? | `metrics.trend` | Line with gaps, exact values in a list below | Keep the line and the gaps. Show values on hover and focus |
| Repository graph (Architecture) | Which files depend on which? | `structure` nodes and edges, `d3-force` layout | Dots, mostly unnamed | A map from left to right with every file named. Files with no links go in a list |
| File neighborhood (Architecture) | What is directly around this file? | `structure` with a center | Boxes on a force layout | Three columns: used by, this file, uses |
| Walkthrough map (Wiki) | What does this function call, step by step? | `walkthrough.paths` | Buttons joined by arrows | Merge with the step list, because both show the same steps |
| Note graph (Investigations) | Which notes are linked? | `investigations.links` | A short list with a dotted line | A plain linked list. Label it as your own links, not code dependencies |

## Rules

- One color per language, the same everywhere. It never depends on the order or filter.
- "Unavailable" is never drawn as zero. It gets its own mark and the word.
- Exact values must be reachable by keyboard, not only through a hover title.
