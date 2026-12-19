# StratiGraph

StratiGraph is a local desktop workbench for exploring Rust source. Index a folder, search for a declaration and inspect its exact source range without running the project.

**M1 Windows preview** · [Acceptance results](docs/M1_RESULTS.md) · [Known limits](docs/CAPABILITIES.md)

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

The executable embeds the frontend. It needs no development server, API key or Git repository. The Windows CI workflow saves an unsigned preview executable under its run artifacts after a successful build.

## Explore a project

1. Choose **Open folder** and select a local folder containing Rust files. Review the scan limits and excluded names in **Settings**.
2. Select **Start scan**. Overview reports indexed files, declarations, skipped entries and syntax diagnostics.
3. Open **Explorer**. Search by relative path or qualified name, such as `Store::source` in this repository. Select a result to see its source and byte range.
4. After editing source externally, use **Rescan**. Cancelling leaves the previous snapshot searchable. Reopen the same folder after restart to load its index.

Indexes live under `%LOCALAPPDATA%\app.stratigraph.desktop\indexes`. Settings → **Remove index** deletes that project's snapshot records while retaining settings and source. The database can retain allocated space. For test commands see [Contributing](CONTRIBUTING.md).

## From source to evidence

Suppose two modules define `parse`. The explorer should show both definitions with their paths. Later graph analysis can trace a caller to one definition when scope and imports support that link. If the call remains ambiguous, the graph must preserve that uncertainty.

Later milestones add a CLI, graph queries, more languages and Git history. Research features will compare local models against simpler baselines. Core analysis must work without an account, API key or network connection.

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
