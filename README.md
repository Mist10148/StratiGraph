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
3. Open **Explorer** or press **Ctrl + K**. Search names, files or references by relative path or qualified name, such as `Store::source` in this repository, and filter by path, language or kind. Selecting a result shows its exact source, with **What depends on this** beside it. Direct and further users are listed separately, and each opens the line that proves it. **Trace options** changes the snapshot, number of steps and result limit. Files that often change together have their own section.
4. StratiGraph refreshes an indexed local project after changes while it is selected. Use **Refresh** in the scan menu to check immediately or **Rescan** for a full build. Cancelling leaves the previous snapshot searchable. Reopen the same folder after restart to load its index.
5. Select **Show on map** or open **Architecture**. The map puts files on the left that use files on the right. **Around one file** shows what uses a file and what it uses, one step at a time. **List** pages through every matching file and link. Zoom with Ctrl + scroll or the `+` and `-` keys, and press `0` to fit.
6. Open **Findings** for import loops and similar Rust code. Uses that the scan could not follow are listed separately, as limits of the scan. Filter by path, severity or how a finding is known. **Hide this finding** asks for a reason, and **Show hidden ones** brings it back. A hidden finding returns if its rule or evidence changes.
7. Open **History** to read a bounded Git history, index commits and compare two of them. Review coverage, files, declarations, links, import loops and size changes. Source opened from a commit shows that commit's bytes.

Older indexes preserve search. Rescan after upgrading to create current structural data. The current workbench upgrades indexes to schema 6. Use a schema 6 build after upgrade. Indexes live under `%LOCALAPPDATA%\app.stratigraph.desktop\indexes`. Settings → **Remove saved results** deletes that project's snapshot records while retaining settings, notes, and source. Removed snapshots can leave saved citations unavailable. The database can retain allocated space. For test commands see [Contributing](CONTRIBUTING.md).

## Repository wiki and GitHub tracking

Open **Wiki** after indexing to browse a repository guide, file references, declared types, and static call paths. Follow source links to the indexed lines or open the Architecture map for a selected file. The wiki shows its snapshot and updates when a replacement index completes. Ask the wiki to find local evidence by file or symbol name.

To follow a GitHub repository, choose **Track a GitHub repository** in the project menu, paste its `https://github.com/owner/repository` URL, and enter a branch or leave it blank to use the default branch. A private repository requires a fine-grained GitHub token with read access to that repository’s contents. StratiGraph checks the tracked branch while it is selected and links remote citations to the indexed commit on GitHub. The last complete wiki is available offline. Use **Settings** to disconnect or remove the cached index and source.

Optional Gemini answers use `STRATIGRAPH_GEMINI_API_KEY` from the environment that launches StratiGraph. Set `STRATIGRAPH_GEMINI_MODEL` to choose another Gemini model. Use **Preview Gemini request** after finding local evidence and review the destination and exact payload before approving. [Privacy and local data](docs/PRIVACY.md#repository-wiki-and-github).

## Repository workbench

The header keeps the repository and active snapshot visible, and the side menu groups the screens. Open a file or declaration from Explorer, follow it through Wiki and Architecture, and return to source. Refresh resolves the selection in the replacement snapshot. If a declaration or file disappears, the app reports the missing selection.

- **Wiki walkthroughs.** Choose a Rust declaration and open **Walkthrough**. Select a call path and follow each exact call site and resolved target. The static view identifies branches, cycles, unresolved targets, and limits. Preview the selected path as plain text before saving a new file outside the analyzed repository.
- **History.** Index two local commits and choose which to compare. Changes are grouped by folder and link back to each commit.
- **Metrics.** Rank a folder or file scope by physical lines or approximate complexity. The treemap uses physical lines for area and complexity for color. Arrow keys move between its tiles. The trend shows retained revisions in indexing order and identifies incompatible or missing measurements.
- **Notes.** Save questions, findings, and open questions with exact source from one snapshot. **Add to note** in Explorer starts one about the selection. Link notes, find the ones about the selected file, and check whether their sources still read the same.

Switch between the light and dark themes in the header. Settings has a compact and a roomier spacing. The [verification record](docs/WORKBENCH_RESULTS.md) lists tested workflows and remaining release gates.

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

Use **Index** beside a commit in **History** on a local Git repository. In **Explorer**, select a Rust file and choose that snapshot under **Trace options**. The separate co-change list ranks other Rust files by prior changes. A working-tree scan or GitHub archive alone lacks the pinned history this needs. Static paths remain available independently.

In **ML Lab**, train from a trusted temporal dataset JSON or import an experiment report. Review the held-out comparison before selecting a model. Training leaves selection unchanged. Choose **Stop using the model** to restore frequency ranking. Export to a new JSON file outside the project. Use only trusted inputs. A checksum detects changes but cannot establish authorship.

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
