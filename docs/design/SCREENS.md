# Screens and states

[StratiGraph](../../README.md) / [Progress](PROGRESS.md) / [Charts](CHARTS.md)

Every place a person can end up. Branches come from the [build plan](BUILD_PLAN.md). A state that appears on many screens is handled by each screen's own branch, and the branch named here checks it everywhere. "Checked" means looked at in the real redesigned app.

Users: **D** developer, **M** maintainer, **R** team reviewer, **S** researcher, **T** student.

## Screens and tabs

| Item | Users | Source | Branch | Checked |
|---|---|---|---|---|
| App shell: header, navigation, status bar, skip link | All | `main.tsx` | `design/shell` | No |
| Welcome | All | `main.tsx` | `design/shell` | No |
| Overview | All | `main.tsx`, `diagnostics.tsx` | `design/overview` | No |
| Explorer: Names, Paths, Resolved references, filters | D, R, T | `main.tsx` | `design/explorer` | No |
| Source viewer | All | `main.tsx` | `design/explorer` | No |
| Wiki: Repository guide | D, T | `wiki.tsx` | `design/wiki` | No |
| Wiki: Reference | D, T | `wiki.tsx` | `design/wiki` | No |
| Wiki: Types | D, T | `wiki.tsx` | `design/wiki` | No |
| Wiki: Sequence | D, T | `wiki.tsx` | `design/wiki` | No |
| Wiki: Walkthrough | D, T | `wiki.tsx` | `design/wiki` | No |
| Wiki: Ask the wiki, with the Gemini approval step | D, T | `wiki.tsx` | `design/wiki` | No |
| Architecture: Repository graph and Neighborhood | D, M, R | `architecture.tsx` | `design/graph` | No |
| Architecture: In the graph and All matching results | D, M, R | `architecture.tsx` | `design/graph` | No |
| Analysis | M, R | `structure.tsx` | `design/graph` | No |
| Impact | D, R | `evolution.tsx` | `design/explorer` | No |
| Evolution: compare revisions, local history | M, R | `evolution.tsx` | `design/history` | No |
| Metrics | M, S | `metrics.tsx` | `design/overview` | No |
| Investigations | D, R, T | `investigations.tsx` | `design/notes-and-lab` | No |
| ML Lab: models, structural cohort study | S | `model-lab.tsx` | `design/notes-and-lab` | No |
| Settings: limits, local index, GitHub connection | All | `main.tsx` | `design/notes-and-lab` | No |

## Dialogs

| Dialog | Opened from | Branch | Checked |
|---|---|---|---|
| Track a GitHub repository | Header, Welcome | `design/shell` | No |
| Source evidence | Analysis, Architecture, Wiki, Impact, Evolution, Metrics, Investigations | `design/explorer` | No |
| Indexed source | Evolution, Impact | `design/explorer` | No |
| Walkthrough export preview | Wiki | `design/wiki` | No |
| New or edit investigation | Investigations | `design/notes-and-lab` | No |
| Delete investigation | Investigations | `design/notes-and-lab` | No |
| Remove model | ML Lab | `design/notes-and-lab` | No |
| Native folder, open and save pickers | Several | Not ours | Not possible through the debug port |

Removing the local index is confirmed inline in Settings, not in a dialog.

## Exported files

| File | From | Design work |
|---|---|---|
| Walkthrough, plain text | Wiki | Preview dialog only, in `design/wiki`. The engine writes the text |
| Model, JSON | ML Lab | Button and messages only, in `design/notes-and-lab` |

## States

| State | Where | Branch | Checked |
|---|---|---|---|
| No project | Shell, Welcome | `design/shell` | No |
| Project open, not scanned | Every project screen | `design/shell` | No |
| First scan running | Shell, Overview | `design/shell` | No |
| Rescan or refresh running, old results available | Shell | `design/shell` | No |
| Cancelled | Shell | `design/shell` | No |
| Failed scan or failed command | Shell, each screen | `design/shell` | No |
| Scan finished with no indexed files | Overview, Explorer | `design/overview` | No |
| No matches | Explorer, Architecture, Analysis, Metrics, Wiki | `design/polish` | No |
| Source changed since the scan | Source viewer, evidence dialogs, recap | `design/explorer` | No |
| Unavailable value | Metrics, Architecture, Evolution, charts | `design/polish` | No |
| Limited coverage or cut-off results | Overview, Architecture, Impact, Evolution, Metrics, Wiki | `design/polish` | No |
| Selection missing in the new snapshot | Shell | `design/shell` | No |
| Settings changed, rescan needed | Overview, Settings | `design/overview` | No |
| No Git history, or shallow history | Evolution, Impact | `design/history` | No |
| Snapshots that cannot be compared | Evolution, Metrics | `design/history` | No |
| No model, or a model below its baseline | ML Lab, Impact | `design/notes-and-lab` | No |
| Gemini: preparing, review, sending, failed, no answer | Wiki | `design/wiki` | No |
| GitHub project: Evolution disabled, Sync branch | Shell | `design/shell` | No |
| Very long paths, very large numbers | Everywhere | `design/polish` | No |
| Loading | Every screen | `design/polish` | No |
