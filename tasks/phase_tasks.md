# StratiGraph phase tasks

[README](../README.md) · [Requirements](../PRD.md) · [Roadmap](../docs/ROADMAP.md) · [Contributing](../CONTRIBUTING.md)

**Progress** — See [M1 explorer results](../docs/M1_RESULTS.md), [M2 structural results](../docs/M2_RESULTS.md) and [M3 refresh results](../docs/M3_RESULTS.md) for verified scope, measurements and remaining limits.

| Phase | Outcome | Start when |
|---|---|---|
| [M1](#m1-local-rust-explorer) | Index, search and read Rust source | A Windows development environment is available |
| [M2](#m2-structural-analysis) | Trace dependencies and inspect findings | M1 passes the restart and cancellation tests |
| [M3](#m3-incremental-and-multilanguage-indexing) | Refresh safely and extend language coverage | M2 supplies a repeatable full graph build |
| [M4](#m4-history-and-impact) | Compare revisions and explain impact | M3 establishes stable snapshot comparisons |
| [M5](#m5-local-models) | Evaluate reproducible local predictions | M4 supplies versioned history and graph data |
| [M6](#m6-research-and-explanations) | Evaluate neural models, retrieval and explanations | M5 supplies frozen baselines for model comparisons |
| [Desktop wiki](#desktop-wiki-and-github-tracking) | Browse and refresh source-linked repository guides | Published snapshots, source evidence and refresh are available |
| [Repository workbench](#repository-workbench) | Connect guided exploration, change stories, statistics and saved investigations | The wiki and source inspection work. Each task names additional dependencies |
| [M7](#m7-release-readiness) | Package and verify the supported feature set | Release scope is declared and its dependencies pass |

## Working through the backlog

- Use the [PRD](../PRD.md) for acceptance criteria. Use the [requirement index](#requirement-index) to find the tasks for a particular FR. Task IDs stay stable when items move.
- Each checkbox represents one reviewable outcome. Keep implementation, tests and any changed contract together. Reference the ID in the commit or review, for example `M1.04 classify excluded files and report skip reasons`.
- Work in order within a phase unless a task names a separate dependency. Test each outcome as it lands. Reuse earlier fixtures in later phases. The first-week estimate in the roadmap is a planning aid.
- Check a task only after its expected behavior has been observed. Record the revision and evidence using the [completion record](#completion-record). Leave blocked work unchecked and record the missing input. For optional work, record a decision to defer with its reason and revisit condition.
- Run the phase exit checks on the integrated build. A failed check keeps that phase open. Optional research, provider credentials and model weights must never block offline releases. A scoped M1 preview may use the applicable M7 checks without claiming M2–M6.

## Rules for every phase

1. **Keep analysis read-only.** Run development commands only in StratiGraph's own trusted workspace. Never build, test, install dependencies from or execute hooks in a scanned project. Treat repository text as untrusted input.
2. **Keep work bounded.** Set limits for bytes, workers, queues, graph expansion and model loads. Report skipped work, truncation and cancellation. Keep the last usable snapshot available.
3. **Keep evidence traceable.** Carry the snapshot, producer version, scope, status and limitations into views and exports. Distinguish observed, derived, inferred, predicted and unresolved results. Display unavailable values explicitly.
4. **Protect private inputs.** Follow the [privacy contract](../docs/PRIVACY.md). Keep logs and fixtures free of credentials, absolute private paths and raw project contents. Test the core workflow with networking disabled.
5. **Test the actual client.** Follow [contributor checks](../CONTRIBUTING.md) as tooling becomes available. Test Rust, frontend types, UI behavior and packaged integration separately. Record what could not run.

## M1 Local Rust explorer

**Goal** — Open a folder without Git, scan it, search for a declaration and inspect its exact source span. Only Overview, Explorer and minimal Settings are visible. Follow the [architecture](../docs/ARCHITECTURE.md) and [interface guide](../docs/UI_UX.md).

### M1.01 Workspace and first window

- [x] Initialize a stable Rust workspace with a runtime independent of the desktop shell. Keep domain types free of Tauri, SQLite and parser types. Start with modules where separate crates add no value.
- [x] Connect a Tauri 2 shell to React and TypeScript. Prove a typed command round trip using actual runtime configuration. Restrict webview permissions to required commands.
- [x] Pin compatible dependencies and commit lockfiles. Document tested Windows prerequisites, package manager, clean installation, development launch and production build commands in the README.
- [x] Set up formatting, Rust checks, frontend type checking, tests and a production build in CI. Confirm a clean checkout opens the empty project state without keys or a running backend service.

### M1.02 Contracts and independent fixtures

- [x] Define typed repository, snapshot, file, entity and job IDs. Specify normalized relative paths, byte hashes, half-open UTF-8 spans and one-based display coordinates. Test serialization across the desktop boundary.
- [x] Define configuration defaults, validation errors and a scan report with counts, timings, coverage and skipped reasons. Distinguish a valid empty project from a failed scan.
- [x] Create a redistributable Rust fixture with nested modules, duplicate names, impls, traits, tests, malformed syntax, CRLF and non-ASCII text. Include ignored and unsupported paths.
- [x] Hand-label the expected paths, kinds, qualified names and byte slices. Keep expected values independent of the parser. Capture input hashes before and after each integration run.

### M1.03 Folder selection and access control

- [x] Let the user choose a folder or cancel without losing the active project. Validate existence, directory type and access. Show actionable failures for missing, inaccessible and invalid selections.
- [x] Canonicalize the root in Rust, assign a repository ID and bind subsequent requests to that repository. Reject foreign snapshot IDs, absolute child paths and traversal outside the root.
- [x] Recheck containment when files are opened. Test symlinks, Windows junctions, replaced paths and files removed during a scan. Report unavailable platform tests explicitly.

### M1.04 Discovery and limits

- [x] Respect ignore files and user exclusions. Skip VCS internals and generated output by default. Record separate reasons for ignored, binary, oversized, unsupported, unreadable and invalidly encoded files.
- [x] Start with the [proposed limits](../docs/EVALUATION.md) of 2 MiB per source file, 50,000 candidates and at most four parser workers. Choose and document cumulative byte and queue limits. Test exactly at and just above each cap.
- [x] Hash original bytes before parsing. Detect changes during reads, avoid unbounded allocations and return stable relative paths. Reconcile discovered counts with indexed, skipped and failed files.

### M1.05 Background runtime and cancellation

- [x] Implement open, start, status and cancel operations. Tag events with repository and job IDs. Suppress duplicate scans for one project and ignore events from superseded jobs.
- [x] Bound worker queues and throttle progress updates. Show totals only when known. Recover from missed events by querying status after the webview reconnects.
- [x] Check cancellation between discovery, parsing and write units. Test cancellation during each stage and race it against publication. Emit one terminal outcome matching the committed state.

### M1.06 Rust declaration extraction

- [x] Register a versioned Tree-sitter Rust grammar. Extract functions, impl methods, modules, structs, enums, traits and identifiable tests with enclosing scopes and qualified names.
- [x] Validate each range against the indexed bytes. Compare the exact extracted text to the independent fixture, including duplicate names and multiline declarations.
- [x] Retain usable declarations from malformed files with diagnostics. Document limits for macros, conditional compilation, generated code and dispatch in the [capability guide](../docs/CAPABILITIES.md).

### M1.07 Storage and publication

- [x] Create versioned SQLite migrations in the local application data directory. Store repository identity, snapshots, file fingerprints, declarations, diagnostics and coverage. Enable foreign keys and serialize writes.
- [x] Stage each scan separately. Publish the active pointer in the same transaction as successful completion. Label partial coverage explicitly. Never expose cancelled rows as a complete snapshot.
- [x] Inject a write failure and interrupt a scan before publication. Reopen the database, verify the previous snapshot and clean inactive staging safely. Test migration from an earlier fixture database.
- [x] Implement explicit rescan and confirmed removal of a local index. Verify deleting one index leaves its source, other projects and separately managed artifacts intact.

### M1.08 Search and source inspection

- [x] Index paths, names and qualified names. Define normalization and stable ordering. Use parameterized FTS5 queries or a documented bounded fallback. Test empty, quoted, malformed and oversized queries.
- [x] Page results with deterministic tie-breaking. Check that two equal names on different pages remain independently selectable and that switching projects clears stale results.
- [x] Read source on demand by snapshot and file ID. Check the hash and range before slicing. Convert byte positions to display coordinates without treating JavaScript string indexes as byte offsets.
- [x] Test edited, deleted and truncated files. Replace unreliable highlights with an explanation and a rescan action. Render source as plain text.

### M1.09 Integrated desktop workflow

- [x] Build Overview with root, snapshot age, status, counts and diagnostics. Keep the last complete snapshot labeled and browsable during rescans.
- [x] Build Explorer with a bounded tree, path and symbol search, line numbers, selection and inspector. Preserve focus and scroll position when switching panes.
- [x] Build Settings for exclusions, limits, capability inspection and confirmed cache removal. Persist validated settings and explain when a new scan is needed.
- [x] Exercise first launch, picker cancellation, scan failure, retry, empty results, keyboard-only navigation, resizing, both themes and restart. Verify the UI remains responsive under a full worker queue.

### M1 exit

- [x] Perform the [M1 acceptance exercise](../docs/EVALUATION.md) offline on the labeled fixture and a real local Rust repository. Record expected and actual symbols, stale warnings, cancellation, recovery and source hashes.
- [x] Publish reproducible launch steps, tested platform, measured scan and search times, known limitations and a development build. Claim only the constructs demonstrated by the fixtures.

## M2 Structural analysis

**Goal** — Start from a symbol or file and follow an evidence-backed relationship to its source. Preserve M1 search and reopening behavior.

### M2.01 Resolution and graph storage

- [x] Extend Rust extraction with scopes, imports and reference sites. Record the rule version, source span and candidate set for each site.
- [x] Resolve only supported unique lexical or import matches. Keep ambiguous names, macro-generated targets, external calls and dynamic dispatch unresolved with reasons. Test positive and negative cases independently.
- [x] Migrate storage to typed, directed edges with snapshot-scoped endpoints and evidence IDs. Reject dangling or cross-snapshot edges. Keep candidate links separate from resolved dependencies.
- [x] Build graph projections keyed by snapshot and filters. Invalidate cached views on publication. Verify dependency direction runs from consumer to provider.

### M2.02 Metrics and cycles

- [x] Version the definitions for physical lines, code, comments, blanks and approximate cyclomatic complexity. List counted Rust decision constructs and verify hand-calculated examples.
- [x] Count distinct inbound and outbound neighbors. Detect strongly connected components on resolved dependencies only. Produce a concrete cycle path including source evidence.
- [x] Test an isolated node, repeated edges, a self-loop and the cycle in the [capability example](../docs/CAPABILITIES.md). Verify containment and co-change edges cannot create dependency cycles.

### M2.03 Architecture and Analysis views

- [x] Add bounded neighborhood queries with depth, node and edge limits. Support package grouping, direction and type filters, expansion and visible truncation. Provide a keyboard-accessible list of the same relationships.
- [x] Connect each selectable edge to its rule, status and source span. Check the stale-source path from the graph as well as Explorer.
- [x] Create findings with versioned rule IDs, scope, severity, evidence and recommendation. Filter by rule, scope and certainty. Require a reason and scope for suppression, retain original evidence and allow reversal.

### M2.04 Initial CLI and export

- [x] Route scan, search, analyze and export through the shared runtime. Send structured JSON to standard output and diagnostics to standard error. Document exit codes and schema versions.
- [x] Include repository identity, snapshot, coverage, findings, evidence and limitations. Default to relative paths. Test malformed arguments, missing snapshots and export write failures.

### M2 exit

- [x] Cross-check desktop and CLI results on the same snapshot. Verify graph endpoints, expected cycles, metric values and suppression behavior after restart.
- [x] Record resolver precision, recall and unresolved counts against labeled cases. Update the supported construct matrix and publish a sanitized JSON example.

## M3 Incremental and multilanguage indexing

**Goal** — A refresh must produce the same semantic records as a clean scan of the same inputs. Keep full rescans available.

### M3.01 Invalidation and recovery

- [x] Compare path, hash, configuration, grammar and resolver versions. Track added, modified, deleted and renamed files. Treat watcher notifications as hints and reconcile missed events.
- [x] Rebuild changed scopes and affected dependents. Remove obsolete references, findings, graph caches and search entries. Fall back to a full scan when affected scope is uncertain.
- [x] Stage refreshes under the same publication rules as M1. Cancel a refresh and verify readers still see one consistent snapshot.
- [x] Compare normalized paths, symbols, spans, candidates, edges, diagnostics and metrics against a fresh build after each mutation. Exclude only documented run-specific fields such as timestamps and job IDs.

### M3.02 Adapter contracts and fixtures

- [x] Define a registry for language detection, grammar version, supported constructs, diagnostics and L0–L4 capabilities. Run common adapter tests against Rust before adding languages.
- [x] Add Python fixtures for nested functions, classes, import aliases, syntax errors and dynamic attributes. Document supported declaration and resolution rules.
- [x] Add JavaScript and TypeScript fixtures for exports, renamed imports, classes, type-only references and unsupported dynamic imports. Report coverage separately for each language.
- [x] Test a mixed repository. Prevent accidental cross-language matches by bare name. Show per-language coverage and skipped constructs in the desktop and CLI.

### M3.03 Existing semantic indexes (optional)

Deferred. No external index format is supported in this preview. Revisit when a producer, pinned format and matching revision fixtures are available for compatibility and rejection testing.

- [ ] Accept a user-selected existing index such as SCIP without launching a project tool. Validate format, size, revision or file hash, path containment, encoding and ranges.
- [ ] Preserve producer identity and distinguish imported facts from local inference. Test mismatched revisions, out-of-root paths, malformed records and disagreement with local resolution. Preserve local results on rejection.

### M3.04 Similarity and findings

- [x] Version token normalization, shingle size, minimum length, boilerplate exclusions and similarity threshold. Generate candidate pairs and verify with exact Jaccard similarity over normalized shingles.
- [x] Test exact copies, renamed variables, shared boilerplate and unrelated code. Expose both spans, score, threshold and method. Mark matches as candidates for review.
- [x] Reconcile suppressions after edits. Retain a suppression only when its documented scope still applies. Test a changed rule version and a deleted file.

### M3 exit

- [x] Run the clean-versus-incremental comparison for every supported adapter, including branch and configuration changes, missed events and recovery after cancellation.
- [x] Record refresh latency, invalidation scope and fallback reasons. Publish tested language levels and the decision on optional import support.

## M4 History and impact

**Goal** — Show why a change might affect a file and how two revisions differ. Distinguish static reachability from prior co-change.

### M4.01 Read-only Git history

- [x] Read local commits, trees and diffs without checkout, hooks or network access. Bound revision windows and bytes. Keep non-Git folders usable and flag shallow history.
- [x] Define handling for merges, renames, binary files, submodules and bulk changes. Build a small fixture with known commits for each case. Verify HEAD, index and working files remain unchanged.
- [x] Compute additions, deletions, change counts and pair support over a named window. Record the denominator for normalized association and explain excluded commits.

### M4.02 Impact paths

- [x] Traverse resolved dependencies in reverse from a selected provider. Deduplicate consumers, retain shortest explanation paths and bound depth and result count. Avoid returning the starting node through a cycle.
- [x] Show direct and transitive consumers, unresolved coverage and truncation. Keep historical co-change in its own ranking. Test a diamond graph, an isolated file and a cycle.

### M4.03 Snapshot comparisons

- [x] Index selected revisions with recorded adapter and rule versions. Match entities across revisions with a documented method and confidence. Surface uncertain renames separately.
- [x] Compare nodes, edges, cycles, coverage and metric deltas. Flag incompatible definitions and missing coverage before displaying comparisons. Distinguish unavailable values from zero.
- [x] Build Evolution and Impact views with revision selection and links to historical evidence. Read the selected revision's bytes for its spans. Never silently substitute working-tree source.

### M4.04 Reporting

- [x] Add CLI impact and diff commands with limits. Extend versioned JSON with base and head identities, path evidence, truncation and comparability flags. Test against earlier output fixtures.
- If adding Markdown or CSV, verify that the format preserves limitations and escapes untrusted content. Document included fields and redactions. M4 delivers JSON only, so this conditional check does not apply.

### M4 exit

- [x] Reproduce hand-calculated churn, pair support, reverse paths and graph deltas on the Git fixture. Compare GUI and CLI output, including an incompatible snapshot pair.
- [x] Demonstrate a dirty working tree remains unchanged and that the local explorer still works without history.

See the [Windows acceptance record](../docs/M4_RESULTS.md) for M4.01–M4.04 / FR-16–FR-19, fixture oracles, CLI and desktop parity, cancellation and recovery, and measured timings.

## M5 Local models

**Goal** — Measure whether a learned ranking improves on a simple baseline. Follow the [evaluation protocol](../docs/EVALUATION.md) before training.

### M5.01 Features and eligible datasets

- [x] Define the prediction event, anchor, candidate universe, label horizon and exclusions. For co-change, predict whether another eligible file appears in the same future event as the anchor.
- [x] Version feature names, types, units, missingness and cutoffs. Generate size, complexity, graph distance, fan-in, churn and prior support only from data available before the event.
- [x] Save source revision, dataset rights, lineage, exclusions, sampling policy, label counts and split hashes. Group duplicate projects, forks and rows from one event to prevent leakage.
- [x] Split chronologically for future events and by repository lineage for transfer tests. Fit preprocessing on training data only. Inject a future feature and overlapping split in tests and require rejection.

### M5.02 Baselines and training

- [x] Establish simple frequency, prior co-change and graph-distance rankings. Score the same candidates for every method. Record ties, negative sampling and class imbalance.
- [x] Train a seeded classical candidate on CPU with bounded resources, cancellation and progress. Tune on validation data only. Preserve the previous usable model after cancellation.
- [x] Freeze configuration before held-out evaluation. Report precision and recall at stated cutoffs, mean reciprocal rank, cohort counts, variance and latency. Show a baseline comparison even when the candidate loses.

See the [expanded model card](../docs/M5_HOLDOUT.md) for the new lineage holdout, limitations and deployment decision. See the [M5 experimental record](../docs/M5_RESULTS.md) for the target and feature contract, source pins and licensed pilot inputs, frozen splits, controlled failures and held-out results.

### M5.03 Artifact registry and inference

- [x] Store model identity, task, checksum, feature schema, preprocessing, training manifest, version, metrics and limitations together. Use bounded, non-executable formats from trusted sources.
- [x] Test export and reload against fixed inputs with a documented numeric tolerance. Reject corrupt, incompatible, oversized or incomplete artifacts before activation.
- [x] Implement import, inspect, select, disable and delete in ML Lab. Show the reason when data, features or a compatible model are absent. Verify ordinary search still works.

### M5.04 Anomalies, clusters and ranked candidates

- [x] Compare anomaly scores with a simple robust baseline using reviewed or injected cases. Show the comparison cohort and contributing measurements.
- [x] Compare seeded clustering with simple feature neighbors. Report stability and silhouette where defined. Avoid attaching unreviewed architectural or defect labels to clusters.
- [x] Add a separate co-change ranking to Impact with anchor, target, candidate coverage and model card. Preserve deterministic paths even if inference fails.

### M5 exit

- [x] Recreate a run from its manifest, verify split isolation and compare reloaded predictions. Record genuine held-out baseline and candidate results with resource use.
- [x] Publish a model card with intended use, limitations and failure cases. If data is insufficient, record the missing evidence and leave prediction unavailable. Synthetic tests alone cannot close the evaluation task.

## M6 Research and explanations

**Goal** — Evaluate each experiment independently. Record negative results. Keep optional providers and research dependencies separate from the core build.

### M6A.01 Neural comparison

- [x] Reuse the M5 frozen features, candidate sets, splits and strongest classical baseline. Verify Burn on CPU with a tiny known input before training.
- [x] Train a small multilayer perceptron with recorded architecture, loss, imbalance strategy, optimizer, seeds and early stopping. Tune on validation data and check cancellation and artifact reload.
- [x] Compare held-out ranking quality, memory, training time and inference latency. Publish a model card and explain whether any measured gain justifies deployment. Retain the simpler model if it performs as well.

### M6A.02 Defect and graph studies (optional)

- [ ] For defect research, define label provenance, review criteria and temporal cutoff. Audit a sample independently. Mark keyword-derived labels exploratory. Defer predictive claims if labels cannot be verified.
- [ ] For graph learning, freeze snapshot projections, node features, eligible edges, target and split manifest. Exclude future edges. Compare against graph statistics and a simpler model using identical data.
- [ ] Record a separate decision for each study with sample sizes, uncertainty, cost and known confounders. Keep defect and co-change targets distinct.

### M6B.01 Local encoder (optional)

- [ ] Check rights, supported languages, runtime compatibility, memory budget and input limits. Import trusted weights and tokenizer together with version and checksum. Do not download automatically.
- [ ] Chunk symbols with stable source references. Check vector dimensions, finite values and cache invalidation after edits, tokenizer changes or model replacement.
- [ ] Evaluate a reviewed query set against full-text, token and graph retrieval. Report recall at a stated cutoff, reciprocal rank, false matches, latency and memory. Disable the encoder and verify normal search remains available.

### M6C.01 Deterministic evidence summaries

- [x] Retrieve a bounded set of snapshot-specific records by evidence ID. Respect exclusions, scope and byte limits. Give the explanation component access only to this set.
- [x] Produce a deterministic summary with links to source spans, methods, uncertainty and missing evidence. Verify the same input yields the same summary offline without credentials.
- [x] Test empty, stale, mixed-snapshot and contradictory evidence. Abstain when support is missing. Verify summaries cannot write findings, update graphs or execute repository instructions.

### M6C.02 Loopback provider (optional)

- [ ] Require M6C.01. Keep local generation disabled by default. Restrict the endpoint to an explicitly configured local provider with bounded requests, timeout and cancellation.
- [ ] Validate structured claims and citations against supplied evidence IDs. Reject fabricated citations and malformed output. Review whether cited evidence actually supports each claim.
- [ ] Simulate unavailable weights, hostile repository text, timeout and cancellation. Return the deterministic summary without sending data elsewhere.

### M6D.01 Hosted explanations (optional)

- [x] Require M6C.01 and the [provider privacy checks](../docs/PRIVACY.md). Start disabled. Allow only user-selected providers and approved HTTPS destinations. Keep keys outside the frontend, project database and logs.
- [x] Show destination, model, exact redacted payload, omissions, size and request limits. Require explicit approval per payload. Invalidate approval after any change and allow cancellation or revocation.
- [ ] Use a controlled test transport to count requests. Expect zero when disabled, denied, changed after approval or missing credentials. Expect one for an approved request. Reject redirects to unapproved destinations.
- [x] Test bad credentials, rate limits, timeouts, invalid citations and provider failure. Prevent silent escalation and retries. Check sanitized logs and verify no analysis records changed.

### M6 exit

- [ ] Attach the neural comparison and deterministic summary tests. For each optional track, record evidence or a deferral. List unavailable capabilities accurately.
- [ ] Run a clean offline build with no weights, keys or provider configuration. Verify indexing, graph inspection, search and deterministic summaries with outbound networking blocked.

## Desktop wiki and GitHub tracking

### DX.01 Source and graph controls

- [x] Verify syntax colors through Explorer, including exact UTF-8 spans and both themes. Exercise graph wheel, keyboard, reset and ordinary scroll behavior in the desktop window.

### DX.02 Snapshot and evidence guide

- [x] Exercise file navigation, source links, declared types, static call paths, and local changes through a completed replacement snapshot. Verify stale source, cancellation and bounded evidence.

### DX.03 GitHub branch tracking

- [x] Exercise a public GitHub branch through a completed commit-pinned index and verify its source links. Reject invalid origins and archive links. Reopen cached source without a network request.
- [ ] Verify private repository credentials against a real test repository, including access revocation and disconnect. Use a disposable read-only token and publish only sanitized results.

### DX.04 Wiki Q&A and consent

- [x] Exercise offline evidence search and a Gemini preview without sending. Verify that approval is snapshot-bound and single-use, cancellation clears the request, and unknown citations are rejected.
- [ ] Verify a reviewed live Gemini answer against independently labeled evidence when a test key is available.

## Repository workbench

**Goal** — Help a developer trace a feature, review a revision, and inspect a metric in the same repository workspace. See the [workbench plan](../docs/WORKBENCH_PLAN.md) for research and [desktop guide](../docs/UI_UX.md#the-screens) for interaction details.

Use the [side-by-side product screenshots](https://chatgpt.com/space/page_aa12feaa28f48191b914ce9c6cab0da5) to review the planned views. The three telemetry categories are reference examples. This phase schedules repository statistics and Git visualizations.

### WB.01 Workspace and navigation

- [x] Use the existing Wiki, Explorer and Architecture views to preserve repository, snapshot, selected symbol or file, and source context. Verify repo switching, refresh during inspection, and returning from the evidence panel.
- [x] Add bounded path, symbol kind, and language filters. Distinguish exact indexed definitions and resolved references from text matches. Verify keyboard-only selection, narrow-window layout, focus return, and both themes.
- [x] Apply shared pink claymorphism styles, since replaced by the [quiet editor style](../docs/UI_UX.md#quiet-editor-style), to the desktop shell, existing views, Settings, dialogs, and workflow states. Reuse them in new workbench views as they land. Verify control and text contrast, visible keyboard focus, disabled and selected states, and text scaling in both themes.
- [ ] Review the Google Code Wiki and DeepWiki reference screens for guide navigation and the GitDiagram and Windsurf Codemaps screens for map-to-source navigation. Test that someone can switch from a guide to the relevant map and return to the same source selection.

### WB.02 Rust entry-point walkthroughs

- [x] After WB.01 and DX.02, project a bounded static path from a selected Rust symbol. Link each step to its exact call site and available target. Synchronize the outline, map, and source preview.
- [x] Use independently labeled fixtures for a cross-file call, branch, cycle, unresolved target, stale span, and truncation. Compare the walkthrough with ordinary Wiki and graph browsing on the same questions in a real indexed repository.

### WB.03 Revision change stories

- [x] After WB.02 and M4.03, build a readable report from a pinned base/head pair. Show changed modules, edges and cycles, with scoped impact evidence and separate historical co-change.
- [x] Verify the revision behind each source link, incompatible metric and coverage handling, and the retained view after a failed or cancelled historical index.

### WB.04 Metrics and hotspot visualizations

- [x] After WB.03, connect a ranked table, scoped treemap, and comparable snapshot trend to the same file or module selection. Show area and color measures, units, coverage, filters, denominators, and history window as applicable.
- [x] Reconcile chart values and selected evidence against known fixture measurements and the same-snapshot engine report. Exercise measured zero, unavailable values, trend gaps, and keyboard navigation without the chart canvas.
- [ ] Review Understand’s treemap, CodeScene’s hotspots, and Sourcegraph’s trend dashboard. Verify that a user can read each chart’s scope and measures, then open the contributing file or revision from the visual or its accessible equivalent.
- [x] Verify that quantitative color, graph edges, and source syntax remain legible against claymorphism surfaces and that selection stays visible independently of chart values.

### WB.05 Saved investigations and recaps

- [x] After WB.04 and the applicable M6C.01 and DX.04 evidence checks, keep a local investigation with questions, answers, source evidence and snapshot IDs. Reopen it offline and summarize supported findings and open questions.
- [x] Verify restart, repository isolation, deletion, and removed or stale source. Apply the current per-payload approval flow to any optional hosted recap.
- [x] Use Obsidian’s links and backlinks as the interaction reference. Let users link local investigation notes and navigate back from a linked note or cited source item to the investigations that reference it. Verify that these links survive restart, keep their original snapshot, and appear separately from analyzed code dependencies.
- [x] Use the pink claymorphism Investigations mockup in the [visual references brief](https://chatgpt.com/space/page_aa12feaa28f48191b914ce9c6cab0da5) to review the note list, findings, open questions, backlinks, source links, and local note graph. Verify the empty and missing-source states and the keyboard path between panes.

### WB.06 Shareable walkthroughs and optional narration

- [x] After WB.02 and WB.05 acceptance, choose a shareable format and preview exactly which steps, paths and excerpts would be exported. Verify the export on a redistributable fixture and keep evidence and limitations visible.
- [ ] Evaluate optional narration from the same steps. Pair narration with captions or a transcript. Verify that the walkthrough and local export work without provider credentials.

## M7 Release readiness

**Goal** — A new user can install the declared build, reproduce its documented workflow and remove local data safely. Apply these checks to the features included in each release.

### M7.01 Regression and resilience

- [ ] Freeze the release scope. Match each claimed requirement to fixture results, supported constructs, platforms and known limitations. Run the [contributor checks](../CONTRIBUTING.md) from a clean checkout.
- [x] Exercise schema upgrades, interrupted writes, damaged caches, disk exhaustion and permission loss. Verify recovery or a clear rebuild path without touching source files.
- [x] Test large trees, long paths, non-ASCII names, deep nesting, malformed input and repeated scan/cancel cycles. Record peak memory, queue limits and skip reasons.
- [x] Test CLI output against versioned examples and verify help, exit codes, relative paths, schema compatibility and redaction for every shipped command.

### M7.02 Performance and accessibility

- [x] Pin a roughly 1,000-file fixture, query set and mutation sequence. Record bytes, hardware, storage, build mode, versions, cache state, repetitions and raw timings.
- [x] Compare cold scan, warm search p95 and eligible single-file refresh with the proposed targets of 30 s, 200 ms and 2 s respectively. Report measured gaps and profile the slowest stage before changing limits.
- [x] Check graph truncation, paging, responsiveness and cancellation under load. Repeat with optional models disabled and enabled when included.
- [ ] Complete primary workflows with keyboard only. Test focus order, screen reader labels, progress announcements, high text scaling, both themes, narrow windows and status cues without color.

### M7.03 Packaging and distribution

- [x] Build a versioned Windows package from the recorded revision and lockfiles. Document runtime prerequisites, supported architectures, artifact hashes and signing status. Verify additional platforms separately before listing support.
- [ ] Install on a clean test system. Launch without the development server. Test first scan, restart, update, local data removal and uninstall. Document retained user artifacts and recovery steps.
- [ ] Review project name, licensing, third-party notices, dataset rights and model redistribution rights before public distribution. Apache-2.0 remains a proposal until adopted by the owner.
- [ ] Inspect packages, logs and sample exports for private paths, source, credentials and unexpected assets. Verify offline operation and requested webview permissions on the packaged build.

### M7 exit

- [ ] Update the README, capability matrix, release notes and troubleshooting instructions with tested commands, supported features and known limitations. Remove obsolete setup assumptions.
- [ ] Record package hashes, test evidence, unresolved issues and the release decision. Keep unsupported configurations out of release claims. Repeat affected checks after any release fix.

## Requirement index

Each row links the PRD requirement to its primary work. M7 rechecks every requirement claimed by a release. An optional item stays unimplemented until its own checks pass.

| Requirement | Implementation and verification |
|---|---|
| FR-01 Open local folder or Git repository | [M1.03 Folder selection and access control](#m103-folder-selection-and-access-control) |
| FR-02 Safe ignore-aware discovery | [M1.04 Discovery and limits](#m104-discovery-and-limits) |
| FR-03 Rust parser adapter | [M1.06 Rust declaration extraction](#m106-rust-declaration-extraction) |
| FR-04 Durable versioned index | [M1.07 Storage and publication](#m107-storage-and-publication) |
| FR-05 Symbol and file search | [M1.08 Search and source inspection](#m108-search-and-source-inspection) |
| FR-06 Source inspection | [M1.08 Search and source inspection](#m108-search-and-source-inspection) · [DX.01 Source and graph controls](#dx01-source-and-graph-controls) |
| FR-07 Background jobs | [M1.05 Background runtime and cancellation](#m105-background-runtime-and-cancellation) · [M1.09 Integrated desktop workflow](#m109-integrated-desktop-workflow) |
| FR-08 Scoped reference resolution and graph | [M2.01 Resolution and graph storage](#m201-resolution-and-graph-storage) |
| FR-09 Interactive architecture map | [M2.03 Architecture and Analysis views](#m203-architecture-and-analysis-views) · [DX.01 Source and graph controls](#dx01-source-and-graph-controls) |
| FR-10 Structural metrics | [M2.02 Metrics and cycles](#m202-metrics-and-cycles) |
| FR-11 Incremental indexing | [M3.01 Invalidation and recovery](#m301-invalidation-and-recovery) |
| FR-12 Adapter system | [M3.02 Adapter contracts and fixtures](#m302-adapter-contracts-and-fixtures) |
| FR-13 Optional existing semantic index import | [M3.03 Existing semantic indexes](#m303-existing-semantic-indexes-optional) |
| FR-14 Code similarity | [M3.04 Similarity and findings](#m304-similarity-and-findings) |
| FR-15 Findings management | [M2.03 Architecture and Analysis views](#m203-architecture-and-analysis-views) · [M3.04 Similarity and findings](#m304-similarity-and-findings) |
| FR-16 Git mining | [M4.01 Read-only Git history](#m401-read-only-git-history) |
| FR-17 Change-impact candidates | [M4.02 Impact paths](#m402-impact-paths) |
| FR-18 Historical snapshot comparison | [M4.03 Snapshot comparisons](#m403-snapshot-comparisons) |
| FR-19 Export and CLI | [M2.04 Initial CLI and export](#m204-initial-cli-and-export) · [M4.04 Reporting](#m404-reporting) |
| FR-20 Reproducible feature builder | [M5.01 Features and eligible datasets](#m501-features-and-eligible-datasets) |
| FR-21 Local model training | [M5.02 Baselines and training](#m502-baselines-and-training) |
| FR-22 Model import and inference | [M5.03 Artifact registry and inference](#m503-artifact-registry-and-inference) |
| FR-23 Anomaly ranking and clustering | [M5.04 Anomalies, clusters and ranked candidates](#m504-anomalies-clusters-and-ranked-candidates) |
| FR-24 Co-change prediction | [M5.02 Baselines and training](#m502-baselines-and-training) · [M5.04 Anomalies, clusters and ranked candidates](#m504-anomalies-clusters-and-ranked-candidates) |
| FR-25 Neural experiment | [M6A.01 Neural comparison](#m6a01-neural-comparison) |
| FR-26 Defect-risk research | [M6A.02 Defect and graph studies](#m6a02-defect-and-graph-studies-optional) |
| FR-27 Optional graph learning | [M6A.02 Defect and graph studies](#m6a02-defect-and-graph-studies-optional) |
| FR-28 Local pretrained code encoder | [M6B.01 Local encoder](#m6b01-local-encoder-optional) |
| FR-29 Evidence-constrained local explanation | [M6C.01 Deterministic evidence summaries](#m6c01-deterministic-evidence-summaries) · [M6C.02 Loopback provider](#m6c02-loopback-provider-optional) |
| FR-30 Hosted LLM explanation fallback | [M6D.01 Hosted explanations](#m6d01-hosted-explanations-optional) |
| FR-31 Interactive repository wiki | [DX.02 Snapshot and evidence guide](#dx02-snapshot-and-evidence-guide) |
| FR-32 Desktop GitHub tracking | [DX.03 GitHub branch tracking](#dx03-github-branch-tracking) |
| FR-33 Wiki Q&A | [DX.04 Wiki Q&A and consent](#dx04-wiki-qa-and-consent) |
| FR-34 Unified repository workspace | [WB.01 Workspace and navigation](#wb01-workspace-and-navigation) |
| FR-35 Source-linked walkthroughs | [WB.02 Rust entry-point walkthroughs](#wb02-rust-entry-point-walkthroughs) |
| FR-36 Revision change stories | [WB.03 Revision change stories](#wb03-revision-change-stories) |
| FR-37 Metrics dashboard and hotspots | [WB.04 Metrics and hotspot visualizations](#wb04-metrics-and-hotspot-visualizations) |
| FR-38 Saved investigations and recaps | [WB.05 Saved investigations and recaps](#wb05-saved-investigations-and-recaps) |
| FR-39 Shareable walkthroughs | [WB.06 Shareable walkthroughs and optional narration](#wb06-shareable-walkthroughs-and-optional-narration) |

## Completion record

### Windows release checks

The [release check record](../docs/WORKBENCH_RESULTS.md#windows-release-checks) covers FR-02, FR-04–08, FR-34 and M7.01–M7.03 on the Windows x64 preview. It records the fixture results, test commands, benchmark, and package hashes. The build exercised graph paging and cancellation without a bundled or selected model. Clean installation, host-wide outbound blocking, full release-scope accessibility coverage, and owner distribution decisions remain open.

### Repository graph and local dashboards

- **FR-08, FR-34 and WB.01.** The release Windows app opened a repository graph with 48 of 168 indexed files from a disposable fixture containing two linked components and isolated files. The UI and CLI agreed on four resolved sites for snapshot 1. Source evidence, Explorer navigation, a one-file neighborhood, fit and keyboard zoom, a file outside the visible limit, and empty-filter recovery worked in the desktop window.
- **FR-10, FR-37 and WB.04.** The mixed-language fixture checks full-scope composition and language-filtered rows. The desktop run exercised scan outcome charts, graph measurement controls and timing samples, language drill-down, and trend navigation across two retained Git revisions. Four worker layout samples for 48 visible files and four sites took 22.9–27.1 ms on this host. A one-file filtered graph took 1.7 ms. These are observations from the synthetic fixture in one session.
- **Checks.** `npm ci`, `npm test`, `npm run build`, `cargo fmt --all -- --check`, `cargo check --workspace`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, and the focused `cargo test -p strata --test graph --test history --test languages` passed on Windows x64. `cargo build --locked --release -p strata --bin strata` and `npm run tauri build -- --no-bundle` passed. The desktop build used a separate target directory because the default executable was in use. The ignored live GitHub case, NSIS installation, and dedicated screen-reader pass were outside this verification.

### Windows workbench follow-up

The [Windows follow-up](../docs/WORKBENCH_RESULTS.md#windows-follow-up) records same-window repository switching, evidence focus and navigation, chart colors, offline investigation recaps, hosted failure and approval checks, CLI contracts, and the preview build. The private reference, clean installation, full outbound blocking, and system accessibility gates remain open.

### Windows repository workbench

The [Windows verification record](../docs/WORKBENCH_RESULTS.md) covers WB.01–WB.06, M5.02–M5.03, M6C.01 and the exercised M7 items. It records the commands, benchmarks, reference access limitation, and remaining release gates.

### Repository workbench planning

The original FR-34–39 and WB.01–WB.06 planning review checked local Markdown links, anchors, tables, requirement mappings, and Git diff whitespace. The Windows workbench record above covers later implementation and verification.

### Desktop wiki Windows verification

DX.01–DX.04 cover FR-06, FR-09 and FR-31–33. The code under test ended at `3b13865` on Windows x64 (build 26300), with Rust 1.99.1, Node 24.11.1 and npm 11.6.2.

- `npm ci`, `npm test`, `npm run build`, `cargo fmt --all -- --check`, `cargo check --workspace`, `cargo clippy --workspace --all-targets -- -D warnings` and `cargo test --workspace` passed. Rust fixtures covered source ownership and staleness, cancellation and publication, cached archive reopen, static call paths, approval replay, and unknown Gemini citations.
- `npm run tauri build -- --no-bundle` passed with a separate Cargo target directory. The standalone WebView2 window exercised both themes, exact source selection, plain wheel and Ctrl + wheel behavior, keyboard zoom and reset, wiki links, types and call paths, a local edit that published a new wiki, and a Gemini preview discarded before sending.
- `cargo test -p strata github::tests::public_github_end_to_end -- --ignored` passed on the public `rust-lang/log` repository. The Windows window also opened and indexed that default branch, displayed the pinned commit and opened cached source. An unexpected GitHub URL host was rejected and the window recovered. The public test connection and cache were removed afterward.
- A live private GitHub repository and an approved live Gemini response were unavailable for verification. Remote branch advances and live credential revocation remain unverified. Local refresh and cancellation used labeled fixtures.

### Interface redesign

The redesign covers the desktop side of FR-06, FR-09 and FR-31 to FR-39. It changes no engine behavior, commands or stored data. One expression was reworded and one test module moved in the engine to satisfy a newer Clippy. No task above was newly ticked. Checked on 2026-12-25 on Windows x64 (build 26300) with a debug build of the desktop app, under a separate app identifier, on a clone of this repository and four small synthetic projects.

- `npm test` (22 tests), `npm run build`, `git diff --check`, `cargo fmt --all -- --check`, `cargo check --workspace --locked`, `cargo clippy --workspace --all-targets --locked -- -D warnings` and `cargo test --workspace --locked` (54 passed, 1 ignored because it needs the network) passed.
- Six flows worked with real mouse events, then with keyboard events only: cancel a rescan and keep using the old results, find a symbol and return from its evidence to the same place, trace a file and compare two commits, open a file from Metrics, write, link and delete a note, and warn about a changed file without highlighting it.
- All ten screens were measured at 320, 373 × 255, 390 (touch), 760 × 520, 768 (touch) and 1190 × 780, and looked at in 1440 × 900 and 1920 × 1080. No page scrolled sideways, no target was under 24 px, and none under 44 px with touch. Text contrast on solid backgrounds was at least 4.70:1 in both themes. High contrast and reduced motion were emulated.
- The built app loaded both bundled fonts and blocked an outside image. Its JavaScript grew from 384 kB to 441 kB (119 to 137 kB compressed) and its CSS from 26 kB to 37 kB (7 to 9 kB compressed). New parts include the command palette, resizable panels and the named map. `d3-force` was removed.
- [Screens and states](../docs/design/SCREENS.md) says which states were real and which were simulated.
- Not checked: a screen reader, real touch hardware, Windows display scaling and real high contrast mode, native file windows, a live GitHub project, a trained model, and a sent Gemini request.

### Template

Copy this template into the relevant review, issue or release notes. Use sanitized fixture references so another contributor can repeat the check.

```text
Phase and task IDs
PRD requirements
Revision and tested build
Platform and toolchain
Fixture version, inputs and configuration
Commands or manual steps
Expected outcome
Observed outcome and measurements
Evidence location
Skipped checks, blockers or optional deferrals
Decision and next action
```
