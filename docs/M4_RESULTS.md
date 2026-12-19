# M4 history and impact verification

[M4 checklist](../tasks/phase_tasks.md#m4-history-and-impact) · [Evaluation](EVALUATION.md)

## Read-only history

M4.01 / FR-16 uses the local SHA-1 object database at the selected root. Revision selection accepts a full commit ID or resolves HEAD once for the window. Detached HEAD and loose or packed HEAD refs are supported. Standalone folders retain source analysis. External object stores, linked metadata, linked worktrees and other object formats are outside the current history scope.

`git.first-parent.v1` walks newest to oldest along first parents and records up to 200 commits, including excluded rows. It skips merge diffs to avoid double-counting integrated changes. The root commit is compared with an empty tree. A shallow boundary displays an exclusion instead of treating its contents as initial additions. Bulk commits exceeding 100 changed entries before rename matching, trees exceeding the entry/depth budget and unsupported paths exclude the entire commit. Oversized commit or tree objects return an error. The limit is 1 MiB per commit, 4 MiB per tree, 25,000 tree entries per diff and 64 levels of tree nesting. The object directory preflight allows up to 100,000 entries.

An unambiguous one-to-one move of identical regular blob IDs is a rename. Edited moves and ambiguous copies remain additions and deletions. Renames count under the destination path for that commit. The window keeps literal paths instead of merging historical file identities. Text churn sums added and deleted lines. NUL-containing files, invalid UTF-8, gitlinks and other non-regular entries retain change records with unavailable line counts. Blobs above 512 KiB and changes exceeding the remaining 32 MiB window diff budget also retain unavailable line counts. A file's total churn is unavailable when any contributing count is unavailable.

Eligible commits are the rows without exclusions. Pair support counts eligible commits changing both paths and the union counts eligible commits changing either path. Jaccard is support divided by the union. Results include supporting commit IDs and the number of eligible commits. Binary and submodule paths contribute occurrence evidence when their commit is eligible.

`cargo test -p strata --locked --test history` passed four tests on Windows. The history fixture walks a root, a rename with modification and deletion, a merge and a bulk commit. The independently calculated peer churn was 3 lines (+2/−1), and the anchor/peer association had support 1 and union 2. The test compares HEAD, the index and the dirty working file byte-for-byte. Another fixture checks that a missing shallow parent produces an exclusion.

## Impact, historical source and comparison

M4.02–M4.04 / FR-17–FR-19 share the same Rust queries in the CLI and desktop. The impact fixture in `engine/tests/impact.rs` has a diamond, a cycle, duplicate sites, an isolated file and an unresolved call. The oracle expects two direct consumers, one two-hop consumer, one unresolved site and no cycle return to the provider. Depth is limited to 1–12 and results to 1–200. Each step carries the snapshot-local evidence site, file hash, relative paths and span.

The historical index scans tracked regular blobs, uses configured name exclusions and source limits, and retains eight historical snapshots. The committed tree determines the tracked set. Working-tree ignore files are outside historical selection. File and declaration continuity uses path and declaration kind, qualified name and occurrence order. A unique identical hash among removed and added files is a possible move. Comparison shows observed changes within the indexed projection. Unsupported versions and differing selection policies withhold deltas, and partial coverage qualifies comparable results. See [Capabilities](CAPABILITIES.md#coverage-reporting).

The two-commit fixture in `engine/tests/history.rs` moves the dependency cycle from `a.rs`/ `b.rs` to `a.rs`/ `c.rs`. It checks two added and two removed relationships, both cycle witnesses, a one-line increase in `a.rs`, declaration changes, exact-content move candidates and incompatible metric versions. A separate test confirms a CRLF declaration span with multibyte text remains readable after HEAD advances and the worktree changes. Schema 4 migration preserves the working snapshot and refresh reuse.

## Windows acceptance

Run on Windows 11 x64 build 26300, Rust 1.99.1 MSVC, Node 24.11.1 and npm 11.6.2. The source/UI checkpoint is `078a386e6c105a0cd1c39403aae2a3197b55ef22`. The release executable used its embedded frontend. The captured Windows fixture has four tracked Rust files and a dirty edit in `a.rs`.

1. Index the two revisions from Evolution, select base and head using the dropdowns, and compare. Against the same snapshot IDs and limit, CLI and desktop showed one added declaration, two added and two removed relationships, one new cycle and one resolved cycle. The highlighted historical `added` function excluded the dirty edit. Escape closed the evidence dialog.
2. Query `a.rs` at the head snapshot in Impact and in `strata impact ROOT a.rs 4 50 snapshot:ID`. Both showed `c.rs` as the direct consumer, no transitive consumer and zero unresolved sites. Historical records were shown separately with the commit denominator.
3. Change only the test database's head metric version to `fixture.future`. Both clients reported incompatible versions and withheld the graph changes. Restore the test database version afterward. Confirm the historical selection survives app restart.
4. Switch between the light and dark themes, then resize to about 790 pixels wide. Evolution stacked its panels and retained the chosen pair. On a separate folder without Git, scan, open the source span in Explorer and trace the file from Explorer to Impact. An external edit triggered the stale-source warning. Impact and Evolution showed that local commit history was unavailable.
5. Run the revision index on a one-commit fixture of 1,800 Rust files with 120 generated functions per file. Cancel from the job footer. The job ended as Cancelled without a partial snapshot. Retrying from Evolution completed.

`cargo fmt --all -- --check`, `cargo check --workspace --locked`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test --workspace --locked`, and `cargo test --workspace --locked --offline` passed. The Rust suites had 35 passing tests. `npm.cmd ci`, `npm.cmd test` (two tests), `npm.cmd run build`, `npm.cmd run tauri build -- --no-bundle` and `cargo build --release --locked -p strata --bin strata` passed. Vite emitted the dependency's existing ignored `"use client"` directive warnings.

## Performance and limitations

Run the release CLI against this repository with normal Windows filesystem caching and an initially empty application index. Repeat three times. Measure the entire command, including process startup, SQLite work and JSON output. Snapshot indexing times come from the reports. The first query for each command was the first measured invocation in the series.

| Command inputs | Run 1 | Run 2 | Run 3 |
|---|---:|---:|---:|
| `history . 299f71e11fa1dba6f4a312dd3fc7b360ac28fa67 30 engine/src/store.rs` | 619.5 ms | 280.0 ms | 219.5 ms |
| `diff . 8889ae6ac12f2c99c8dde2e4aa7e1117fdd9baea 299f71e11fa1dba6f4a312dd3fc7b360ac28fa67 30` | 1095.3 ms | 996.0 ms | 997.9 ms |
| Base indexing, 27 files | 87 ms | 85 ms | 139 ms |
| Head indexing, 34 files | 115 ms | 108 ms | 139 ms |

Each history run scanned 30 eligible commits. No system-wide network isolation, non-Windows build, installer or accessibility tooling beyond keyboard and Windows accessibility inspection was verified. History is local and bounded. Git SHA-256, linked worktrees, external object stores, edited rename matching and parent-by-parent merge diffs are outside its current scope. JSON is the only M4 report format. It includes identity, coverage, relative paths and evidence, and omits source bodies, commit authors and messages.
