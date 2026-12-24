# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

StratiGraph is a Windows desktop app. Its interface is a web page inside a Tauri window, so web design guidance applies.

## Users

The developer comes first: someone tracing a symbol through unfamiliar code before changing it, often for hours, beside an editor. Maintainers watch structure and change over time. Team reviewers decide which files need a closer look. Researchers compare metrics and models. Students learn how a repository is built. There are no accounts or roles.

## Product Purpose

Help people find a symbol, read its exact source, see what depends on it, and trust the evidence. Success means doing that quickly, without wondering whether the result is current or complete.

## Positioning

Every result links to an exact place in a specific scan of the code, and says how certain it is. Everything works offline, and the analyzed project is never changed or run.

## Operating Context

People open a local folder or follow a GitHub branch, scan it, then move between search, source, dependencies, history and notes. A scan is saved as a numbered snapshot. The window opens at 1190 × 780, can shrink to 760 × 520, and large Windows text makes the usable space smaller still.

## Capabilities and Constraints

- Rust files get resolved calls and imports. Python, JavaScript and TypeScript are read for syntax only.
- Dependents are traced per file, not per symbol. Resolved references are per symbol.
- The interface talks to the engine through one command. Outside fonts, images and scripts are blocked.
- The app runs on Windows only. Phone and tablet layouts are designed for a possible future version.
- An optional Gemini answer needs approval of the exact text that will be sent.

## Brand Commitments

The name StratiGraph stays. The logo is three stacked layers with the middle one shifted, and it is also the app icon.

## Evidence on Hand

Real results come from scanning a clone of this repository. There are no testimonials, usage numbers or customers, and none should be invented.

## Product Principles

1. Source and evidence lead. Everything else stays quiet.
2. Say what is known, how it is known, and what is missing.
3. Keep the person's place when they move between views.
4. Show the answer before asking for settings.

## Accessibility & Inclusion

WCAG 2.2 AA in both themes, full keyboard use, no meaning by color alone, reduced motion, and Windows high-contrast mode.
