# Screens and states

[StratiGraph](../../README.md) / [Progress](PROGRESS.md) / [Charts](CHARTS.md)

Every place a person can end up. Branches come from the [build plan](BUILD_PLAN.md). A state that appears on many screens is handled by each screen's own branch, and the branch named here checks it everywhere. "Checked" means looked at in the real redesigned app on 2026-12-25. "Simulated" means the screen was real, but the reply from the engine was replaced by a test value. "Before" names the old screen, and "Now" says where it went.

Users: **D** developer, **M** maintainer, **R** team reviewer, **S** researcher, **T** student.

## Screens and tabs

| Item | Users | Source | Branch | Checked |
|---|---|---|---|---|
| App shell: header, navigation, status bar, skip link | All | `shell.tsx`, `main.tsx` | `design/shell` | Yes |
| Welcome | All | `shell.tsx` | `design/shell` | Yes |
| Overview | All | `overview.tsx`, `diagnostics.tsx` | `design/overview` | Yes |
| Explorer: Names, Paths, Resolved references, filters | D, R, T | `explorer.tsx` | `design/explorer` | Yes |
| Source viewer | All | `source.tsx` | `design/explorer` | Yes |
| Wiki: Repository guide | D, T | `wiki.tsx` | `design/wiki` | Yes |
| Wiki: Reference | D, T | `wiki.tsx` | `design/wiki` | Yes |
| Wiki: Types | D, T | `wiki.tsx` | `design/wiki` | Yes |
| Wiki: Sequence | D, T | `wiki.tsx` | `design/wiki` | Yes |
| Wiki: Walkthrough | D, T | `wiki.tsx` | `design/wiki` | Yes |
| Wiki: Ask the wiki, with the Gemini approval step | D, T | `wiki.tsx` | `design/wiki` | Yes, with a simulated preview |
| Architecture: Repository graph and Neighborhood | D, M, R | `architecture.tsx` | `design/graph` | Yes |
| Architecture: In the graph and All matching results | D, M, R | `architecture.tsx` | `design/graph` | Yes |
| Analysis | M, R | Findings, `findings.tsx` | `design/graph` | Yes |
| Impact | D, R | Explorer, `dependents.tsx` | `design/explorer` | Yes |
| Evolution: compare revisions, local history | M, R | History, `evolution.tsx` | `design/history` | Yes |
| Metrics | M, S | `metrics.tsx` | `design/overview` | Yes |
| Investigations | D, R, T | Notes, `notes.tsx` | `design/notes-and-lab` | Yes |
| ML Lab: models, structural cohort study | S | `model-lab.tsx` | `design/notes-and-lab` | Yes, with a simulated model |
| Settings: limits, local index, GitHub connection | All | `settings.tsx` | `design/notes-and-lab` | Yes |

## Dialogs

| Dialog | Opened from | Branch | Checked |
|---|---|---|---|
| Track a GitHub repository | Header, Welcome | `design/shell` | Yes |
| Source evidence | Analysis, Architecture, Wiki, Impact, Evolution, Metrics, Investigations | `design/explorer` | Yes |
| Indexed source | Evolution, Impact | `design/explorer` | Yes |
| Walkthrough export preview | Wiki | `design/wiki` | Yes, up to the Windows save window |
| New or edit investigation | Investigations | `design/notes-and-lab` | Yes |
| Delete investigation | Investigations | `design/notes-and-lab` | Yes |
| Remove model | ML Lab | `design/notes-and-lab` | No. No model was available |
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
| No project | Shell, Welcome | `design/shell` | Yes |
| Project open, not scanned | Every project screen | `design/shell` | Yes |
| First scan running | Shell, Overview | `design/shell` | Yes |
| Rescan or refresh running, old results available | Shell | `design/shell` | Yes |
| Cancelled | Shell | `design/shell` | Yes |
| Failed scan or failed command | Shell, each screen | `design/shell` | Simulated |
| Scan finished with no indexed files | Overview, Explorer | `design/overview` | Yes |
| No matches | Explorer, Architecture, Analysis, Metrics, Wiki | `design/polish` | Yes |
| Source changed since the scan | Source viewer, evidence dialogs, recap | `design/explorer` | Yes |
| Unavailable value | Metrics, Architecture, Evolution, charts | `design/polish` | Yes |
| Limited coverage or cut-off results | Overview, Architecture, Impact, Evolution, Metrics, Wiki | `design/polish` | Yes |
| Selection missing in the new snapshot | Shell | `design/shell` | Yes |
| Settings changed, rescan needed | Overview, Settings | `design/overview` | Yes |
| No Git history, or shallow history | Evolution, Impact | `design/history` | Yes |
| Snapshots that cannot be compared | Evolution, Metrics | `design/history` | Simulated |
| No model, or a model below its baseline | ML Lab, Impact | `design/notes-and-lab` | Simulated |
| Gemini: preparing, review, sending, failed, no answer | Wiki | `design/wiki` | Simulated up to the preview. Never sent |
| GitHub project: Evolution disabled, Sync branch | Shell | `design/shell` | Simulated |
| Very long paths, very large numbers | Everywhere | `design/polish` | Yes |
| Loading | Every screen | `design/polish` | Yes |
