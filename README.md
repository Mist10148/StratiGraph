# StratiGraph

StratiGraph is a local desktop workbench for exploring Rust, Python, JavaScript and TypeScript source. Structural resolution and similarity focus on Rust. Index a folder, search for a declaration and inspect its exact source range without running the project.

**Windows preview** · [Refresh and language results](docs/M3_RESULTS.md) · [Structural acceptance](docs/M2_RESULTS.md) · [M1 baseline](docs/M1_RESULTS.md) · [Known limits](docs/CAPABILITIES.md)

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

## Explore a project

1. Choose **Open folder** and select a local folder containing supported source files. Review the scan limits and excluded names in **Settings**.
2. Select **Start scan**. Overview reports indexed files, declarations, skipped entries and syntax diagnostics.
3. Open **Explorer**. Search by relative path or qualified name, such as `Store::source` in this repository. Select a result to see its source and byte range.
4. After editing source externally, use **Refresh** to reuse unchanged parses or **Rescan** for a full build. Cancelling leaves the previous snapshot searchable. Reopen the same folder after restart to load its index.
5. Select **File graph** from a result or open **Architecture**. Choose a node, adjust direction and link type, then expand. Use the relationship list and open evidence or a definition. Fan counts refer to imports across the snapshot.
6. Open **Analysis** to inspect cycle paths and unresolved calls. Filter by path, rule, severity or certainty. Confirm the finding scope and enter a reason to suppress it. Choose **Include suppressed** to restore it. New suppressions expire if the rule or its evidence changes. Review similarity candidates using both file links and the Jaccard score.

Older indexes preserve search. Rescan after upgrading to create current structural data. Schema 4 indexes need a current build. Indexes live under `%LOCALAPPDATA%\app.stratigraph.desktop\indexes`. Settings → **Remove index** deletes that project's snapshot records while retaining settings and source. The database can retain allocated space. For test commands see [Contributing](CONTRIBUTING.md).

## Windows CLI

Build with `cargo build --release --locked -p strata --bin strata`. Run from the workspace in PowerShell.

```powershell
.\target\release\strata.exe scan .
.\target\release\strata.exe search . Store 0
.\target\release\strata.exe analyze .
.\target\release\strata.exe export . "$env:TEMP\strata-report.json"
```

Scan replaces the selected folder’s desktop snapshot using its saved limits. Use `strata.exe refresh ROOT` for incremental parsing with complete discovery and resolution. Search takes a literal query and optional zero-based page. Analyze reads the published snapshot. Export writes the same report to a new file outside the project. Review paths, symbols and suppression notes before sharing.

Success writes schema 2 JSON to stdout and exits 0. Errors go to stderr. Exit 2 indicates command syntax, exit 1 an operational error such as a missing snapshot or unwritable report. Scan and search include repository ID, snapshot and coverage. Analysis adds definitions, limitations, file nodes keyed by ID, sites with candidate declarations and optional resolved target, and findings referencing site IDs. IDs are local to the snapshot. Schema 2 adds coverage by language, optional refresh counts, nullable coupling and similarity pairs with file spans. The [M2 example](docs/M2_EXAMPLE.json) shows the earlier schema 1.

## From source to evidence

Suppose two modules define `parse`. The explorer should show both definitions with their paths. The graph can trace a caller to one definition when scope and imports support that link. If the call remains ambiguous, the graph must preserve that uncertainty.

Later milestones add Git history and impact analysis. Research features will compare local models against simpler baselines. Core analysis must work without an account, API key or network connection.

## Documentation

| To understand… | Read |
|---|---|
| Who the product serves and what it must do | [Product requirements](PRD.md) |
| What ships first and how to judge readiness | [Roadmap](docs/ROADMAP.md) |
| What to implement and test for each requirement | [Phase tasks](tasks/phase_tasks.md) |
| How a scan reaches the interface and database | [Architecture](docs/ARCHITECTURE.md) |
| How to navigate results and handle failures | [Desktop interface](docs/UI_UX.md) |
| Which language constructs and relationships count | [Capabilities](docs/CAPABILITIES.md) |
| What stays local and when approval is required | [Privacy](docs/PRIVACY.md) |
| How to test accuracy, performance and predictions | [Evaluation](docs/EVALUATION.md) |
| How to propose changes and report checks | [Contributing](CONTRIBUTING.md) |
| How coding agents should work in this repository | [Agent instructions](AGENTS.md) |
| How to implement and verify specific workflows | [Engineering skills](skills.md) |

## License

Apache-2.0 is under consideration. No project license has been adopted.
