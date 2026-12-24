# StratiGraph

StratiGraph is a local desktop workbench for exploring Rust, Python, JavaScript and TypeScript source. Structural resolution and similarity focus on Rust. Index a folder, search for a declaration and inspect its exact source range without running the project.

**Windows preview** · [Workbench verification](docs/WORKBENCH_RESULTS.md) · [History and impact results](docs/M4_RESULTS.md) · [Refresh and language results](docs/M3_RESULTS.md) · [Structural acceptance](docs/M2_RESULTS.md) · [M1 baseline](docs/M1_RESULTS.md) · [Known limits](docs/CAPABILITIES.md)

## Run on Windows

Use Windows 11 x64 with WebView2 Runtime, Visual Studio C++ Build Tools and a Windows SDK. The tested environment had MSVC 14.52, SDK 10.0.26100, stable Rust 1.99.1 for MSVC, Node.js 24.11.1 and npm 11.6.2. Initial dependency installation requires network access or a populated cache.

From a clean checkout, run these commands in PowerShell at the repository root.

```powershell
npm.cmd ci
npm.cmd run tauri dev
```

Close the window before building the standalone executable. The build runs TypeScript checks, bundles React with Vite and compiles the Tauri 2 shell and Rust runtime.

```powershell
npm.cmd run tauri build -- --no-bundle
.\target\release\stratigraph.exe
```

The executable embeds the frontend. It needs no development server, API key or Git repository. The Windows CI workflow saves unsigned desktop and CLI executables under its run artifacts after a successful build.

