# Design decisions

[StratiGraph](../../README.md) / [Desktop interface](../UI_UX.md) / [Progress](PROGRESS.md)

What was decided for the redesign, why, and by whom. "Owner" means the project owner said it. "Designer" means it was chosen during the design work and can be changed.

## Owner decisions

All answered on 2026-12-25.

| ID | Decision | Reason or note |
|---|---|---|
| O1 | The main goal is an app that is easier to use | A better look should serve that goal |
| O2 | The developer tracing a symbol comes first | This matches the main flow: find, read, see what depends on it, trust the evidence |
| O3 | Explorer, Architecture, Overview and Wiki get the most design time. No screen is off limits | Every other screen still gets the new design |
| O4 | Design phone and tablet layouts too, not only small windows | For a possible future version. The app still runs only on Windows |
| O5 | Replace pink claymorphism | |
| O6 | Go for a completely new look | |
| O7 | Explore four moods: quiet editor, printed reference, precise instrument, soft and warm | |
| O8 | Keep the name StratiGraph. Propose a new logo and app icon | |
| O9 | Keep the graph with its inspector beside it | Architecture |
| O10 | Avoid the generic AI look, marketing dashboards, cluttered old IDEs and toy-like shapes | |
| O11 | Compact by default, with a roomier option in Settings | |
| O12 | Include bundled fonts, a command palette, resizable panels, and motion with illustrations | Both themes stay |
| O13 | Navigation may be regrouped. Screens may be merged or renamed | Every feature stays |
| O14 | Steps and page layouts may change | The Gemini approval step stays as strict as it is |
| O15 | Ask before each engine or command change | |
| O16 | Four kinds of numbers matter: dependents, scan coverage, size and complexity, change over time | |
| O17 | The stage plan was approved: study, previews, then stop for a choice | A separate branch plan needs its own approval |
| O18 | Build direction A, Quiet editor, and add the focus view from D as a second map mode | Chosen from the four previews |
| O19 | The build plan and both font downloads were approved | |

## Designer decisions

| ID | Decision | Reason |
|---|---|---|
| D1 | Make four previews, not three | Four moods were chosen in O7 |
| D2 | Give "soft and warm" a new palette, not the old pink | O5 replaces pink. O10 rules out toy-like shapes |
| D3 | Put dependents and coverage in the main flow. Put size and history where they help a decision | All four kinds were chosen in O16, and giving them equal weight would hide the first question |
| D4 | Use the branch name `design_prototype` | The default in the redesign prompt |
| D5 | Add no packages. Build the palette, panels and motion in the existing React and CSS | The prompt assumes no new packages |
| D6 | Check phone and tablet at emulated sizes with 44 px targets | There is no phone or tablet build |
| D7 | Use a left-to-right map with named files, and keep the force layout only if something still needs it | Names and direction are readable at a glance |
| D8 | Propose Source Sans 3 and Cascadia Mono as the bundled fonts | Both are open license. Cascadia Mono is the code font shown in preview A. Approved in O19 |
| D9 | Explorer, Wiki and Notes share one three-panel layout | What is learned on one screen works on the others |
| D10 | Leave a file's links to itself off the map and out of its counts | They are not dependencies between files and hid the real ones |
| D11 | Set the complexity steps to 0 to 9, 10 to 24, 25 to 49, and 50 or more | The old steps suited functions. Nearly every whole file fell in the top one |
| D12 | One highlight after a selection is the only motion that starts by itself | It shows where the selection landed |
| D13 | Merge the note recap into the note and its source list | The recap repeated the same text. Its source check stays |
| D14 | Remove `d3-force` | Nothing uses the force layout any more |

## Research

Read on 2026-12-25. These are lessons about solving a problem, not looks to copy.

| Source | What it says | What it means here |
|---|---|---|
| [Sourcetrail documentation](https://github.com/CoatiSoftware/Sourcetrail/blob/master/DOCUMENTATION.md) (archived project, read in part) | The graph centers on the active symbol with its incoming and outgoing links. Choosing a node updates every view. Choosing an edge shows its line in the code. Bundled edges show a count | One selection drives the list, source and dependents together. Each link leads to its exact line. Show the count on shared links |
| [Windows navigation view](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/navigationview) | A left pane suits 5 to 10 equal destinations, a top bar 5 or fewer. Full labels at 1008 px and wider, icons from 641 to 1007 px, a menu button at 640 px and below | Eleven tabs are too many for a top bar. Group them, and use similar steps for narrow windows |
| [Dev tool layout rule](https://evilmartians.com/chronicles/devtool-layout-rule) | What is above controls what is below. What is on the left controls what is on the right | Navigation, then results, then source, then dependents, from left to right |
| [Dev tool UI patterns](https://evilmartians.com/chronicles/keep-it-together-5-essential-design-patterns-for-dev-tool-uis) | The active tab needs more than color. Do not cut off labels or values in property lists. Keep table headers visible | Mark selection with shape and weight. Shorten paths from the front so the file name stays readable |
| [Sourcegraph code navigation](https://sourcegraph.com/docs/code-navigation) | Precise results and text matches are different things. No precise result does not prove a symbol is unused | Keep "Exact definition", "Name match" and "Resolved reference" as visible words. "No dependents found" must mention unresolved references |
| [CodeScene hotspots](https://docs.enterprise.codescene.io/latest/guides/technical/hotspots.html) | Choosing an item on the map opens a side panel with ways into code and trends | A tile in Metrics should lead straight to its source and dependents |
| [Target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html), [focus not hidden](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) | Targets are at least 24 by 24 px or well spaced. Every drag needs a no-drag way. Focus must not be fully covered | Resizable panels need a keyboard and a click alternative. Graph panning needs buttons as well as dragging |
| [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow), [status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) | No two-way scrolling at 320 px, except for things like maps and data tables. Status changes are announced without moving focus | Code, graphs and tables may scroll in their own area. Keep the live regions the app already has |

The SciTools dependency page refused access, so nothing was taken from it.
