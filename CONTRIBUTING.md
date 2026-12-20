# Contributing to StratiGraph

Start with the [PRD](PRD.md) and the [current milestone](docs/ROADMAP.md). Follow the [Windows setup instructions](README.md#run-on-windows).

## Documentation changes

1. Identify the requirement and the behavior that changes. Keep existing FR identifiers stable.
2. Update the relevant guide and link to it from the [README](README.md) when adding a new topic. Label proposals, examples and measured results clearly.
3. Preview Markdown tables, check relative links and run `git diff --check`. Keep each commit focused on one change.

## Local verification

Keep the shared Rust runtime in `engine/`, Tauri commands in `src-tauri/` and React components in `src/`. Commit the npm and Cargo lockfiles when changing dependencies.

Run these checks from the workspace root.

```sh
npm ci
npm test
npm run build
cargo fmt --all -- --check
cargo check --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

Run `cargo build --locked --release -p strata --bin strata` and `npm run tauri build -- --no-bundle` and exercise the [explorer](docs/M1_RESULTS.md) and [structural acceptance](docs/M2_RESULTS.md) flows separately. Use `cargo test -p strata` for the Rust engine alone.

## Windows preview packaging

After the contributor checks, run `pwsh -NoProfile -File scripts/windows_release.ps1` in a fresh PowerShell 7 process with the default Cargo target directory and an unused R drive. The script temporarily maps the existing Cargo cache to R for native compiler paths, remaps Rust paths, checks both executables for profile and checkout paths, and builds the x64 NSIS preview on x64 Windows. Tauri may fetch and verify packaging tools on first use. Ordinary local builds can contain absolute paths. Distribute only reviewed builds after the release gates pass.

Use `python scripts/windows_benchmark.py` with x64 CPython on Windows for the local benchmark. The script creates temporary synthetic files, uses an isolated local index and prints milliseconds and peak working set in MiB per process.

## Evidence for review

Include the affected FR IDs, expected behavior, fixture or reproduction steps, operating system, commands run and any checks skipped. Use the [evaluation plan](docs/EVALUATION.md) for acceptance cases. For UI changes, include keyboard and resize results. For indexing changes, show coverage, cancellation behavior and source integrity.

Use synthetic or redistributable fixtures. Keep private paths, project indexes, credentials and model artifacts out of commits. Report errors with a minimal sanitized example.
