# Desktop interface

[StratiGraph](../README.md) / [Product requirements](../PRD.md)

Design for a developer following a symbol from a search result to its source. Keep the current repository, snapshot and job visible while the user changes views. React and TypeScript own presentation state. Tauri connects the controls to the [Rust runtime](ARCHITECTURE.md).

## Explorer at M1

Illustrative layout for an indexed project during a rescan.

```text
 demo / snapshot 12           [ Find symbol or path ]   [ Rescan ]
 ─────────────────────────────────────────────────────────────────
 Overview    │ Files            │ src/lib.rs          │ Inspector
 Explorer    │ ▾ src            │  7                  │ parse
 Settings    │   lib.rs         │  8 pub fn parse() { │ Function
             │   main.rs        │  9     // …         │ Lines 8–10
             │                  │ 10 }                │ Observed
 ─────────────────────────────────────────────────────────────────
 Scanning • 42 files parsed • 2 skipped       [ Details ] [ Cancel ]
```

Show only Overview, Explorer and Settings in M1. Collapse the inspector first on narrow windows. Keep selection and scroll position when moving between results and source. Display line numbers starting at one.

| State | What the developer sees | Available action |
|---|---|---|
| No project | Local folder prompt and read-only scope | Choose a folder |
| First scan | Counts, skipped reasons and any known total | Cancel or inspect diagnostics |
| Rescan | Previous complete snapshot labeled with its age | Browse it or cancel the new job |
| Cancelled or failed | Reason and last usable snapshot, if any | Retry or change limits |
| No matches | Query, active filters and coverage | Clear filters or inspect skipped files |
| Source changed | Stale warning in place of an unreliable highlight | Rescan |
| Remove index | Repository name and local data affected | Confirm removal or return safely |

## The screens

The side menu groups the screens: Overview, Read (Explorer, Wiki), Structure (Architecture, Findings), Measure (Metrics, History), Keep (Notes), then ML Lab and Settings. It shrinks to icons below 1000 px and becomes a bar at the bottom below 600 px. Every screen keeps its filters and place while the app is open.

### Overview

Start with the files that the most code depends on, then how many links were resolved, files by language, the change between the last two indexed commits, and what was skipped and why. Coverage by language, messages from the scan and map timings sit in closed sections. Map timings show recent load and layout times in this session, including failures.

### Explorer

Results, exact source and dependents share one screen. Selecting a result opens its source and finds its dependents without another step. Panels resize by dragging, with the arrow keys, or by clicking the edge. On narrow windows they become tabs. Alt + Left and Alt + Right move through earlier selections. Syntax colors follow the theme, and an outline marks the exact range. The viewer is read-only and falls back to plain text for unsupported or large files.

Direct users and files further away are separate. Trace options set the snapshot, up to 12 steps and up to 200 results. Always show the snapshot, unresolved references and any cut-off beside the answer. Files that changed together, and a model's ranking, have their own labeled sections. They are not dependencies.

### Wiki

The guide lists folders and what the scan can know. A file page has Reference, Types, Call paths and Walkthrough. Uses and calls that were followed come first, and the rest sit in a closed section. A walkthrough shows its steps as one joined list with the source of the chosen step. Ask the wiki searches locally. The Gemini review shows the destination, model, size and exact text. Focus lands on its heading, Discard comes first, and sending is a separate button that Enter does not press.

### Architecture

The map lists files left to right, in the direction they use each other. The number on a file counts the files on the map that use it. Real loops are dashed. Up to 80 files and 150 links are drawn, repeated links between two files share one line, and files without links are counted and listed instead of drawn. Tab moves into the map, arrow keys move between files, and Enter selects. Drag or use arrow keys to pan, Ctrl + scroll or `+` and `-` to zoom, and `0` to fit.

**Around one file** has three columns: used by, this file, uses. **List** pages through all files or links, 25 at a time, with the same filters. The inspector stays beside every view and leads to source.

### Findings

Import loops and similar Rust code come first. Uses that could not be followed are listed as limits of the scan, by language group. Pages hold ten findings with ten places each. Hiding a finding needs a reason, applies only to that finding and ends when its rule or evidence changes.

### Metrics

