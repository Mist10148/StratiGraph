# Screens and states

[StratiGraph](../../README.md) / [Progress](PROGRESS.md) / [Charts](CHARTS.md)

Every place a person can end up. Branches are assigned in the branch plan, after a direction is chosen. "Checked" means looked at in the real redesigned app.

Users: **D** developer, **M** maintainer, **R** team reviewer, **S** researcher, **T** student.

## Screens and tabs

| Item | Users | Source | Branch | Checked |
|---|---|---|---|---|
| App shell: header, navigation, status bar, skip link | All | `main.tsx` | To assign | No |
| Welcome | All | `main.tsx` | To assign | No |
| Overview | All | `main.tsx`, `diagnostics.tsx` | To assign | No |
| Explorer: Names, Paths, Resolved references, filters | D, R, T | `main.tsx` | To assign | No |
| Source viewer | All | `main.tsx` | To assign | No |
| Wiki: Repository guide | D, T | `wiki.tsx` | To assign | No |
| Wiki: Reference | D, T | `wiki.tsx` | To assign | No |
| Wiki: Types | D, T | `wiki.tsx` | To assign | No |
| Wiki: Sequence | D, T | `wiki.tsx` | To assign | No |
| Wiki: Walkthrough | D, T | `wiki.tsx` | To assign | No |
| Wiki: Ask the wiki, with the Gemini approval step | D, T | `wiki.tsx` | To assign | No |
| Architecture: Repository graph and Neighborhood | D, M, R | `architecture.tsx` | To assign | No |
| Architecture: In the graph and All matching results | D, M, R | `architecture.tsx` | To assign | No |
| Analysis | M, R | `structure.tsx` | To assign | No |
| Impact | D, R | `evolution.tsx` | To assign | No |
| Evolution: compare revisions, local history | M, R | `evolution.tsx` | To assign | No |
| Metrics | M, S | `metrics.tsx` | To assign | No |
| Investigations | D, R, T | `investigations.tsx` | To assign | No |
| ML Lab: models, structural cohort study | S | `model-lab.tsx` | To assign | No |
| Settings: limits, local index, GitHub connection | All | `main.tsx` | To assign | No |

## Dialogs

| Dialog | Opened from | Branch | Checked |
|---|---|---|---|
| Track a GitHub repository | Header, Welcome | To assign | No |
| Source evidence | Analysis, Architecture, Wiki, Impact, Evolution, Metrics, Investigations | To assign | No |
| Indexed source | Evolution, Impact | To assign | No |
| Walkthrough export preview | Wiki | To assign | No |
| New or edit investigation | Investigations | To assign | No |
| Delete investigation | Investigations | To assign | No |
| Remove model | ML Lab | To assign | No |
| Native folder, open and save pickers | Several | Not ours | Not possible through the debug port |

Removing the local index is confirmed inline in Settings, not in a dialog.

## Exported files

| File | From | Design work |
|---|---|---|
| Walkthrough, plain text | Wiki | Preview dialog only. The engine writes the text |
| Model, JSON | ML Lab | Button and messages only |

## States

| State | Where | Branch | Checked |
|---|---|---|---|
| No project | Shell, Welcome | To assign | No |
| Project open, not scanned | Every project screen | To assign | No |
| First scan running | Shell, Overview | To assign | No |
| Rescan or refresh running, old results available | Shell | To assign | No |
| Cancelled | Shell | To assign | No |
| Failed scan or failed command | Shell, each screen | To assign | No |
| Scan finished with no indexed files | Overview, Explorer | To assign | No |
| No matches | Explorer, Architecture, Analysis, Metrics, Wiki | To assign | No |
| Source changed since the scan | Source viewer, evidence dialogs, recap | To assign | No |
| Unavailable value | Metrics, Architecture, Evolution, charts | To assign | No |
| Limited coverage or cut-off results | Overview, Architecture, Impact, Evolution, Metrics, Wiki | To assign | No |
| Selection missing in the new snapshot | Shell | To assign | No |
| Settings changed, rescan needed | Overview, Settings | To assign | No |
| No Git history, or shallow history | Evolution, Impact | To assign | No |
| Snapshots that cannot be compared | Evolution, Metrics | To assign | No |
| No model, or a model below its baseline | ML Lab, Impact | To assign | No |
| Gemini: preparing, review, sending, failed, no answer | Wiki | To assign | No |
| GitHub project: Evolution disabled, Sync branch | Shell | To assign | No |
| Very long paths, very large numbers | Everywhere | To assign | No |
| Loading | Every screen | To assign | No |
