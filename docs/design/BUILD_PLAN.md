# Build plan

[StratiGraph](../../README.md) / [Decisions](DECISIONS.md) / [Screens](SCREENS.md) / [Charts](CHARTS.md) / [Progress](PROGRESS.md)

**Status: approved by the owner and built on 2026-12-25.** [Progress](PROGRESS.md) has the results.

Direction: A, Quiet editor, with the "used by, this file, uses" view from D as a second map mode.

## Branches, in order

Each branch starts from the latest `design_prototype`, passes the checks below, and is merged back with `--no-ff` before the next one starts.

| # | Branch | What changes |
|---|---|---|
| 1 | `design/foundation` | All colors in one shared file with a light and dark value. Bundled fonts, `rem` text sizes, spacing, and compact and roomier density. Shared buttons, fields, tables, tabs, dialogs, status words and messages. One fixed color per language. Plain error messages with the original text under "Details". The documents that require pink claymorphism get the new style |
| 2 | `design/shell` | Grouped side menu, project menu, status bar, Welcome, new logo and app icon, command palette, scan progress and failure messages. Each screen keeps its filters and place when you leave it |
| 3 | `design/explorer` | Results, source and dependents on one screen. Impact moves in here with all its options. Resizable panels that also work by keyboard. The source viewer and the two source dialogs |
| 4 | `design/graph` | Architecture as a named map from left to right, plus the focus view, with the inspector beside both. Files without links go in a list. Findings grouped by rule, with unresolved references separate from real problems |
| 5 | `design/overview` | Overview and Metrics, with every chart form listed in [Charts](CHARTS.md) for those screens |
| 6 | `design/wiki` | Guide, Reference, Types, Sequence, Walkthrough with its export preview, and Ask the wiki |
| 7 | `design/history` | Comparing revisions, local history, and what cannot be compared |
| 8 | `design/notes-and-lab` | Notes with its dialogs and note links, ML Lab, and Settings with the density choice |
| 9 | `design/polish` | Every state on every screen, 320 px and large text, phone and tablet layouts, motion, illustrations, a second accessibility review, code cleanup, final documents and the completion record |

## Names and places that change

| Today | New |
|---|---|
| Impact | "What depends on this" inside Explorer. It starts by itself for the selected file. Snapshot, depth and result limits stay under "Trace options". Historical co-change and the model ranking stay in their own labeled sections |
| Analysis | Findings |
| Evolution | History |
| Investigations | Notes |
| Open folder, Open GitHub | Project menu, and still on Welcome |
| Refresh and Rescan | Both stay. One is the main button and the other is in the menu beside it, with a line saying how they differ |
| Graph timing on Overview | A closed "Diagnostics" section on the same screen |

No feature, calculation, limit or engine command is removed.

## Rules for the risky parts

- **Engine:** no engine or command change is planned. If one turns out to be needed, stop and ask first.
- **Gemini:** the review step keeps showing the destination and exact payload. Send stays a separate button, is never the default for Enter, and is not in the command palette.
- **Command palette:** opens screens, symbols and files, and starts a scan. It cannot delete anything or send anything.
- **Map:** keeps today's file and link limits and says what is left out. Loops between files are drawn, not hidden. If `d3-force` is no longer used, it is removed. No package is added.
- **Source viewer:** still draws only visible lines, with the 23 px line height kept the same in `main.tsx` and `style.css`. Changed source is never highlighted.

## Fonts to approve

Nothing has been downloaded. The previews used fonts already on Windows, so the interface text will look slightly different from them.

| Font | Use | Source | License | Size |
|---|---|---|---|---|
| Source Sans 3, upright, variable, WOFF2 | Interface text | [Adobe on GitHub](https://github.com/adobe-fonts/source-sans/tree/release/WOFF2/VF) | [SIL OFL 1.1](https://github.com/adobe-fonts/source-sans/blob/release/LICENSE.md) | About 170 kB |
| Cascadia Mono, upright, variable, TTF | Code | [Google Fonts on GitHub](https://github.com/google/fonts/tree/main/ofl/cascadiamono) | [SIL OFL 1.1](https://github.com/google/fonts/blob/main/ofl/cascadiamono/OFL.txt) | About 704 kB |

The license texts are bundled with them. Characters neither font covers, such as Japanese file names, use the Windows fonts.

## Checks

- **Every branch:** `npm.cmd test`, `npm.cmd run build` and `git diff --check`. Then every changed screen in the isolated test app, in both themes, at 1190 × 780, 760 × 520, 1440 × 900, 1920 × 1080, 320 px wide and about 373 × 255.
- **At the end:** the same again on the final branch, the six flows in section 10 of the [redesign prompt](REDESIGN_PROMPT.md#10-testing) by mouse and then by keyboard, the four Rust checks, and the build size before and after.
- **Cannot be checked here:** native file pickers, and real phones or tablets.

Topic branches and `design_prototype` are pushed once, at the end. Merging into `main` needs a separate yes.