Files are ranked in one table with bars. The tile map uses area for lines and one sequential color for complexity, in four steps for whole files. A hatch marks "Unavailable". Arrow keys move between tiles, and each point on the trend can take focus and shows its value. Missing or incompatible values leave a gap. Choosing a language filters everything on the screen.

### History

Three views: commits, compare, and the files that change most. Index a commit from the list, then compare two. Show cautions before the changes. When two scans cannot be compared, say so and show no differences. Categories without changes are named in one line. Before and after links open each commit's own bytes.

### Notes, ML Lab and Settings

Notes keep a question, findings and open questions with exact source from one snapshot. A check shows whether each source still reads the same. Links between notes are the person's own and say nothing about the code. ML Lab compares each model with the simple ranking and warns when it does worse. Settings holds the theme, spacing, scan limits, GitHub connection and saved results.

## Interaction and appearance

- Support Tab navigation, visible focus, arrow keys in trees, Enter to open and Escape to dismiss. Return focus to the invoking control after closing a dialog. When a source action opens another view, focus its heading. The skip link moves past the workspace navigation. Announce search results and job transitions without reading every progress event.
- Keep the side menu, resizable panels and the status bar on every screen. Paginate large results. Display diagnostics and source as plain text.
- Keep contrast and interaction states readable in both supported themes, including focus, selection and disabled states. See the [quiet editor style](#quiet-editor-style).
- Wrap navigation and allow the workspace to scroll in short viewports so text scaling leaves space for search and source. Pair every status color with text or an icon.

### Quiet editor style

The desktop app uses one style on every screen, dialog and state. The owner chose it on 2026-12-25 to replace pink claymorphism. The reasons are in the [design decisions](design/DECISIONS.md).

- **Source and evidence stand out.** The code and the main content sit on the brightest sheet. Menus and side panels are one step quieter. Surfaces are flat. Only things that float, such as dialogs and menus, have a shadow.
- **One accent.** Cobalt marks the main action, links, focus and selection. Each screen has at most one filled button. Actions that delete are red and say what they delete.
- **One place for color.** `src/theme.css` holds every color with a light and a dark value, including charts. Text reaches 4.5:1. Field borders, focus and marks reach 3:1.
- **One color per language** everywhere, whatever the order or filter. A hatch means "Unavailable" and is never used for a number.
- **Words for evidence.** Observed, derived, inferred, predicted and unresolved results are always named. Color and icons only help.
- **Motion.** After a selection, the source range lights up once and settles. Dialogs and menus rise a few pixels. Nothing else moves by itself, and reduced motion turns both off.
- **Touch.** With a touch pointer, buttons, fields and rows are at least 44 px high.
- **Type.** Source Sans 3 for the interface and Cascadia Mono for code, both bundled. Sizes use `rem`, so they follow the Windows text size. Settings has a compact and a roomier density.

## Views by milestone

| View | Required actions | Gate |
|---|---|---|
| Overview | See source scope, snapshot/hash, index age, scan status, counters, coverage, important observed findings | M1, expand M2 |
| Explorer | Browse tree, filter/search, jump to file and symbol, inspect byte-accurate source | M1 |
| Settings | Exclude paths, choose scan limits, remove local caches, inspect capabilities | M1 |
| Architecture | Pan/zoom, select, expand neighbors, group by package/module, filter typed and inferred edges, inspect evidence | M2 |
| Findings | Sort/filter findings, evidence links, metric definitions, hide with reason, compare later | M2–M3 |
| Explorer: what depends on this | Select target, direct/transitive dependents and paths, optional bounded ranks | M4–M5 |
| History | Commit selector, churn/hotspots, co-change, graph diff and coverage deltas | M4 |
| ML Lab | Feature schema, train/import/cancel, metrics, artifact cards, prediction rationale and unavailable states | M5–M6 |
| Evidence Assistant | Evidence search and deterministic summaries. Optional local LLM or explicit approved hosted fallback, cited claims and abstention | M6 |

Use real data from the engine. Do not add decorative placeholder charts, invented health percentages, fake graphs or mock predictions. A health index, if added, is a documented configurable composite with its inputs visible and not a measure of intrinsic code quality.

Test the full M1 flow with the keyboard alone, including cancellation and reopening. Resize the window and increase text size with a long path selected. Confirm the selected symbol, source and inspector still agree.
