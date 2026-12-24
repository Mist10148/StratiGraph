# Charts and graphs

[StratiGraph](../../README.md) / [Progress](PROGRESS.md) / [Screens](SCREENS.md)

Charts are hand-written SVG and HTML in `src/charts.tsx`, except where noted. All data comes from the engine or from timings measured in this session. Recommended forms are proposals until the branch plan is approved.

| Chart | Question it answers | Data | Now | Recommended |
|---|---|---|---|---|
| Files by language (Overview, Metrics) | What is this repository made of? | `report.languages`, `metrics.languages` | Donut with a list | One stacked bar with a labeled list. Lengths are easier to compare than angles, and small shares stay readable |
| Scan outcomes (Overview) | How much of the repository can I trust the results for? | `report.indexed`, `failed`, `skipped` | Bars, one accent color | Bars with counts and a plain reason for each. Failed uses the error color and an icon |
| Graph timing (Overview) | Is the graph slow on this machine? | Session timings, `telemetry.ts` | Line | Keep the line, but move it out of the main view. It is a diagnostic, not a project fact |
| Highest ranked files (Metrics) | Which files are largest or most complex? | `metrics.rows` | Bars beside a table with the same rows | Merge: put the bar inside the ranked table |
| Hotspot map (Metrics) | Which files are both large and complex? | `metrics.chart` | Treemap, five fixed fills for both themes | Keep the treemap. Use one sequential color per theme, a hatched "Unavailable" tile, and keyboard selection |
| Retained revision trend (Metrics) | Is this getting bigger or more complex? | `metrics.trend` | Line with gaps, exact values in a list below | Keep the line and the gaps. Show values on hover and focus |
| Repository graph (Architecture) | Which files depend on which? | `structure` nodes and edges, `d3-force` layout | Dots, mostly unnamed | Name the most connected files, group files with no links in a list, keep the matching list |
| File neighborhood (Architecture) | What is directly around this file? | `structure` with a center | Boxes on a force layout | Three columns: used by, this file, uses |
| Walkthrough map (Wiki) | What does this function call, step by step? | `walkthrough.paths` | Buttons joined by arrows | Merge with the step list, because both show the same steps |
| Note graph (Investigations) | Which notes are linked? | `investigations.links` | A short list with a dotted line | A plain linked list. Label it as your own links, not code dependencies |

## Rules

- One color per language, the same everywhere. Today the color follows the position in the list, so filtering or a different language set can change it.
- "Unavailable" is never drawn as zero. It gets its own mark and the word.
- Exact values must be reachable by keyboard, not only through a hover title.