The unsigned NSIS preview uses the installed WebView2 Runtime or downloads it during installation. If a scan reports a disk I/O error and the drive that holds local application data is full, free space and retry. A previously published snapshot remains available when the replacement fails. [Windows release checks](docs/WORKBENCH_RESULTS.md#windows-release-checks)

## Explore a project

1. Choose **Open folder** and select a local folder containing supported source files. Review the scan limits and excluded names in **Settings**.
2. Select **Start scan**. Overview reports indexed files, declarations, skipped entries and syntax diagnostics.
3. Open **Explorer**. Use Names, Paths, or Resolved references. Search by relative path or qualified name, such as `Store::source` in this repository. Filter by path, language, or declaration kind. Select a result to see its source or exact indexed span.
4. StratiGraph refreshes an indexed local project after changes while it is selected. Use **Refresh** to check immediately or **Rescan** for a full build. Cancelling leaves the previous snapshot searchable. Reopen the same folder after restart to load its index.
5. Select **File graph** from a result or open **Architecture**. Choose a node, adjust direction and link type, then expand. Zoom with Ctrl + scroll or focus the map and press `+` or `-`. Press `0` to reset. Choose **All matching results** to page through files and resolved links beyond the visible graph and open their source evidence.
6. Open **Analysis** to inspect cycle paths and unresolved calls. Filter by path, rule, severity or certainty. Confirm the finding scope and enter a reason to suppress it. Choose **Include suppressed** to restore it. New suppressions expire if the rule or its evidence changes. Review similarity candidates using both file links and the Jaccard score.

7. Open **Impact** or use the button beside a file in Explorer. Choose an indexed snapshot and trace direct and transitive consumers. Expand a path to open its source evidence. Historical co-change has its own list.
8. Open **Evolution** to inspect a bounded Git history and index two commits for comparison. Select the base and head snapshots to review coverage, files, declarations, edges, cycles and metric changes. Historical evidence opens the indexed commit's bytes.

Older indexes preserve search. Rescan after upgrading to create current structural data. The current workbench upgrades indexes to schema 6. Use a schema 6 build after upgrade. Indexes live under `%LOCALAPPDATA%\app.stratigraph.desktop\indexes`. Settings → **Remove index** deletes that project's snapshot records while retaining settings, investigation notes, and source. Removed snapshots can leave saved citations unavailable. The database can retain allocated space. For test commands see [Contributing](CONTRIBUTING.md).

## Repository wiki and GitHub tracking

Open **Wiki** after indexing to browse a repository guide, file references, declared types, and static call paths. Follow source links to the indexed lines or open the Architecture map for a selected file. The wiki shows its snapshot and updates when a replacement index completes. Ask the wiki to find local evidence by file or symbol name.

To follow a GitHub repository, choose **Open GitHub**, paste its `https://github.com/owner/repository` URL, and enter a branch or leave it blank to use the default branch. A private repository requires a fine-grained GitHub token with read access to that repository’s contents. StratiGraph checks the tracked branch while it is selected and links remote citations to the indexed commit on GitHub. The last complete wiki is available offline. Use **Settings** to disconnect or remove the cached index and source.

Optional Gemini answers use `STRATIGRAPH_GEMINI_API_KEY` from the environment that launches StratiGraph. Set `STRATIGRAPH_GEMINI_MODEL` to choose another Gemini model. Use **Preview Gemini request** after finding local evidence and review the destination and exact payload before approving. [Privacy and local data](docs/PRIVACY.md#repository-wiki-and-github).

## Repository workbench

The top navigation keeps the repository and active snapshot visible. Open a file or declaration from Explorer, follow it through Wiki and Architecture, and return to source. Refresh resolves the selection in the replacement snapshot. If a declaration or file disappears, the app reports the missing selection.

- **Wiki walkthroughs.** Choose a Rust declaration and open **Walkthrough**. Select a call path and follow each exact call site and resolved target. The static view identifies branches, cycles, unresolved targets, and limits. Preview the selected path as plain text before saving a new file outside the analyzed repository.
- **Evolution.** Index two local commits and select base and head. The change story groups indexed changes by module and links back to each revision. Scoped dependency impact and historical co-change have separate views.
- **Metrics.** Rank a folder or file scope by physical lines or approximate complexity. The treemap uses physical lines for area and complexity for color. The table offers keyboard access to the same files. The trend shows retained revisions in indexing order and identifies incompatible or missing measurements.
- **Investigations.** Save local questions, findings, and open questions with pinned source citations. Link notes and follow backlinks or find notes that cite the active file. A citation stays with its original snapshot even after refresh. Open the local recap to review your findings, open questions, and which citations still resolve to the indexed source.

Switch between light and dark pink claymorphism themes in the workbench header. The [verification record](docs/WORKBENCH_RESULTS.md) lists tested workflows and remaining release gates.

## Windows CLI

Build with `cargo build --release --locked -p strata --bin strata`. Run from the workspace in PowerShell.

```powershell
.\target\release\strata.exe scan .
.\target\release\strata.exe search . Store 0
.\target\release\strata.exe analyze .
.\target\release\strata.exe export . "$env:TEMP\strata-report.json"
.\target\release\strata.exe history . HEAD 30 engine/src/store.rs
.\target\release\strata.exe impact . engine/src/store.rs 4 50
.\target\release\strata.exe diff . 8889ae6ac12f2c99c8dde2e4aa7e1117fdd9baea HEAD 30
```

Scan replaces the selected folder’s desktop snapshot using its saved limits. Use `strata.exe refresh ROOT` for incremental parsing with complete discovery and resolution. Search takes a literal query and optional zero-based page. Analyze reads the published snapshot. Export writes the same report to a new file outside the project. Review paths, symbols and suppression notes before sharing.

Success writes JSON to stdout and exits 0. Errors go to stderr. Exit 2 indicates command syntax. Exit 1 indicates a rejected value or operational error such as a missing snapshot or unwritable report. Scan, search, analysis, refresh and export retain schema 2. The [M2 example](docs/M2_EXAMPLE.json) shows the earlier schema 1.

History, impact and diff use schema 3. History returns JSON `null` for a plain folder or unborn HEAD. Impact defaults to the working snapshot. Impact and diff accept `worktree`, `snapshot:ID`, `HEAD` or a full commit ID. A commit selector builds a historical snapshot. Use snapshot IDs to reproduce the desktop query against the same rows. Diff writes compatibility and coverage signals even when it withholds changes. Review relative paths and symbol names before sharing reports. [History policies and measured verification](docs/M4_RESULTS.md).

## From source to evidence

Suppose two modules define `parse`. The explorer should show both definitions with their paths. The graph can trace a caller to one definition when scope and imports support that link. If the call remains ambiguous, the graph must preserve that uncertainty.

## Local ranking and ML Lab

Use **Evolution → Index revision** on a local Git repository. In **Impact**, select that revision and enter an indexed Rust path. The separate co-change list ranks other Rust files by prior changes. A working-tree scan or GitHub archive alone lacks the pinned history this needs. Static paths remain available independently.

In **ML Lab**, train from a trusted temporal dataset JSON or import an experiment report. Review the held-out comparison before selecting a model. Training leaves selection unchanged. Disable the selected model to restore frequency ranking. Export to a new JSON file outside the project. Use only trusted inputs. A checksum detects changes but cannot establish authorship.

Frequency led the fresh transfer comparison. The [model card and reproduction commands](docs/M5_HOLDOUT.md) include the CPU Burn experiment. Core analysis requires no weights, account, API key or network connection.

## Documentation

| To understand… | Read |
|---|---|
| Who the product serves and what it must do | [Product requirements](PRD.md) |
| What ships first and how to judge readiness | [Roadmap](docs/ROADMAP.md) |
| What to implement and test for each requirement | [Phase tasks](tasks/phase_tasks.md) |
| How a scan reaches the interface and database | [Architecture](docs/ARCHITECTURE.md) |
| How to navigate results and handle failures | [Desktop interface](docs/UI_UX.md) |
| How to start a UI redesign session with Claude Code | [Redesign prompt](docs/design/REDESIGN_PROMPT.md) |
| Which language constructs and relationships count | [Capabilities](docs/CAPABILITIES.md) |
| What stays local and when approval is required | [Privacy](docs/PRIVACY.md) |
| How to test accuracy, performance and predictions | [Evaluation](docs/EVALUATION.md) |
| How to propose changes and report checks | [Contributing](CONTRIBUTING.md) |
| How coding agents should work in this repository | [Agent instructions](AGENTS.md) |
| How to implement and verify specific workflows | [Engineering skills](skills.md) |

## License

Apache-2.0 is under consideration. No project license has been adopted.
