# StratiGraph

StratiGraph is a planned local desktop workbench for exploring source code, tracing dependencies and deciding what to review when code changes.

**Project status** — Design and requirements only. There is no runnable desktop app, CLI or published benchmark yet.

## First milestone

Open a local Rust project, index it offline and search for a declaration. Select a result to inspect its source range. Reopen the saved index after restarting, or cancel a rescan without losing the previous results.

The first milestone targets Windows. Rust will handle discovery, syntax analysis and SQLite storage. Tauri 2 will connect that runtime to a React and TypeScript interface.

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
