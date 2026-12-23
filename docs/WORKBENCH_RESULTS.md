# Windows workbench verification

The Windows x64 preview connects Wiki, Explorer, Architecture, Evolution, Metrics, and Investigations through repository and snapshot context. Tests used synthetic Rust and Python source, two controlled local Git revisions, and a temporary copy of the tracked StratiGraph tree. The code fixture was read-only during indexing. Test-driven source changes were explicit and outside the scanner.

## Verification

| Task | Requirements | Observed on Windows |
|---|---|---|
| WB.01 | FR-34 | Selected Rust definitions and resolved references from Explorer, applied path, language and kind filters, opened the same file in Architecture and Wiki, and retained the declaration after refresh. Checked keyboard selection, dialog focus return, both themes, and a 760 × 520 webview with enlarged text. The initial run verified repository isolation across separate launches. The follow-up below verifies the native picker in one window. |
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

## Windows follow-up

The Windows preview at commit `73551e4f3e59b773c11824bd57aee8125c474365` covers FR-34, FR-37, FR-38, FR-29, and FR-30. It also exercises the research CLI outcomes in M7.01.

- **WB.01 and FR-34.** Indexed two disposable repositories containing the same relative paths and local snapshot number. Opened the first repository's source, switched to the second through the actual Windows folder picker, and verified that the second repository opened with an empty source selection and its own symbols. Cancelling a second picker kept the active repository and selection. Opening Wiki, following the Architecture map and an evidence view, and returning to Explorer kept the selected declaration. The evidence dialog now focuses its Close button on entry and restores the originating button on Escape.
- **WB.04 and FR-37.** In both themes, hovering over tiles kept the complexity fill. A selected file remained outlined independently of its fill. The synthetic fixture exercised low, medium, high, and unavailable complexity, the keyboard-accessible rankings, and source and graph drill-down. The graph used a directional edge and the source viewer highlighted the indexed UTF-8 span.
- **WB.05 and FR-38.** Reopened a saved investigation offline and generated the local recap. It kept authored findings and open questions separate from the source checks. The same citation passed while its indexed bytes were present and became unavailable after the fixture changed. Rust tests also covered a removed snapshot, an invalid note version, and another repository.
- **M6D.01 and FR-29–FR-30.** The controlled transport on loopback received the exact approved body. It exercised refused credentials, rate limiting, provider failure, timeout, invalid citation IDs, and a redirect with no connection to the redirected address. Consent tests covered rejection before preview, discard, a superseded payload, expiration, different repository and snapshot IDs, cancellation, and single use. With the key absent, the Windows app kept the local evidence visible and returned the same structural report. A live Gemini answer still needs a test key and independently labeled evidence.
- **M7.01.** The clean detached checkout passed `npm ci`, Vitest, the production frontend build, Rust formatting, check, Clippy, and the workspace suite with dependency resolution offline and provider keys absent. There were 52 Rust and three frontend passes. The research CLI fixture checked successful dataset, transfer, training, replay, and structural study JSON. It compared the split to the engine, verified exit handling, and checked relative paths and absence of scratch paths in output. The [neural comparison](M5_HOLDOUT.md) and deterministic summary fixture remain the evidence for the M6 research and local summary outcomes.

The follow-up package passed the release path audit. The generated NSIS input lists the desktop executable as the application payload. The configured installer can fetch the WebView2 bootstrapper when the runtime is absent. The smoke run launched the built executable with an existing runtime and an offline webview. The installer remains unsigned.

| Follow-up artifact | SHA-256 |
|---|---|
| strata.exe | E85C7DF7CC4E2C00D88D5C34A99F84713AFC817676B9A720D70B452E6B82F604 |
| stratigraph.exe | 8E482D5A957429DAFB3DA3C370E18D4277424DC445D9C36C929EF314830EED93 |
| StratiGraph_0.1.0_x64-setup.exe | C56352B98C2BC3191FF4BAC379AF9ACD7DB903A4C974F1E7992771D82A8998D4 |

## Windows release checks

