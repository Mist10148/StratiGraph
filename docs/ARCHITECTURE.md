# Desktop and analysis architecture

[StratiGraph](../README.md) / [Product requirements](../PRD.md)

The first implementation should keep repository access in Rust. A React component can ask for a page of results without receiving filesystem or SQL access.

```text
React + TypeScript  <---- commands and job events ---->  Tauri 2
                                                           |
CLI (M2+) ------------------------------------------> Rust runtime
                                                           |
                                              indexer / language adapters
                                                           |
                                              SQLite snapshots and search
```

## Following a scan

1. Tauri opens a folder picker. Rust validates the selection and returns a repository ID. Scope later commands to that ID.
2. React invokes `start_scan`. The runtime rejects a duplicate scan or returns a job ID immediately. Workers send bounded progress and diagnostic events tagged with the job ID.
3. A single writer stages files, declarations and diagnostics. On success it commits the snapshot and active pointer together. Only then emit `SnapshotPublished`.
4. React requests a page of symbols for that snapshot. For a selected span, Rust checks the current file hash and byte boundaries before returning text. Convert UTF-8 byte offsets to display coordinates before highlighting in JavaScript.
5. On `cancel_job`, check cancellation between discovery, parsing and write units. If cancellation wins before commit, discard staging and report cancellation. If commit already won, report the published snapshot. Recover missed events through `job_status`.

Treat all webview inputs as untrusted. Validate IDs, page sizes and repository ownership in Rust. Render repository text as text. Keep provider credentials out of the frontend.

## M2 implementation

SQLite schema 2 adds measurements, structures, sites and suppressions in the per-project index. A site ID doubles as its evidence ID. Non-null targets identify resolved edges. Composite foreign keys bind both file endpoints to the snapshot. Candidate declarations remain embedded in site JSON and have no independent graph edges. File rows supply paths and BLAKE3 fingerprints. The single writer resolves the collected metadata before replacing the active snapshot. Syntax trees and source buffers are temporary.

SQLite schema 5 adds the nullable commit ID and metric definition version to snapshots. The working snapshot retains its own refresh and suppression lifecycle. Historical indexing reads tracked blob bytes through a Git object-only reader, then uses the same parser, writer and resolver. Each successful historical job publishes atomically and retains up to eight historical snapshots. Snapshots are indexed under the selected project and can be removed with its index. Historical evidence looks up the stored revision and checks the stored file hash against blob bytes before returning text. Graph comparison reads both snapshot identities and both projections in one SQLite read transaction.

