---
name: StratiGraph
description: Quiet editor. Flat, cool gray surfaces and one cobalt accent, so source and evidence lead
colors:
  bg-light: "#f1f3f5"
  surface-light: "#f8f9fa"
  raised-light: "#ffffff"
  border-light: "#7f8993"
  text-light: "#1d2329"
  sub-light: "#5a646e"
  accent-light: "#2456c4"
  soft-light: "#dfe9fb"
  green-light: "#1c7044"
  warn-light: "#8a5200"
  danger-light: "#b3261e"
  bg-dark: "#15181b"
  surface-dark: "#1b1f23"
  raised-dark: "#1f2428"
  border-dark: "#747f89"
  text-dark: "#e3e7ea"
  sub-dark: "#9ea8b1"
  accent-dark: "#8ab0ff"
  soft-dark: "#253a5f"
  green-dark: "#74cb98"
  warn-dark: "#e9b25c"
  danger-dark: "#ff9a90"
typography:
  headline:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "1.6rem"
    lineHeight: 1.2
  title:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 600
  body:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.45
  small:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "0.9rem"
  code:
    fontFamily: "Cascadia Mono, Consolas, monospace"
    fontSize: "0.93rem"
    lineHeight: "23px"
  chart-label:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "11px"
  map-label:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "13px"
rounded:
  mark: "2px"
  control: "4px"
  menu: "6px"
  dialog: "8px"
components:
  button-primary:
    backgroundColor: "{colors.accent-light}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
---

# Design System: StratiGraph

## Overview

A calm reading tool for someone who has code open for hours. The code and main content sit on the brightest sheet, menus and side panels one step quieter. The rules are in the [interface guide](docs/UI_UX.md#quiet-editor-style) and the reasons in the [design decisions](docs/design/DECISIONS.md).

## Colors

Every color is a variable in `src/theme.css` with a light and a dark value. Cobalt marks the main action, links, focus and selection. Green means observed or resolved, amber means uncertain or limited, red means failed or deletes something. Each language has one fixed color. Complexity uses one blue scale. A hatch means "Unavailable".

## Typography

Source Sans 3 for the interface and Cascadia Mono for code, both bundled. One base size, a smaller size for details, and two heading sizes, all in `rem`. SVG charts and the map use pixel sizes inside their own drawing area.

## Layout

A grouped side menu, a header with project, search and scan, the screen, then a status bar. The menu becomes icons below 1000 px and a bottom bar below 600 px. Explorer, Wiki and Notes share one three-panel layout that turns into tabs. Settings has compact and roomier spacing. Touch pointers get 44 px targets.

## Elevation & Depth

Flat surfaces divided by hairlines. Only dialogs and menus have a shadow.

## Shapes

4 px on controls, 6 px on menus, 8 px on dialogs, 2 px on small chart marks.

## Components

Buttons (`primary`, plain, `quiet`, `icon`, `link`, `danger`), segmented choices, fields, tables with bars in cells, closed sections (`fold`), evidence words (`Known`), cautions, problems and empty states in `src/ui.tsx`.

## Do's and Don'ts

### Do:

- **Do** say how a result is known in words. Color and icons only help.
- **Do** put the answer first and settings behind a closed section.
- **Do** keep `LINE` in `src/source.tsx` equal to the 23 px line height in `src/source.css`.

### Don't:

- **Don't** use more than one filled button on a screen.
- **Don't** draw a missing value as zero.
- **Don't** put panels inside cards, or add color that carries no meaning.