The Windows x64 preview build under test was `55702033834a523ccd29b631348aaeaeeca59abc`. The baseline was `b05bdd8`. The host ran Windows 11 Home build 26300 on an AMD Ryzen 7 7435HS with NVMe storage, WebView2 159.0.4402.72, Rust 1.99.1, Node 24.11.1, npm 11.6.2, PowerShell 7.7.0, and x64 Python 3.13.3.

### Desktop observations

- **FR-08, FR-34, M7.02.** Baseline Architecture showed 48 of 169 indexed Rust files with no page controls. In the follow-up, all 169 paths appeared exactly once across seven pages while the map stayed at 48 files. A fixture with 35 resolved calls produced two link pages. The desktop and `strata analyze ROOT` agreed on all 35 site IDs, endpoint paths, kinds and spans for snapshot 2. Opening a call on page two highlighted `unit0025::unit0025` on line 62. Escape restored the evidence button. A missing path produced an empty state and clearing filters focused the path input.
- **FR-02, FR-04, M7.02.** A release-executable rescan of 1,800 Rust files (124,890 bytes) showed 323 indexed and 324 discovered at cancellation. Architecture became the active view 112 ms after starting the rescan. The cancelled state appeared at 523 ms. Snapshot 1 stayed searchable, and a combined hash of the fixture paths and source bytes matched before and after. These are observations during one run. No model was selected or bundled.
- **FR-05, FR-06, FR-07, FR-34, M7.02.** Opening a file from Architecture previously moved focus to the document body. The follow-up moved focus to the Explorer heading and Tab entered symbol search. An exact name query opened indexed source. Windows Narrator Speech Recap showed the Explorer heading, the search field label, the no-results announcement, and scan start and completion. The no-results phrase appeared twice during that run. A follow-up observed one update to the no-results text in the live region after the search completed.
- **FR-05, FR-06, FR-07, FR-34, M7.02.** File browsing, keyboard search, exact source selection, and the round trip through Wiki worked in both themes at 1190 × 780 and 760 × 520. At 204% Windows **Text size**, the narrow window exposed a 373 × 255 CSS viewport and the original source pane collapsed to zero height. After the fix, the 106-pixel results list and 129-pixel code viewport remained separately scrollable, and the exact declaration was reachable in both themes. The test restored **Text size** to 100%.
- **M7.01 and M7.03.** The larger stress attempt exhausted system-drive space and surfaced a SQLite I/O failure. Its last completed snapshot remained available for queries. The bounded rescan above used a smaller declaration payload. The standalone package executable opened a fixture through the native folder picker and indexed with WebView2 in offline mode and no development server. A synthetic CLI export returned schema 2 and one indexed file. Scan and export output passed checks for the fixture root, a source-comment sentinel, and a fabricated credential.

The public references informed specific workflow choices. SciTools exposes incoming and outgoing dependencies and the associated references, so the bounded map keeps its scope while the paged results reach more evidence. Sourcegraph distinguishes search-based and index-backed navigation, so Explorer keeps the result category visible. W3C describes status announcements without moving focus and reflow around two-dimensional content. Microsoft distinguishes Windows **Text size** from display scale, so the check used Accessibility settings and observed WebView2's viewport. The private visual reference Page still denied access. [SciTools Dependencies](https://documentation.scitools.com/graphs/Dependencies.html) · [Sourcegraph Code Navigation](https://sourcegraph.com/docs/code-navigation) · [W3C Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) · [W3C Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) · [Microsoft Text scaling](https://learn.microsoft.com/windows/apps/develop/input/text-scaling)

### Commands and preview artifacts

