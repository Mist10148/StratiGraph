# M1 Windows acceptance record

[README](../README.md) · [Phase tasks](../tasks/phase_tasks.md#m1-local-rust-explorer) · [Evaluation](EVALUATION.md)

**Scope** — M1.01–M1.09 and FR-01 through FR-07. This is a development preview on Windows 11 Home x64 build 26300, Ryzen 7 7435HS, approximately 16 GiB RAM. Other platforms, installers and model features are untested.

## Reproduce the build

The desktop and engine source was tested at `f1c0138`. A clean local checkout used the committed lockfiles and a shared Cargo compilation cache. See [Windows prerequisites](../README.md#run-on-windows). Run in the repository root.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
cargo fmt --all -- --check
cargo check --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
npm.cmd run tauri build -- --no-bundle
.\target\release\stratigraph.exe
```

Formatting, type checking, Clippy, nine Rust tests, one frontend test and both builds passed locally. The development window launched with `npm.cmd run tauri dev -- --no-watch`. Vite ignored client directives in Lucide during bundling. Icons rendered in the WebView2 desktop app.

## Integrated checks

The release executable was driven through its WebView2 interface. Network access was set offline in the webview for the fixture and real-project scan, search and source checks. This did not change machine-wide networking.

| Exercise | Observed result |
|---|---|
| Open the app without arguments, select a folder through the Windows picker, then separately cancel the picker with a project open | Empty state appeared without credentials. The selected project indexed successfully. Cancelling left the current folder usable. |
| Open the [labeled fixture](../engine/tests/common/mod.rs), run Start scan and search for `parse` | Two indexed files, 11 declarations, two distinct hits. Selecting `a::parse` highlighted exactly `pub fn parse() {}`. The malformed file retained `valid`. |
| Relaunch with the same folder and edit its source externally | Saved results reappeared. Opening the changed result displayed a stale warning. Confirmed removal cleared the snapshot. |
| Inject an invalid UTF-8 ignore file, retry after correcting it, then cancel a rescan with 1,600 additional files | The first snapshot survived failure. The retry published snapshot 2. Keyboard cancellation kept snapshot 2 searchable. |
| Exercise settings, keyboard activation, theme switching, an 800 × 530 viewport and empty results | A changed file cap persisted after reload. Both themes rendered. Search displayed the empty state. |
| Index the StratiGraph checkout and reopen it | Found 75 declarations across 12 Rust files. Selecting `Store::source` opened `engine/src/store.rs` at line 183 in the tested revision. |

The [storage tests](../engine/tests/storage.rs) inject a SQLite write failure, exercise schema initialization, compare duplicate names across pages and verify project isolation. The [safety tests](../engine/tests/safety.rs) interrupt discovery and writes, replace an indexed directory with a Windows junction and exercise symbolic links. Both link types were available on the test machine.

## Local measurements

The first index of the clean checkout took 32 ms on the engine timer with default limits. The labeled fixture took 11 ms. The timer covers scanning and staging up to publication. It excludes final commit and rendering. Filesystem caches were not flushed.

Thirty warm desktop command calls alternated `Store::source`, `Report` and `lib.rs` on page zero. The median was 3.5 ms and nearest-rank p95 was 4.2 ms, including IPC and excluding the 150 ms typing delay. These small inputs do not establish performance on the proposed 1,000-file benchmark.

Source checks used SHA-256 over sorted relative paths with forward slashes, each followed immediately by its raw bytes. The digests matched before and after analysis, before deliberate mutations.

| Input | SHA-256 |
|---|---|
| Five fixture files | `af1e77a35e056ba7caad0066879a0bdf35bd23888669e2bd53ae7b5f39ebdd42` |
| Checkout Rust files outside target | `ac3f1bb54fc860d4b8ba60dbbd5fe787191524ff487ec52d1dac28b029dea062` |

## Operating limits

One scan runs at a time. A single worker parses and writes sequentially, so there is no queued backlog. The webview polls the latest job state every 200 ms during scans. Cancellation takes effect between work units. Once publication wins, the job reports completion.

Reopen a folder through the picker or pass its directory as the first executable argument. Refresh is manual. See [language and search limits](CAPABILITIES.md). M2 graph and CLI work remains open.
