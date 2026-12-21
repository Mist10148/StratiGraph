# Windows workbench verification

The Windows x64 preview connects Wiki, Explorer, Architecture, Evolution, Metrics, and Investigations through repository and snapshot context. Tests used synthetic Rust and Python source, two controlled local Git revisions, and a temporary copy of the tracked StratiGraph tree. The code fixture was read-only during indexing. Test-driven source changes were explicit and outside the scanner.

## Verification

| Task | Requirements | Observed on Windows |
|---|---|---|
| WB.01 | FR-34 | Selected Rust definitions and resolved references from Explorer, applied path, language and kind filters, opened the same file in Architecture and Wiki, and retained the declaration after refresh. Checked keyboard selection, dialog focus return, both themes, and a 760 × 520 webview with enlarged text. Separate launches verified repository isolation. The automation could not verify switching repositories through the folder picker in one session. |
| WB.02 | FR-35 | Independently labeled calls exercised cross-file targets, branches, cycles, unresolved targets and the depth limit. Source inspection rejected a stale call site. In the StratiGraph copy, both the walkthrough and the ordinary Wiki Reference view opened `parse`'s call to `extract` in `engine/src/parser.rs`. From the same loaded guide, the automated walkthrough took 108 ms and the Reference click path took 109 ms. These are single smoke measurements. The Architecture drill-down retained the file. |
| WB.03 | FR-36 | Compared two pinned Git revisions and opened scoped reverse dependency evidence. The historical fixture checked module changes, cycle additions and removals, truncation, and incompatible versions. A failed revision index left the previous comparison visible in the desktop. |
| WB.04 | FR-37 | The Rust dashboard and structural report agreed on indexed file scope. The fixture produced eight physical lines at head and two then three lines in the pinned file trend. An incompatible producer or missing scope emitted a gap. The desktop opened the historical file from a keyboard-selected metric row. An empty source file displayed zero physical lines and a Python row displayed unavailable Rust complexity. The treemap encodes physical lines as area and approximate complexity as color. |
| WB.05 | FR-38 | Linked two notes, opened a backlink, looked up notes citing the selected file, reopened them offline, rejected stale source, and deleted a note. A different repository did not show those notes. Engine tests also verified pinned citations after refresh, invalid links, and deletion conflicts. |
| WB.06 | FR-39 | Opened and saved the selected walkthrough through the native Windows file picker. Verified that the generated text exactly matched the preview. The engine fixture rejected saving into the analyzed repository or overwriting a file. Export is local plain text. |
| M5.02–M5.03 | FR-21, FR-22 | A synthetic temporal history replayed a version 2 artifact with its schema, preprocessing, split manifest, checksum, metrics, and limitations. An epoch cancellation left the previously selected registry entry active. Desktop training tests checked job ownership and progress. |
| M6C.01 | FR-29, FR-33 | An identical snapshot produced identical local evidence. The fixture checked empty, stale, conflicting, and mixed-snapshot evidence. Comparing analysis before and after the summary query showed no change. |
| M7.01–M7.02 | FR-02, FR-04, FR-07 | The Windows smoke run launched the release executable without a dev server and put WebView2 in offline mode. Cancellation during a 1,800-file rescan kept the prior searchable snapshot. Source files matched their pre-scan hashes. |