The contributor checks ran from a clean detached checkout. The commands were `npm ci`, `npm test`, `npm run build`, `cargo fmt --all -- --check`, `cargo check --workspace`, `cargo clippy --workspace --all-targets -- -D warnings` and `cargo test --workspace`. The default workspace tests exclude the ignored live public GitHub case. The preview script `pwsh -NoProfile -File scripts/windows_release.ps1` built the locked release CLI, ran `npm run tauri build -- --no-bundle`, audited both executables for local build paths, and bundled NSIS. The export check used `strata scan ROOT` and `strata export ROOT NEW_FILE` with a disposable local data directory. [Contributor checks](../CONTRIBUTING.md#local-verification)

The NSIS recipe lists the desktop executable as the app payload. Generated Tauri capabilities are empty, and the renderer's CSP limits connections to IPC. The installer is unsigned. It uses the existing WebView2 Runtime or downloads the bootstrapper when the runtime is missing. This pass exercised the renderer offline with the runtime installed. [Tauri Windows Installer](https://v2.tauri.app/distribute/windows-installer/)

| Artifact | SHA-256 |
|---|---|
| strata.exe | A14031D1A463A0524FBF40EE230FAD518C1FDBA1ED06C548D1630F985E7207BA |
| stratigraph.exe | 254A76F181226A082C738393D99CE3D5B10B6BED4E0546E23B38D8F814E94E8A |
| StratiGraph_0.1.0_x64-setup.exe | B5472F49C7F71D48B6ED087BABC12A6B2E0BB04A9ECA6B3217B0623F06E769DC |

### CLI benchmark

`python scripts/windows_benchmark.py` ran the release CLI three times against fresh temporary indexes. Each fixture contains 1,000 synthetic Rust files (32,890 bytes). Each run scans, queries five known names four times, appends a declaration to one file, refreshes, and searches for that declaration. The times include process startup and JSON output. Each measured scan, warm search p95, and refresh met the proposed targets of 30 s, 200 ms, and 2 s.

| Run | Cold scan ms | Warm search p95 ms | Refresh ms | Mutation search ms | Peak working set MiB |
|---|---:|---:|---:|---:|---:|
| 1 | 544.93 | 124.63 | 524.50 | 125.62 | 11.43 |
| 2 | 551.51 | 118.97 | 500.20 | 114.64 | 11.43 |
| 3 | 636.27 | 154.36 | 496.02 | 105.74 | 11.47 |

Warm samples in query order, in milliseconds.

- Run 1 — 124.63, 113.41, 113.84, 109.79, 115.81, 116.84, 119.06, 122.52, 111.49, 117.51, 114.59, 108.01, 108.34, 111.72, 110.10, 114.70, 136.09, 122.17, 121.13, 112.40.
- Run 2 — 115.26, 111.23, 111.13, 110.52, 110.70, 118.97, 120.73, 114.66, 112.08, 110.92, 108.14, 113.53, 110.69, 112.70, 112.69, 112.35, 114.45, 115.62, 114.38, 111.61.
- Run 3 — 126.55, 125.37, 125.92, 127.35, 133.68, 131.09, 119.91, 127.41, 116.13, 118.98, 120.53, 138.33, 145.32, 130.85, 154.36, 171.01, 124.17, 120.41, 110.03, 102.24.

## Remaining gates

| Area | Concrete dependency |
|---|---|
| M3.03 | Optional semantic import remains deferred. It needs a supported format decision and independently reviewed revision and span fixtures. |
| M6A.02, M6B.01 | Optional graph and defect studies need independently reviewed labels or comparable graph projections. The encoder track needs approved weights, rights, hardware limits, and a reviewed query set. |
| M6C.02, M6D.01 and M6 exit | The optional loopback provider needs compatible weights and a selected provider. The full offline gate needs a clean system with outbound networking blocked. WebView2 offline testing covers the renderer. |
| DX.03, DX.04 | Private-branch acceptance needs a disposable read-only credential and a test repository with revocation access. Live Gemini acceptance needs a test key and independently labeled answers. |
| WB.01, WB.04, WB.05 | The private visual brief still denies access. Full reference and product review need access to the brief. |
| WB.06 | Optional narration needs an agreed local voice and transcript approach. Product telemetry, runtime tracing, and usage analytics are deferred under the workbench plan. |
| M7 | A clean Windows installation, upgrade, data removal and uninstall require a separate test system. This Windows Home host does not have Windows Sandbox. Host-wide offline and complete assistive-technology coverage across the declared release scope remain open. Public scope, signing, licensing, third-party notices and distribution need owner decisions. |
