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

## M2 structural views

Architecture opens a repository graph of individual indexed files, including disconnected components and isolated files. A selection from Explorer or Wiki opens its inspector when the file is in view. Search by path to bring a file into a limited view. The legend shows visible and filtered totals. The graph shows up to 80 files and 150 resolved reference sites, with multiple sites between the same files sharing a curve.

Choose **All matching results** to page through files or resolved sites in the repository scope. File rows open Explorer. Link rows open the cited source span. Pages contain up to 25 rows and use the current filters and snapshot. Use **In the graph** for keyboard selection on the visible map. **Clear filters** recovers from an empty graph and returns focus to the path filter.

Select **Neighborhood** to center on a file and filter by direction. **Expand** adds a traversal level up to five, and **Repository graph** returns to the broad view. Path, estimated package, and link type apply to both modes. Drag or focus the map and use arrow keys to pan. Ctrl + scroll zooms at the pointer. Press `+` or `-` to zoom and `0` or **Fit** to bring the visible graph into view. The file and relationship list supports keyboard selection.

Parallel links share a curve. Select it repeatedly to cycle through sites, or use Up and Down on the relationship list. Tab to evidence and press Enter. Escape closes the source dialog. Analysis pages ten findings at a time with ten witness steps per group. Derived and unresolved are evidence statuses. A suppression follows the same finding across refreshes while the rule and evidence still match. Review hidden findings with Include suppressed.

## M3 refresh

Refresh rechecks the entire tree. Rescan also reparses every file. Overview shows reused parses, changes, possible renames, fallback reasons and language totals. Review partial syntax coverage before using the graph. Unavailable measurements display N/A. Filter Analysis by inferred status to find similar Rust files. Both span links open the hash-checked source dialog.

## Interaction and appearance

### Explorer and repository wiki

Source syntax colors are shared by Explorer and evidence dialogs. Keywords, comments, literals and declarations use the active theme. A distinct outline preserves the selected evidence range. Above the viewer, keep the path and file actions together. The viewer remains read-only and falls back to plain text for unsupported or large files.

The Wiki opens after indexing. Its directory list and file actions lead to references, type cards and static call paths, with direct access to Architecture. The guide identifies its snapshot and shows index coverage and update state. Source links open the same read-only evidence dialog. Tracked GitHub pages also link to an exact revision in the browser. The Q&A panel retains local evidence when a Gemini request fails or is discarded.

### Impact and Evolution

In Impact, select the working snapshot or an indexed revision, enter a provider path and set the depth and result limits. Explorer can fill the provider path from a file selection. Expand direct or transitive consumers to open each source site. Historical co-change has separate commit evidence and a visible denominator. Display snapshot, unresolved coverage and truncation alongside the query result.

Evolution shows a first-parent timeline with exclusions, commit changes and churn. Choose a history anchor by commit ID or HEAD. Expand a commit and transfer its ID into the revision index field. Select two indexed snapshots to see coverage and architecture drift. Open base and head links with the corresponding revision's bytes. Index jobs use the shared footer, including cancellation. On narrow windows the comparison and history panels stack. Tab and Enter operate inputs and disclosures, and Escape closes a source dialog.