The supplied Investigations mockup guided the notes, findings, and backlink panes. The private visual references brief denied access. The public references supplied the guide outline, map and source navigation, hotspot filtering, revision trends, and local note links. [Google Code Wiki](https://developers.googleblog.com/introducing-code-wiki-accelerating-your-code-understanding/) · [DeepWiki](https://cognition.com/blog/deepwiki) · [GitDiagram](https://gitdiagram.com/videos) · [Codemaps](https://docs.devin.ai/desktop/codemaps) · [Understand](https://scitools.dev/help/metrics/rank-by-metric.html) · [CodeScene](https://docs.enterprise.codescene.io/latest/guides/technical/hotspots.html) · [Code Insights](https://sourcegraph.com/docs/code-insights) · [Obsidian](https://obsidian.md/help/plugins/graph)

Sampled text, code syntax, button text, and disabled text pairs measured 5.22:1 or higher across light and dark themes. Focus was visible in both themes. Screen-reader and system-wide accessibility acceptance remain open.

## Commands and environment

Windows 11 x64 build 26300, Ryzen 7 7435HS, 16 GiB installed RAM, NVMe, Rust 1.99.1, Node 24.11.1, and npm 11.6.2. Cargo was limited to two parallel jobs on this host. The workspace suite passed 51 tests. The public GitHub integration test passed separately. Vitest passed all three tests.

```powershell
npm ci
npm test
npm run build
cargo fmt --all -- --check
cargo check --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo test --workspace --offline
cargo test -p strata --lib public_github_end_to_end -- --ignored
cargo build --locked --release -p strata --bin strata
npm run tauri build -- --no-bundle
python scripts/windows_benchmark.py
pwsh -NoProfile -File scripts/windows_release.ps1
git diff --check
git diff --cached --check
```

## Release package and performance

The version 0.1.0 Windows x64 NSIS preview was built from commit `0a9fba0289efd09fabff3e538d540bde4c4fe004` and the checked-in Cargo and npm lockfiles. The release script checked both executables for local build paths. The installer was unsigned. Launch requires Windows x64 and the WebView2 Runtime. Package installation, upgrade and removal still need a clean Windows system.

| Artifact | SHA-256 |
|---|---|
| strata.exe | 6BF7DB1995A88303AC15BBCC56CC9FEB5CAB721C4014EF2245E983C83BA94D2B |
| stratigraph.exe | 5B29DD824D045EBFF683E7B42F2ADBE49783224D60C706E0F2452D07AEDEDA5E |
| StratiGraph_0.1.0_x64-setup.exe | 7DADB53E16EC951D89C043B3063AB59CA57A0CB4F2D7443991FC1A4F4F372524 |

The benchmark ran the release CLI on 1,000 synthetic Rust files totaling 32,890 bytes. Each of three runs created a fresh index, searched five known declarations four times, appended one declaration to a single file, and measured refresh. Times include process startup and JSON output. The final runs began after the build and desktop checks finished.

| Run | Cold scan in ms | Warm search p95 in ms | Single-file refresh in ms |
|---|---:|---:|---:|
| 1 | 798.75 | 128.84 | 672.01 |
| 2 | 737.36 | 125.53 | 622.5 |
| 3 | 631.82 | 128.16 | 597.91 |

The idle runs met the proposed 30 s scan, 200 ms search p95, and 2 s refresh targets. A separate run during build and test activity measured search p95 of 218.81, 158.23, and 210.33 ms. The proposed target was missed in two of those runs. No limits were changed.

Raw warm-search timings in milliseconds appear in query order.

- Run 1 — 125.62, 110.75, 118.1, 117.82, 115.27, 118.03, 113.0, 126.9, 124.59, 120.24, 118.37, 129.55, 115.51, 128.84, 128.7, 114.97, 118.36, 117.3, 115.12, 126.09.
- Run 2 — 128.15, 123.13, 125.53, 119.29, 119.3, 120.12, 121.03, 119.93, 123.89, 122.26, 120.9, 118.27, 116.54, 110.01, 119.86, 109.61, 110.14, 124.66, 123.17, 122.07.
- Run 3 — 128.16, 130.25, 121.49, 120.31, 110.73, 110.31, 108.66, 114.44, 109.25, 109.3, 108.44, 113.54, 109.03, 109.5, 108.07, 106.82, 110.98, 109.28, 111.88, 117.04.

## Remaining gates

| Area | Concrete dependency |
|---|---|
| M3.03 | Optional semantic import remains deferred. It needs a supported format decision and independently reviewed revision and span fixtures. |
| M6A.02, M6B.01 | Optional graph and defect studies need independently reviewed labels or comparable graph projections. The encoder track needs approved weights, rights, hardware limits, and a reviewed query set. |
| M6C.02, M6D.01 and M6 exit | A compatible local provider and weights, a controlled hosted failure transport, exact-payload provider checks, and a clean system with outbound networking blocked are outstanding. WebView2 offline testing covers the renderer. |
| DX.03, DX.04 | Private-branch acceptance needs a disposable read-only credential and a test repository with revocation access. Live Gemini acceptance needs a test key and independently labeled answers. |
| WB.01, WB.04, WB.05 | The inaccessible private page prevents checking the full reference set. Independent visual review needs access to the page. A complete screen-reader and system-scale pass needs a dedicated Windows accessibility session. |
| WB.06 | Optional narration needs an agreed local voice and transcript approach. Product telemetry, runtime tracing, and usage analytics are deferred under the workbench plan. |
| M7 | A clean Windows installation and upgrade/uninstall run requires a separate test system. This Windows Home host does not have Windows Sandbox. Screen-reader and higher system text scaling checks, full successful JSON coverage for the research CLI commands, and the owner's distribution and licensing decisions remain required for a public release. |
