# Redesign progress

[StratiGraph](../../README.md) / [Decisions](DECISIONS.md) / [Screens](SCREENS.md) / [Charts](CHARTS.md) / [Build plan](BUILD_PLAN.md)

## Current stage

Direction chosen, build plan waiting for approval. No app code has changed.

## Branches

| Branch | State |
|---|---|
| `design_prototype` | Final branch, created from `main` at `afa5fc7`. Holds the design documents only. Not pushed |

## Next step

The owner chose direction A with the focus view from D. The [build plan](BUILD_PLAN.md) covers every item in [Screens](SCREENS.md) and waits for approval. No app code changes before that. After approval, start with `design/foundation`.

## Preview checks

The previews use results from a test scan of this repository. They stay outside git. Checked on 2026-12-25 in headless Edge, in both themes:

| Check | Result |
|---|---|
| Layout at 1190 × 780, 760 × 520, 820 × 1180 and 390 × 844 | No clipped controls. Buttons are at least 24 px, or 43 px at phone width |
| Contrast of theme colors | Text at least 4.70:1. Field borders at least 3.20:1 |
| Language colors on each panel color | No failures. Green is 2.88:1 and 2.95:1 on the light panels of C and D, so it needs its visible labels |
| Clicking every control | 571 clicks, no blank screen and no script error |

Phone and tablet views are emulated. The keyboard, a screen reader and Windows scaling have not been tested on the previews. The fonts are ones already installed on Windows, so the bundled open-license fonts still have to be chosen and approved.

## Run the test app

The full steps are in section 2 of the [redesign prompt](REDESIGN_PROMPT.md#2-run-the-real-app-safely). In short, build with the `app.stratigraph.design` identifier and a separate `CARGO_TARGET_DIR`, then pass a throwaway project as the first argument. Never start the normal app for design work.
