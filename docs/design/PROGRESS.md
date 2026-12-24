# Redesign progress

[StratiGraph](../../README.md) / [Decisions](DECISIONS.md) / [Screens](SCREENS.md) / [Charts](CHARTS.md)

## Current stage

Study and previews. No app code has changed.

## Branches

| Branch | State |
|---|---|
| `design_prototype` | Final branch, created from `main` at `afa5fc7`. Holds the design documents only. Not pushed |

## Next step

Finish the review and the four previews, then stop so the owner can pick a direction.

## Run the test app

The full steps are in section 2 of the [redesign prompt](REDESIGN_PROMPT.md#2-run-the-real-app-safely). In short, build with the `app.stratigraph.design` identifier and a separate `CARGO_TARGET_DIR`, then pass a throwaway project as the first argument. Never start the normal app for design work.