Both clients call Store operations. Analysis reads one SQLite transaction, reconstructs the resolved import projection and computes iterative SCCs, distinct neighbors and cycle witnesses. Each view query constructs a new snapshot and filter projection. No graph cache survives publication. Tauri dispatches reads off the event loop, returns a bounded neighborhood or a page of findings, and validates the scope of suppression changes. The desktop checks for replacement on focus. The CLI reads the latest published snapshot. See the [JSON contract](../README.md#windows-cli).

## M3 refresh and comparison

Schema 3 introduces a per-file parse cache. Schema 4 stores versioned similarity results through the snapshot analysis contract. Fresh scans populate both. Refresh discovers and fingerprints every supported file again. Only matching relative paths, hashes, settings, grammar registry, resolver and cache format can reuse parse records. Missing or unreadable payloads are reparsed. Renames are counted as candidate matches between unique lost and added hashes. Resolution, search, metrics, SCCs and similarity are rebuilt from the resulting inputs.

The publication transaction reconciles new suppression keys against versioned evidence and drops obsolete rows. Earlier snapshot-only decisions are not carried forward. Desktop and CLI use the same typed scan jobs or synchronous Store operations. See [M3 verification](M3_RESULTS.md) for the comparison contract.

## Repository wiki

The wiki reads the same completed SQLite snapshot as Explorer and Architecture. Its directory and file queries return bounded guides and evidence links. Type cards group observed declarations and scopes. A static call path follows a uniquely resolved callee until a branch, cycle, unresolved step, or depth limit. The desktop watches selected local roots and debounces changes into the existing refresh job after the initial scan.

A selected GitHub branch is checked periodically. Rust resolves its head to a commit, downloads a bounded archive, and stages supported regular files in application data using hashed cache names. The archive supplies logical paths for indexing and cannot select disk paths. Indexing reuses the parser, writer and resolver. The cache is complete before SQLite publishes the snapshot. Source inspection reads from the matching revision and verifies the stored content hash. The last GitHub selection can reopen from its cached index after restart.

Wiki Q&A searches declarations in Rust. For an optional Gemini request, the desktop holds the serialized payload in memory until the user approves its one-use preview for that repository and snapshot. Gemini returns text and citation IDs. The renderer opens those IDs as existing source evidence. See the [privacy contract](PRIVACY.md#repository-wiki-and-github).

## Planned workbench projections

The [workbench plan](WORKBENCH_PLAN.md) builds on the same Rust runtime and published snapshots. Rust owns the scope, evidence lookup, and derived results. Tauri exposes bounded typed queries, and React owns selection, layout, and accessible interaction.

- **Workspace context.** Scope every request to a repository and published snapshot. Comparisons carry both snapshot IDs. Validate file, entity, and evidence ownership in Rust. On refresh, keep the previous view usable until publication. Only carry selection forward when there is supported identity evidence. Never retarget an older evidence link to a newer snapshot.
- **Walkthrough and change story.** Project steps from resolved reference sites, and story entries from existing snapshot comparisons and impact queries. Return evidence IDs, direction, coverage, and a stop or truncation reason. Keep uncertain links and Git co-change distinct from resolved static dependencies. Read both sides of a comparison consistently before computing compatible deltas.
- **Metrics.** Project file and module rows from existing versioned measures. Return units, scope, coverage, aggregation method and denominators where applicable. Preserve unavailable values and emit gaps for incompatible history samples. Frontend visuals use these records without recalculating analysis.
- **Saved investigations and export.** Plan local repository-scoped storage for notes, questions, answers, pinned snapshot and evidence references. Keep user records separate from derived analysis. On deletion or eviction, show affected links as unavailable. Use the shared source hash and ownership checks on every evidence open. Apply a local export preview and existing hosted consent controls, including any future hosted narration.

### Implemented workbench storage and projections

- Explorer queries return bounded pages from the selected repository database. Search distinguishes exact indexed definitions, other indexed names, paths, and locally resolved sites. Refresh rebinds the selection by relative path and exact qualified name and kind. Original file IDs and spans remain bound to the old snapshot.
- The walkthrough starts at a snapshot-owned declaration. Rust follows indexed sites inside the entry and target spans. It limits the number of entry calls and steps and uses the same source hash check as Explorer.
- Revision comparisons count changed modules before truncating the detail lists. Metrics read versioned per-file values through a SQLite read transaction and compare retained revision points only when producer and scan settings match.
- Schema 6 keeps user-authored investigations and note links in the repository database. Citations retain the original snapshot, file ID and source span after index eviction or removal. The source reader still checks the recorded hash whenever the cited snapshot is available.
- The walkthrough export uses the exact preview returned by Rust. The save request recomputes it for the same snapshot and path and uses a native file picker. It writes to a new text file outside the analyzed root.

## Proposed modules

Start with modules in one stable Rust crate if useful. Split packages as responsibilities grow. Use Tree-sitter grammars for syntax, ignore rules for discovery, BLAKE3 for fingerprints and rusqlite with FTS5 for search. Later candidates include clap, petgraph and git2. Verify dependencies in small builds before pinning versions.

| Package | Responsibility |
|---|---|
| strata-core | Typed domain records, errors, config, evidence and contracts |
| strata-languages | Language registry, versioned extraction, capability diagnostics |
| strata-indexer | Root selection, discovery, limits, hashing, orchestration |
| strata-resolver | Language-aware scope/import rules and optional existing semantic index ingestion |
| strata-store | SQLite migrations and transactional publication, read APIs and FTS |
| strata-graph | Typed graph projections, neighborhoods and traversals |
| strata-analysis | Metrics, rules, findings, evidence-linked recommendations |
| strata-git | Read-only Git access, change aggregation and snapshot extraction |
| strata-ml | Feature pipeline, dataset, training, artifact persistence and inference |
| strata-runtime | Engine facade, bounded jobs, cancellation, command/query/events |
| strata-explain | Bounded retrieval, deterministic summaries, optional local/hosted explanation provider abstraction, privacy gate |
| stratigraph-desktop / stratigraph-cli | Presentation and command-line interface. No independent analysis logic |

Dependencies flow from UI/CLI to runtime to services to core. Services communicate normalized records. Keep parser and DB concrete types inside owning modules. Explain receives only bounded evidence objects selected by runtime. It cannot query unrestricted source, execute tools or write analysis records. Avoid circular crates. A single crate with modules during M1 is acceptable if boundaries remain clean and extraction is documented.

## Identity and evidence

Use typed IDs and serializable structs. Source positions are UTF-8 byte ranges, validated against indexed content. UI line/column 1-based with encoding explicitly defined. Record repository-relative normalized paths and content hashes. No absolute source paths in exports by default.

- `RepositoryId`, `SnapshotId`, `FileId`, `EntityId`, `EvidenceId`, `FindingId`, `FeatureSetId`, `ModelRunId`.
- `SourceSpan { file_id, content_hash, start_byte, end_byte, start_line, end_line }` (half-open byte range).
- `Evidence { id, snapshot_id, status, producer, producer_version, method, spans, entities, limitations }`.
- `Finding { id, snapshot_id, rule_id, rule_version, scope, severity, status, summary, evidence_ids, recommendation, suppression_state }`.
- `Prediction { model_run_id, feature_schema, snapshot_id, target_definition, input_scope, score, score_semantics, explanation, limitations }`.
- `ScanReport { completeness, discovered, indexed, skipped_by_reason, parse_failures, unresolved_counts, durations, coverage_by_language }`.

Deterministic identities within a snapshot use normalized path, scope, entity kind, qualified name and an appropriate disambiguator (span or signature as needed). A cross-revision match is a separate record with method and certainty. Do not claim IDs survive renames automatically. Maintain references to complete snapshots and support explicit partial scans with limitations. Never publish cancellation or corruption as success.

## Indexing stages

M1 covers discovery, declaration extraction, storage and publication. Add resolution and graph projections in M2 and incremental refresh in M3.

1. Canonicalize root and validate limits. Never follow symlinks by default or paths outside root. Honor ignore files and explicit excludes. Record skips and errors.
2. Discover candidate files. Bounded sizes/counts/bytes. Detect language, encoding, binary. Hash original bytes before parsing and capture timestamp/size.
3. Parse supported source (bounded per-file tasks). Emit declarations, scopes, source locations, imports and reference sites at stated levels. Collect parser diagnostics. Do not interpret documentation as executable instructions.
4. Resolve via explicit lexical and import rules. A bare name match is never enough for a resolved edge. Record candidate lists/unresolved with reasons. Optional semantic index checks actual snapshot identity.
5. Normalize graph nodes/edges. Compute metrics over named projections. Record evidence with producer versions.
6. Stage immutable snapshot and diagnostics in storage. Publish active pointer within transaction only when required stages finish. Keep prior complete snapshot after failure/cancel.
7. Notify UI with completion event and stable snapshot. Pagination for search/graphs.
8. Debounce local changes into refresh and compare file hashes. Rebuild references and publish the current index. GitHub refresh resolves an exact commit before indexing.

## Storage

Use local application-data directory with per-repo identity. SQLite write serialization and migrations with foreign keys, prepared queries and indexes. Snapshot retention configurable. Don't copy all source by default. Read source on demand, verify fingerprint and mark stale. During first MVP, full rescans are acceptable. Don't simulate incrementality.

Proposed logical tables follow. Use composite keys to enforce snapshot ownership.

```text
repositories(id, root, display_name, config_hash, active_snapshot_id)
snapshots(id, repo_id, revision_or_workspace_fingerprint, scanner_version, resolver_version, state, created_at, coverage_json)
files(snapshot_id, id, path, content_hash, size, language, parse_status)
entities(snapshot_id, id, file_id, kind, scope, qualified_name, signature, start_byte, end_byte)
reference_sites(snapshot_id, id, source_id, name, span, status, resolution_method)
reference_candidates(snapshot_id, site_id, target_id, reason)
edges(snapshot_id, source_id, target_id, kind, evidence_id, status)
evidence(snapshot_id, id, method, producer_version, spans_json, limitations)
metrics(snapshot_id, entity_id, metric_id, definition_version, value)
findings(snapshot_id, id, rule_id, rule_version, severity, status, summary, suppression)
finding_evidence(snapshot_id, finding_id, evidence_id)
history_commits, file_changes, entity_revision_matches, feature_sets, datasets, model_runs, predictions (later)
```

FTS5 index names, qualified names, file paths and optional signatures. Escape or safely parse user FTS syntax, parameterize SQL, bound page size. If the selected SQLite build lacks FTS5, implement a tested bounded deterministic search fallback and document the limitation. Verify cascades/retention do not remove active snapshot or leave dangling records. Reports include schema versions.

## Graph projections

Nodes: Repository, Package, Module, File, Function, Method, Type (Struct/Class/Enum), Trait/Interface, Test and ExternalPackage when supported.

Edges: CONTAINS, DEFINES, IMPORTS, REFERENCES, CALLS, IMPLEMENTS, DEPENDS_ON, TEST_ASSOCIATION, CO_CHANGED_WITH. Edges store type, direction, endpoints, evidence, snapshot and status. Direction for dependency: consumer → provider. Candidate reference site relationships stored separately from resolved edges. Historical co-change is separate from dependency.

Use a directed multigraph (or canonical edge table + in-memory projection) with explicit filters. Graph caches keyed by snapshot and projection. Compute SCC on chosen resolved import/dependency projection, not on containment or co-change. Reverse traversal from provider to consumers. Avoid infinite loops and expose depth/size truncation.

## Proposed runtime operations

These operations describe the shared engine. Expose only the commands needed by each client.

```text
open_repository(path, config), start_scan(repo), cancel_job(job), job_status(job)
list_files(snapshot, page), search_symbols(snapshot, query, page), read_source(span)
graph_neighborhood(snapshot, entity, filters, limits), list_findings(snapshot, filters, page)
impact(snapshot, target, depth, limits), compare_snapshots(base, head)
train_model(dataset, config), import_model(path), predict(model, snapshot, scope)
retrieve_evidence(snapshot, scope, query, limits), summarize_evidence(evidence_ids), later preview_explanation_payload and explicitly approve/send/cancel a scoped explanation request
```

Typed bounded jobs report repository and job identity, progress, cancellation, publication or failure. The CLI and Tauri share the Rust history, impact and compare APIs. Tauri dispatches reads on blocking workers and runs revision indexing through the same cancellation and publication boundary as a working scan. The CLI exposes scan, refresh, search, analyze, export, history, impact and diff. JSON reports have a version and operational errors use nonzero exit codes.
