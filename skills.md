# StratiGraph engineering skills

Use this handbook with [AGENTS.md](AGENTS.md). Each workflow gives a starting point, a way to exercise the change and evidence to retain. The [phase checklist](tasks/phase_tasks.md) owns completion status. Examples below describe proposed tests.

| When the change touches | Workflow | Task IDs |
|---|---|---|
| Requirements, guides or task status | [Maintain the specification](#maintain-the-specification) | All phases |
| Cargo, Tauri, React or CI | [Bootstrap the desktop](#bootstrap-the-desktop) | M1.01–M1.02 |
| Folder access, limits or cancellation | [Scan safely](#scan-safely) | M1.03–M1.05 |
| Syntax, names or source highlights | [Verify source spans](#verify-source-spans) | M1.06, M1.08, M3.02–M3.03 |
| SQLite, search or refresh | [Publish a snapshot](#publish-a-snapshot) | M1.07–M1.08, M3.01 |
| Views, commands or events | [Connect a desktop workflow](#connect-a-desktop-workflow) | M1.09, M2.03 |
| Resolver, graph or findings | [Check structural evidence](#check-structural-evidence) | M2.01–M2.03, M3.04 |
| Git, impact, CLI or reports | [Reproduce a comparison](#reproduce-a-comparison) | M2.04, M4.01–M4.04 |
| Features, models or retrieval | [Evaluate a model](#evaluate-a-model) | M5.01–M5.04, M6A.01–M6B.01 |
| Summaries or provider requests | [Test explanation boundaries](#test-explanation-boundaries) | M6C.01–M6D.01 |
| Performance, packaging or upgrades | [Verify a release](#verify-a-release) | M7.01–M7.03 |

## Maintain the specification

1. Find the affected [PRD row](PRD.md) and follow the [requirement index](tasks/phase_tasks.md#requirement-index) to the task. Preserve existing IDs when moving text.
2. Edit the owning guide first. Update related acceptance checks, capability claims and links where the change affects them. Keep the [roadmap](docs/ROADMAP.md) concise.
3. Resolve relative links from the containing file using the exact tracked case. Check heading fragments, table boundaries, code fences and whitespace. Compare the FR IDs in both tables when requirements change.

For example, changing search normalization affects FR-05 and M1.08. Add cases for ambiguous names and paging. Update the capability guide only when support changes.

## Bootstrap the desktop

Start with the [runtime boundary](docs/ARCHITECTURE.md). Prove one round trip from React through Tauri to real runtime configuration. Keep the Rust domain independent of desktop, parser and database types. A module is sufficient until a separate package has a concrete consumer.

Record the tested toolchain, package manager, lockfiles and exact launch commands. Verify an empty project window in development and in a production build without a development server. Record the actual platform and any checks that need a graphical session.

## Scan safely

Use a disposable fixture with an ignored directory, a binary, a file at the size cap, a file one byte over it and a link to a harmless file outside the root. Check that the external file is never read. Test deletion and path replacement between discovery and opening.

Run with a deliberately small queue. Pause a worker, request cancellation and release it. Assert one terminal event for the job, bounded progress updates and a consistent active snapshot. Compare input hashes and reconcile counts by skip reason. Record any platform-specific cases that could not run.

## Verify source spans

Use original bytes and independently labeled declarations. For the UTF-8 text below with an LF after the first line and no trailing newline, the declaration occupies bytes `[6, 19)` and begins at line 2, column 1.

```rust
// π
fn parse() {}
```

Repeat with CRLF. The byte range shifts to `[7, 20)` and the display position stays the same. Add a multibyte character on the same line before a declaration to catch byte versus JavaScript string indexing errors. Verify the selected text in the rendered viewer.

Test two declarations with the same name in different scopes. Retain diagnostics for malformed syntax. For imported semantic data, check file identity, revision, encoding and bounds before accepting spans. Report tested constructs in [Capabilities](docs/CAPABILITIES.md).

## Publish a snapshot

1. Publish snapshot A. Save a query result, the active ID and coverage. Start B with a changed declaration in a disposable copy.
2. Inject cancellation and a write failure separately before commit. Reopen SQLite after each case. A must remain searchable and staged records must stay invisible.
3. Let B commit, then cancel. Verify the terminal result agrees with the active pointer. A stale hit from A must never highlight changed bytes in B.
4. Compare incremental output against a clean build after rename, deletion and configuration changes. Normalize run-specific IDs consistently and retain paths, spans, edge direction, diagnostics and coverage in the comparison.

Check query ordering across pages, empty and malformed queries, foreign keys and recovery after migration. Save the failing mutation sequence for regression tests.

## Connect a desktop workflow

Trace one action through the [interface states](docs/UI_UX.md), typed command, Rust validation, job event and rendered result. Validate repository ownership and bounds in Rust. Keep credentials, raw database access and arbitrary filesystem operations outside the webview.

Start a scan in project A, switch to B and deliver a delayed event from A. Verify B keeps its own status, results and selection. Reconnect the view and recover job state from the runtime. Exercise error recovery, keyboard focus, resizing and both themes. Capture the reproduction sequence with sanitized data.

## Check structural evidence

Use the [graph example](docs/CAPABILITIES.md) with resolved imports A → B, B → A and C → A. Expect one two-node cycle, two distinct incoming neighbors for A and reverse impact from B reaching A before C.

Add a duplicate edge, an ambiguous call and a historical co-change. Verify none changes the distinct dependency counts. Trace a cycle back to its source spans. Check that unsupported measurements remain unavailable and that suppressing a finding preserves its evidence.

For similarity, compare a copied fragment, a renamed variant and unrelated boilerplate. Verify candidate pairs with the published token rules and threshold. Retain both spans and the measured similarity.

## Reproduce a comparison

Build a controlled local Git history with a rename, a merge and a dirty working tree. Hand-label expected changes and document the merge and rename policy. Read historical trees directly. Compare HEAD, index and working files before and after analysis.

Run desktop and CLI queries against the same snapshot pair. Compare normalized JSON, schema version, coverage, limits and evidence. Exercise an incompatible metric version and a missing revision. Check standard error, exit status and exported paths. Keep deterministic dependency paths separate from historical and predicted rankings.

## Evaluate a model

Follow the [evaluation protocol](docs/EVALUATION.md). Freeze the candidate set, feature cutoff, target horizon, lineage groups and split hashes before training. Test rejection of overlapping events and future-derived inputs. Fit preprocessing on training data alone.

Compare the candidate and simple baseline on the same held-out examples. For retrieval, include full-text and token search. For neural ranking, include the strongest classical result. Record cohort sizes, missingness, seeds, quality metrics, resource use and limitations, including negative results.

Reload a trusted artifact and compare predictions within a documented tolerance. Reject checksum, tokenizer or schema mismatches. Verify the core workflow without the artifact. Keep illustrative fixtures separate from measured evaluation results.

## Test explanation boundaries

Use a bounded evidence set, fabricated credentials and a controlled test transport. Follow the [privacy contract](docs/PRIVACY.md). Keep the deterministic summary available throughout.

| Scenario | Expected hosted requests | Expected behavior |
|---|---|---|
| Disabled, missing key, consent denied or local model fails | 0 | Preserve local evidence |
| Destination or payload changes after approval | 0 | Require a fresh preview and approval |
| One approved request times out | 1 | Surface the error without retrying |
| Approved response cites an unknown ID | 1 | Reject the unsupported claim |

Inspect logs for sensitive data and compare analysis records before and after. Review whether each accepted claim is supported by its cited evidence. A valid ID alone cannot establish support.

## Verify a release

Use the [M7 checklist](tasks/phase_tasks.md#m7-release-readiness) for the declared scope. Record revision, platform, fixture size, hardware, cache state and raw timings. Separate measured results from proposed targets.

Install the packaged build on a clean system without the development server. Exercise offline launch, indexing, restart, upgrade, index removal and uninstall. Verify source integrity, retained data and accessibility. Attach artifact hashes, tested configurations and known limitations to the release record.
