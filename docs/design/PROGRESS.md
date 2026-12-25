# Redesign progress

[StratiGraph](../../README.md) / [Decisions](DECISIONS.md) / [Screens](SCREENS.md) / [Charts](CHARTS.md) / [Build plan](BUILD_PLAN.md)

## Current stage

Built, checked and merged into `main` on 2026-12-25 (`de46cc2`). GitHub's build of that commit passed.

## Branches

Each one was tested and merged into `design_prototype` with `--no-ff`, in this order.

| Branch | What it brought |
|---|---|
| `design/foundation` | Colors, fonts, spacing, shared controls and plain error messages |
| `design/shell` | Side menu, header, status bar, command palette, logo |
| `design/explorer` | Results, source and dependents on one screen |
| `design/graph` | The map, the view around one file, and Findings |
| `design/overview` | Overview and Metrics |
| `design/wiki` | The five wiki pages and Ask the wiki |
| `design/history` | Commits, comparison, most changed files |
| `design/notes-and-lab` | Notes, ML Lab, Settings |
| `design/polish` | Touch sizes, motion, illustration, high contrast, documents |
| `design/last-fixes`, `design/menu-focus`, `design/reader-header` | Problems found by the final checks |

## Final checks

The [completion record](../../tasks/phase_tasks.md#interface-redesign) lists commands, results and what could not be checked.

## Run the test app

The full steps are in section 2 of the [redesign prompt](REDESIGN_PROMPT.md#2-run-the-real-app-safely). In short, build with the `app.stratigraph.design` identifier and a separate `CARGO_TARGET_DIR`, then pass a throwaway project as the first argument. Never start the normal app for design work.