- Support Tab navigation, visible focus, arrow keys in trees, Enter to open and Escape to dismiss. Return focus to the invoking control after closing a dialog. When a source action opens another view, focus its heading. The skip link moves past the workspace navigation. Announce search results and job transitions without reading every progress event.
- Use a compact navigation rail, resizable panes and a persistent status strip. Paginate large results. Display diagnostics and source as plain text.
- Keep contrast and interaction states readable in both supported themes, including focus, selection and disabled states. The planned workbench applies the shared [pink claymorphism design](#pink-claymorphism).
- Use Inter or a system sans serif for controls and a monospace face for code. Wrap navigation and allow the workspace to scroll in short viewports so text scaling leaves space for search and source. Pair every status color with text or an icon.

## Planned repository workbench

See the [workbench plan](WORKBENCH_PLAN.md) for references and delivery order. The workspace combines the existing views around a shared repository, snapshot, and selected file or symbol.

```text
Repository · snapshot · freshness                 Search this snapshot
───────────────────┬────────────────────────────┬────────────────────────
Browse             │ Walkthrough                │ Evidence
Repository guide   │ scan → index → publish     │ Selected call site
Directory tree     │ Steps and focused map      │ Source and related links
───────────────────┴────────────────────────────┴────────────────────────
Index status · coverage · cancellation when available
```

| Region | Proposed behavior |
|---|---|
| Top bar | Show repository, snapshot or pinned revision, freshness, and search. Filter results by path, symbol kind, or language and label resolved references and text matches. |
| Navigation pane | Show the repo guide, directory/module tree, and available walkthroughs. Keep a breadcrumb for drilling down and returning to a prior scope. |
| Main pane | Show the guide, source walkthrough, architecture graph, revision comparison, or metrics. Carry the selected file or symbol into views that support it. |
| Evidence panel | Show the selected source range, relationship direction, measurement details, or revision evidence. Preserve the surrounding context when opening or closing it. |
| Status strip | Show index progress, cancellation, coverage, and stale or missing source. Keep the last complete view available during refresh. |

On narrow windows, stack or collapse the navigation and evidence panes while keeping search, snapshot, and the selected result available. Return focus to the invoking control when an inspector closes. Support keyboard navigation and provide a list or table for every essential graph and chart action.

- **Wiki and walkthrough.** Open a module guide, pick a Rust entry point, and select a step to focus its graph node and source span. Show a readable stop reason at a branch, cycle, unresolved target, unsupported construct, or query limit. Use a separate direction control for incoming and outgoing relationships.
- **Change story.** Show base and head revisions together. Separate changed entities, changed edges, metric deltas, and review paths. Base and head evidence open their respective source. Surface incompatible measures and coverage before showing deltas.
- **Metrics and hotspots.** The language donut filters ranked bars, the table, the treemap, and retained revision trends. Treemap area represents physical lines and color represents approximate complexity. The ranking measure also drives the trend. Incompatible and unavailable values leave gaps. Use the ranked table to select files by keyboard and the revision list to open the source evidence behind trend points.
- **Scan statistics and local performance.** Overview shows the composition of indexed files and counts of scan outcomes by category. Scan categories can have different coverage, so the outcome bars use individual counts. A local performance panel shows recent graph-load round trips and worker layout timings for the selected snapshot in the current session. Its table includes file and link counts, timings, and failures.
- **Investigations and sharing.** Keep saved questions, answers, citations, and open questions under the relevant repository. Show the original snapshot on reopen. Preview a proposed export and its source inclusions before writing. Keep narration optional and expose a readable transcript or captions.

### Pink claymorphism

Use pink claymorphism throughout the planned desktop workbench. Apply it to the app shell, navigation, Wiki, Explorer, Architecture, Analysis, Impact, Evolution, Metrics, Investigations, ML Lab, Settings, and dialogs. Apply the same design to loading, progress, empty, stale, error, and disabled states. Use the [Investigations mockup in the visual references brief](https://chatgpt.com/space/page_aa12feaa28f48191b914ce9c6cab0da5) as the visual anchor.

- Define shared styles for control shape, spacing, surface depth, typography, and focus. Use rounded panels and controls with subtle inset highlights and soft rose shadows. Keep the desktop layout compact enough for code and data.
- Start the light palette with a warm blush background `#FFF5F7`, pale rose panels `#FDE9F2`, raised cards `#FFF2F7`, a saturated pink accent `#E9519A`, and deep plum text `#312239`. Treat these as starting colors. Adjust foregrounds, accents, and focus outlines to meet contrast on their actual surfaces. Adapt the same colors by role in the dark theme.
- Keep source text, graph edges, and chart marks crisp. Give quantitative charts their own readable scales. Distinguish selection, errors, stale evidence, and disabled controls with shape, labels, or icons as well as color.
- In Investigations, use softly raised cards for findings and open questions. Place incoming backlinks, source citations, and a small note graph in the inspector. Keep note links distinct from static code dependencies. Preserve legible paths, snapshot identity, and keyboard focus across the note list, main pane, and inspector.

## Views by milestone

| View | Required actions | Gate |
|---|---|---|
| Overview | See source scope, snapshot/hash, index age, scan status, counters, coverage, important observed findings | M1, expand M2 |
| Explorer | Browse tree, filter/search, jump to file and symbol, inspect byte-accurate source | M1 |
| Settings | Exclude paths, choose scan limits, remove local caches, inspect capabilities | M1 |
| Architecture | Pan/zoom, select, expand neighbors, group by package/module, filter typed and inferred edges, inspect evidence | M2 |
| Analysis | Sort/filter findings, evidence links, metric definitions, suppress with reason, compare later | M2–M3 |
| Impact | Select target, direct/transitive dependents and paths, optional bounded ranks | M4–M5 |
| Evolution | Commit selector, churn/hotspots, co-change, graph diff and coverage deltas | M4 |
| ML Lab | Feature schema, train/import/cancel, metrics, artifact cards, prediction rationale and unavailable states | M5–M6 |
| Evidence Assistant | Evidence search and deterministic summaries. Optional local LLM or explicit approved hosted fallback, cited claims and abstention | M6 |

Use real data from the engine. Do not add decorative placeholder charts, invented health percentages, fake graphs or mock predictions. A health index, if added, is a documented configurable composite with its inputs visible and not a measure of intrinsic code quality.

Test the full M1 flow with the keyboard alone, including cancellation and reopening. Resize the window and increase text size with a long path selected. Confirm the selected symbol, source and inspector still agree.
