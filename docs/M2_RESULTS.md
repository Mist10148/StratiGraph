# M2 Windows acceptance record

[README](../README.md) · [Phase tasks](../tasks/phase_tasks.md#m2-structural-analysis) · [Capabilities](CAPABILITIES.md) · [Example export](M2_EXAMPLE.json)

## Resolver labels

The [independent Rust labels](../engine/tests/resolution.rs) at `d81a1f4` test the supported subset, including cases where the expected behavior is to abstain. Run `cargo test --locked -p strata --test resolution`.

| Case | Expected supported links | Correct links | Unresolved |
|---|---:|---:|---:|
| Scoped functions and import alias | 4 | 4 | 6 |
| Restricted, conditional, nested and macro bindings | 0 | 0 | 6 |
| Grouped aliases, type import and wildcard isolation | 3 | 3 | 2 |
| Total | 7 | 7 | 14 |

For these labels precision, recall and F1 were each 1.0 with seven true positives and zero false positives or false negatives. Fourteen of 21 sites remained unresolved (66.7%). The oracle counts unsupported constructs as expected abstentions. This does not measure compiler-equivalent resolution or real-world precision.

The [sanitized export](M2_EXAMPLE.json) uses the [five-file fixture](../engine/tests/graph.rs) and replaces the repository fingerprint with 64 zeroes. Run the CLI export command in the README against a copy of those five inputs. Compare by path and span because IDs and timing depend on index history.

## Integrated acceptance

M2.01–M2.04 and exit cover FR-08, FR-09, FR-10, FR-15 and initial FR-19. The final tested sources are at `fe273f2`. The Windows 11 Home x64 machine ran build 26300 on a Ryzen 7 7435HS with about 16 GiB memory, Rust 1.99.1 MSVC, Node 24.11.1 and npm 11.6.2. These are unsigned development executables. Installers and other platforms were not tested.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
cargo fmt --all -- --check
cargo check --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
cargo test --workspace --locked --offline
cargo build --release --locked -p strata --bin strata
npm.cmd run tauri build -- --no-bundle
```

All passed locally, including 20 Rust tests and two frontend tests. An initial release build reused an outdated library. Cleaning only the engine release outputs with `cargo clean --release -p strata` and rebuilding fixed it. Vite ignored Lucide client directives. The icons rendered.

1. Open the five-file fixture with `target\release\stratigraph.exe PATH` and select Start scan. The first scan took 9 ms and found eight declarations. Snapshot 1 contained eight sites, one unresolved. Two cycles had witnesses [1, 3] and [8]. File a.rs had two incoming neighbors, one outgoing neighbor, two code lines and complexity one.
2. Inspect Architecture and select an import. Opening the provider highlighted its declaration. Arrow keys moved through the relationship list. Tab and Enter on the third item highlighted exactly `crate::a::alpha` in b.rs. Escape closed the dialog. Outbound imports at depth one showed a limited view. Expansion reached the return edge. Zoom, keyboard pan, centering, both themes and the derived findings filter worked.
3. Change a.rs externally. The evidence dialog and Explorer both showed a stale warning. Opening File graph from alpha still showed the recorded snapshot. Suppress the self-loop with a reason and its explicit scope. Restart the desktop and run `target\release\strata.exe analyze PATH`. Both retained the reason and original evidence. Include suppressed and Restore cleared the reason in the next CLI read without changing the witness.
4. The storage suite migrated schema 1, preserved search and rejected dangling and cross-snapshot edges. Cancellation, injected write failure, traversal limits, package filtering, malformed arguments, missing snapshots and failed exports passed. The CLI suite compared parsed export and analysis JSON. M1 safety, source, job and search tests remained green.

The desktop ran from embedded assets without a development server, account, provider or model. Cargo offline mode passed. Machine networking stayed enabled and network isolation of WebView2 was not verified. The desktop walkthrough sampled combinations of filters. The engine tests cover the remaining filter combinations and pagination. No exhaustive assistive technology or large interactive graph study was performed.

## Local timings

The release CLI used default scan limits, a new temporary application data directory, three scans per input and ten warm analyze invocations with JSON captured into Python. The engine timer ends before commit. Analyze wall times include starting the CLI and decoding JSON. Caches were not flushed. Inputs used the tracked Rust files at `d81a1f4` and a synthetic set. SHA-256 over sorted slash-separated relative paths followed by file bytes matched before and after each exercise.

| Input | Bytes | Scan ms | Median analyze ms | Sites | Unresolved |
|---|---:|---|---:|---:|---:|
| StratiGraph, 20 Rust files | 96,661 | 68, 67, 67 | 82.35 | 1,769 | 1,740 |
| 1,000 synthetic files | 52,000 | 384, 404, 411 | 78.75 | 1,000 | 0 |

Raw analyze times in milliseconds were 82.0, 84.7, 80.6, 78.6, 82.9, 78.6, 82.7, 88.9, 86.2, 81.2 for StratiGraph and 77.4, 84.1, 76.7, 79.5, 79.4, 77.6, 76.8, 86.3, 79.7, 78.1 for the synthetic set.

To reproduce, run the [CLI](../README.md#windows-cli) from the trusted checkout. For the synthetic case, use unit0000.rs through unit0999.rs, each containing the two lines below with LF after both.

```rust
fn check(x: bool) { if x { work(); } }
fn work() {}
```

- Checkout digest `97c20c25c80555d504480c88eaab515b75f1da6caee67fe2d6d2c0b861ba4a36`
- Synthetic digest `416cf17489afafabb3c3885ba0d533fd854837c23f3c7e5330def94829a9f978`

Only 29 sites resolved in the real checkout. This limits the utility of the import graph for repositories dominated by method calls and external APIs. The small repeated files exercise throughput only. M3 can use this full build as a comparison baseline, retaining the same abstentions and recording changes to the rule version.
