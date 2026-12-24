---
name: StratiGraph
description: The style in use before the redesign, pink claymorphism
colors:
  bg-light: "#fff5f7"
  surface-light: "#fce8f0"
  raised-light: "#fff2f7"
  border-light: "#dfadbf"
  text-light: "#312239"
  sub-light: "#634759"
  accent-light: "#982151"
  soft-light: "#fbd2e1"
  action-light: "#af225d"
  bg-dark: "#211521"
  surface-dark: "#2e1e30"
  raised-dark: "#3a2639"
  border-dark: "#64435b"
  text-dark: "#fff1f7"
  sub-dark: "#d7b8cc"
  accent-dark: "#ff9bcc"
  soft-dark: "#543047"
  action-dark: "#b82867"
typography:
  headline:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "32px"
    lineHeight: 1.2
    letterSpacing: "-1px"
  title:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
  body:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "87.5%"
    lineHeight: 1.45
  code:
    fontFamily: "Consolas, monospace"
    fontSize: "1rem"
    lineHeight: "23px"
rounded:
  clay: "12px"
components:
  button-primary:
    backgroundColor: "{colors.action-light}"
    textColor: "#ffffff"
    rounded: "{rounded.clay}"
    padding: "7px 11px"
---

# Design System: StratiGraph

> This records the style being replaced. The owner chose a completely new look on 2026-12-25, see [design decisions](docs/design/DECISIONS.md). Do not extend this style. This file is rewritten once a direction is built.

## Overview

Pink claymorphism: blush and plum surfaces, soft raised shapes, rose shadows and one pink accent used for almost everything. The official rules are in the [interface guide](docs/UI_UX.md#pink-claymorphism).

## Colors

Colors are CSS variables in `src/style.css`, dark by default with a `.light` class. Pink marks selection, links, icons, charts and main buttons alike. Field borders reach 1.65:1 to 2.09:1 against their backgrounds, below the 3:1 target. Chart and heat colors are separate fixed values in `src/charts.css` and `src/metrics.css`, the same in both themes.

## Typography

Segoe UI for the interface and Consolas for code. Many sizes between 11 and 13 px are written by hand. Disclosure labels use the code font.

## Layout

A header row, a wrapping row of eleven tabs, the screen, then a status bar. Breakpoints sit at 580, 670, 690, 900, 930, 950, 980, 1080, 1090 and 1200 px.

## Elevation & Depth

An inset top highlight on every control, and a soft rose shadow on cards and main buttons.

## Shapes

A 12 px radius on nearly everything, with a few 7 and 8 px exceptions.

## Components

Buttons, fields, cards (`article`, `.evidence-group`, `.note-card`), tabs, native dialogs, disclosures and plain tables. Disabled buttons use a dashed border.

## Do's and Don'ts

### Do:

- **Do** keep the skip link, focus moves, focus return, live announcements and high-contrast support.
- **Do** keep the fixed 23 px code line height in sync between `src/main.tsx` and `src/style.css`.

### Don't:

- **Don't** carry the pink, the clay shadows or the shared 12 px radius into the new design.
