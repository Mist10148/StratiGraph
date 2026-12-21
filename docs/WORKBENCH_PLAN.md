# Repository workbench plan

[Requirements](../PRD.md) · [Roadmap](ROADMAP.md#repository-workbench) · [Desktop interface](UI_UX.md#planned-repository-workbench) · [Technical design](ARCHITECTURE.md#planned-workbench-projections) · [Tasks](../tasks/phase_tasks.md#repository-workbench)

This plan helps developers learn an unfamiliar repository, understand what changed, and decide what deserves a closer look. A local Windows desktop workspace will connect the repository guide, symbol search, architecture, history, and measurements through source evidence.

The workbench connects the generated wiki, file and symbol search, bounded static call paths, dependency views, impact analysis, and Git comparisons. The [Windows verification record](WORKBENCH_RESULTS.md) describes the implemented views and open acceptance checks. The first walkthrough targets supported Rust code. See [current coverage](CAPABILITIES.md) and the [desktop verification record](../tasks/phase_tasks.md#desktop-wiki-windows-verification).

## Product research and design direction

The [visual references brief](https://chatgpt.com/space/page_aa12feaa28f48191b914ce9c6cab0da5) collects product screenshots for design review.

| Reference | Pattern in the product | Proposed StratiGraph behavior |
|---|---|---|
| Google Code Wiki | A repository guide with source links, architecture, class and sequence diagrams, and contextual Q&A. [Product announcement](https://developers.googleblog.com/introducing-code-wiki-accelerating-your-code-understanding/) | Start with a repository overview and module guides. Link to indexed symbols and types. Offer a static sequence view for supported calls and show coverage beside the guide. |
| Devin DeepWiki | Architecture maps, symbol docs, and cross-file Codemaps for answering how a feature works. [DeepWiki guide](https://learndevin.com/course/cloud-101/lesson/r-deepwiki) | Start a walkthrough from a Rust symbol. Selecting a step shows the call site, target, and source. Keep the outline, map, and source selection in sync. |
| GitDiagram | Architecture components link back to source. Short narrated videos explain the project and how its parts fit. [Product overview](https://gitdiagram.com/about) · [Video examples](https://gitdiagram.com/videos) | Use a clickable module map with progressive expansion. Later, use the same walkthrough steps for a shareable explainer and optional narration. |
| SciTools Understand | Directional dependency and call views, side-by-side incoming and outgoing relationships, revision comparisons, and metrics treemaps. [Dependency views](https://documentation.scitools.com/graphs/Dependencies.html) · [Metrics and graphs](https://scitools.com/features) | Offer inbound, outbound, and combined graph modes anchored on the selection. Show added and removed relationships in a compare view. Make metric size and color encodings explicit. |
| CodeScene | Interactive hotspots, change coupling, and trends for configured architectural components. [Hotspot guide](https://docs.enterprise.codescene.io/latest/guides/technical/hotspots.html) · [Coupling views](https://helpcenter.codescene.com/help/articles/1844075-how-to-assess-coupling-health-in-codescene) · [Component trends](https://helpcenter.codescene.com/articles/8550993-how-do-i-see-code-health-for-a-specific-folder) | Use folder or module scope, a visible Git window, and drill-down from ranked files to measurements and commits. Show raw inputs and keep co-change separate from static dependencies. |
| Sourcegraph | Scope-aware search, definition and reference navigation, and charts derived from indexed code. [Code Search](https://sourcegraph.com/docs/code-search) · [Code Navigation](https://sourcegraph.com/docs/code-navigation) · [Code Insights](https://sourcegraph.com/docs/code-insights) | Add visible path, symbol kind, and language filters within the selected repository and snapshot. Distinguish text matches from resolved references. Let a chart selection open the files or revision that contributed to it. |
| Obsidian | Local notes with links, backlinks, and a graph focused on the current note. [Obsidian](https://obsidian.md/) · [Backlinks](https://obsidian.md/help/plugins/backlinks) · [Graph view](https://obsidian.md/help/plugins/graph) | Let users link saved investigations and discover which other notes refer to the same investigation or evidence. Keep user-authored links distinct from the analyzer’s dependency graph. |

Use the product references for workflows and information hierarchy. Apply StratiGraph’s own pink claymorphism design across desktop views, including settings, dialogs, and feedback states. The [desktop interface guide](UI_UX.md#pink-claymorphism) defines the shared palette and interaction states. The [visual references brief](https://chatgpt.com/space/page_aa12feaa28f48191b914ce9c6cab0da5) contains the Investigations mockup.

## Delivery order

| Order | Outcome | Why it comes here |
|---|---|---|
| 1 | Shared workspace context and a Rust entry-point walkthrough | Tests the core experience with indexed declarations, bounded call paths, and existing source inspection. |
| 2 | Revision change stories | Reuses existing Git comparisons and impact paths to explain what changed and where to review. |
| 3 | Metrics dashboard and visual hotspots | Gives maintainers a way to move from a trend or large tile to the files and evidence behind it. |
| 4 | Saved investigations and recaps | Preserves what a user learned across sessions after the underlying evidence navigation is stable. |
| 5 | Shareable explainers and optional narration | Reuses the same reviewed walkthrough data and evidence links. Format and narration engine remain open. |

## First walkthrough

Open an indexed Rust entry point from Explorer or the Wiki, then select **Walkthrough**. The workspace opens the first step with the indexed call site and resolved target. Selecting another step updates the focused graph node and source preview. When the path reaches a branch, unresolved call, cycle, unsupported construct, or limit, show the stop reason and offer to open the last available evidence or continue exploring in Architecture.

Verify the path on a labeled fixture that includes a resolved cross-file call and a stop case. On a second indexed repository, compare the walkthrough with ordinary Wiki and graph browsing using the same questions. Record answer accuracy, time to find the cited source, navigation steps, and any confusion between static paths and runtime behavior. The [phase checklist](../tasks/phase_tasks.md#repository-workbench) defines the Windows acceptance work.

## Boundaries and open decisions

- The repository scope and snapshot stay visible in every view. The core works locally with read-only analysis and no provider credentials. Workspace navigation, charts, summaries, and exports preserve the existing [evidence rules](ARCHITECTURE.md#identity-and-evidence) and [privacy controls](PRIVACY.md).
- Runtime tracing, product usage telemetry, and an organization-wide search index are outside this workbench plan. Structural and Git statistics are in scope.
- Keep local scan diagnostics, runtime observability, and product usage analytics as visual references. Revisit telemetry scope before scheduling implementation.
- Validate default graph density and pane sizes during desktop usability checks. The local walkthrough export uses plain text with the selected path, indexed source coordinates, and coverage. Choose a narration approach after reviewing the walkthrough on real code.
