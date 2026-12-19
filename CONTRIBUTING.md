# Contributing to StratiGraph

Start with the [PRD](PRD.md) and the [current milestone](docs/ROADMAP.md). This repository currently contains specifications. There is no application build or dependency manifest yet.

## Documentation changes

1. Identify the requirement and the behavior that changes. Keep existing FR identifiers stable.
2. Update the relevant guide and link to it from the [README](README.md) when adding a new topic. Label proposals, examples and measured results clearly.
3. Preview Markdown tables, check relative links and run `git diff --check`. Keep each commit focused on one change.

## When implementation begins

Use stable Rust and Cargo for the runtime, Tauri 2 for the desktop shell and React with TypeScript for the frontend. Document the tested Windows build prerequisites, frontend package manager, lockfile and launch steps when the workspace exists. Keep the engine usable independently of the webview.

Once a Cargo workspace exists, run the following from its root.

```sh
cargo fmt --all -- --check
cargo check --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

Run the frontend type check, tests and production build defined by the future package manifest. Exercise the packaged desktop flow separately. A passing Rust test suite alone cannot verify webview interactions.

## Evidence for review

Include the affected FR IDs, expected behavior, fixture or reproduction steps, operating system, commands run and any checks skipped. Use the [evaluation plan](docs/EVALUATION.md) for acceptance cases. For UI changes, include keyboard and resize results. For indexing changes, show coverage, cancellation behavior and source integrity.

Use synthetic or redistributable fixtures. Keep private paths, project indexes, credentials and model artifacts out of commits. Report errors with a minimal sanitized example.
