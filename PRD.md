# StratiGraph product requirements

**Status** — See the [roadmap](docs/ROADMAP.md) and [phase checklist](tasks/phase_tasks.md) for verified Windows scope. FR-34 through FR-39 describe the [repository workbench](docs/WORKBENCH_PLAN.md).

StratiGraph will help developers answer two questions about unfamiliar code. Where is a symbol defined? Which other files deserve review if it changes? The first release target is a Windows desktop explorer for local Rust projects. Later releases add structural analysis, history and evaluated predictions.

A developer should be able to select a folder, start a scan, search for a symbol and inspect the exact source range. If the file changes, the explorer must warn that the result is stale. Cancelling a rescan must leave the last complete index usable.

The next product direction is a repository workbench for learning how a feature is wired, reviewing what changed across revisions, and inspecting the data behind a hotspot. Each workflow leads back to source or commit evidence.

## Users and outcomes

| Persona | Job |
|---|---|
| Developer | Find code and understand the likely scope of an intended change before editing |
| Maintainer | Review structural debt, dependency cycles, coupling and architecture drift across commits |
| Team reviewer | Identify candidate files or modules to inspect using transparent rules and predictions |
| Software engineering researcher | Evaluate graph/metric/ML hypotheses reproducibly and compare approaches |
| Student | Learn how repositories are structured and test code analysis or neural methods offline |

### Success criteria

- A developer can open a real repository and navigate reliable source evidence without needing an account or external inference.
- Structural findings have reproducible algorithms, source locations, and clear coverage.
- Impact lists distinguish confirmed static reachability, uncertain relationships and statistical rankings.
- Repeated scans are efficient, interruptible and persistent. File updates do not leave stale findings silently.
- Researchers can recreate datasets, preprocessing, splits and trained models. Metric reports compare simple baselines.
- Maintainability recommendations are actionable, inspectable suggestions rather than automated edits.

## Scope and constraints

- Use Rust for analysis, Tauri 2 for desktop integration and React with TypeScript for the interface. The later CLI shares the Rust runtime. Verify each operating system before claiming support.
- Keep the [core workflow offline](docs/PRIVACY.md). A local folder is enough. Git, credentials, hosted services, a GPU and model weights are optional.
- Preserve scanned files. Editing, automated refactoring, running project code, full compiler semantics and runtime tracing are outside scope.
- Expose limitations alongside results. Static reachability alone cannot prove runtime behavior. A ranking cannot establish a defect.
- Keep optional explanations separate from recorded evidence. Require approval for every hosted payload.

## Functional requirements

P0 covers the first usable explorer. P1 adds structural analysis. P2 covers history, exports and applied prediction. P3 covers research. The [roadmap](docs/ROADMAP.md) sets delivery order independently of priority.

| ID | Priority | Requirement | Acceptance criterion |
|---|---|---|---|
| FR-01 | P0 | Open local folder or Git repository | Valid folder opens. Invalid paths give specific errors. No network/clone needed |
| FR-02 | P0 | Safe ignore-aware discovery | Fixture verifies excluded, binary, oversized, symlink, unreadable and unsupported classifications |
| FR-03 | P0 | Rust parser adapter | Independently labeled declarations include kind, scope, qualified name, file and exact span. Syntax errors are visible |
| FR-04 | P0 | Durable versioned index | SQLite migrations, reopen previous complete snapshot, atomic publication. No dangling relationships |
| FR-05 | P0 | Symbol and file search | Known exact names and normalized query matches returned with bounded/paged results. Malformed queries handled |
| FR-06 | P0 | Source inspection | Jump to exact file and span. Supported syntax colors preserve evidence ranges. Source hash mismatch marked stale. No repository edits |
| FR-07 | P0 | Background jobs | Start/progress/cancel/error/completion. Responsive UI. Cancellation never marks partial output complete |
| FR-08 | P1 | Scoped reference resolution and graph | Known unique scoped links resolve. Ambiguous/dynamic links remain candidates or unresolved. Endpoints valid |
| FR-09 | P1 | Interactive architecture map | Filter and expand bounded neighborhoods, inspect each edge's evidence, show direction and type. Pointer and keyboard zoom preserve selections |
| FR-10 | P1 | Structural metrics | Defined LOC, fan-in/out, complexity and cycles match fixture oracles. Unknown never becomes 0 |
| FR-11 | P1 | Incremental indexing | Edit/create/delete/rename/config change yields equivalent normalized semantic data to a clean scan |
| FR-12 | P1 | Adapter system | Rust then Python and JS/TS. Honest capability matrix, fixtures and diagnostics per language |
| FR-13 | P1 | Optional existing semantic index import | Validate path, range and revision/hash. Reject mismatches and preserve source provenance |
| FR-14 | P1 | Code similarity | Candidate pairs use normalized token shingles and verified similarity. Threshold/spans exposed |
| FR-15 | P1 | Findings management | Search/filter severity, evidence status, affected scope. Suppress with explicit reason and scope |
| FR-16 | P2 | Git mining | Read history, trees and diffs without checkout/hook execution. Deterministic churn and co-change on fixture |
| FR-17 | P2 | Change-impact candidates | Direct/reverse paths, bounded transitive reachability, unresolved coverage. Historical/model ranks separate |
| FR-18 | P2 | Historical snapshot comparison | Added/removed graph entities/edges, cycles and metric deltas. Incompatible definitions or coverage flagged |
| FR-19 | P2 | Export and CLI | Structured JSON, optional Markdown/CSV. Versioned output with repo/snapshot, findings and limitations |
| FR-20 | P2 | Reproducible feature builder | Versioned feature schema, cutoffs, dataset source/labels, missingness, split manifests |
| FR-21 | P2 | Local model training | Train baseline/candidate on eligible dataset with cancellation and seeded configuration. Store actual evaluation |
| FR-22 | P2 | Model import and inference | Trusted portable artifact with checksum, schema and preprocessing. Reject mismatch and insufficient inputs |
| FR-23 | P2 | Anomaly ranking and clustering | Scores/cluster assignments with method and comparative evidence. No invented labels or defect claims |
| FR-24 | P2 | Co-change prediction | Given anchor, rank candidate files on future co-change target. Real held-out baseline metrics shown |
| FR-25 | P3 | Neural experiment | Small Burn MLP evaluated on the same splits as baseline, model published only with real evidence |
| FR-26 | P3 | Defect-risk research | Reviewed defect labels and temporal evaluation. Mark weakly labeled results as exploratory |
| FR-27 | P3 | Optional graph learning | Reproducible graph-level dataset and experiment. Compare graph features and simpler models first |
| FR-28 | P3 | Local pretrained code encoder | Import trusted compatible model/tokenizer/version, test vector dimensions and ranking against FTS/token/graph baselines. No model = normal search |
| FR-29 | P3 | Evidence-constrained local explanation | Structured retrieval, bounded evidence IDs and deterministic fallback. Local loopback provider off by default, citation checks, timeouts/cancellation |
| FR-30 | P3 | Hosted LLM explanation fallback | Disabled by default. User selects provider, approved HTTPS endpoint and credentials. Explicit payload preview/consent, limits, redaction, no automatic retry/escalation or graph mutation. Offline and no-key core tests pass |
| FR-31 | P2 | Interactive repository wiki | Show snapshot coverage, guides, declarations, an architecture map, observed types and bounded static call paths. Evidence links open the exact source. Local change refresh retains the previous wiki until publication |
| FR-32 | P2 | Desktop GitHub tracking | Open public and authenticated private GitHub repositories, follow a branch while selected, index a pinned revision, and use commit-specific links. Failed or cancelled updates preserve the latest complete cached wiki and source |
| FR-33 | P3 | Wiki Q&A | Retrieve bounded local declaration evidence. An optional Gemini request requires approval of its exact payload. Answers cite local evidence or abstain, and provider failure leaves local results available |
| FR-34 | P2 | Unified repository workspace | Search by path or symbol with scope filters. Carry repository, snapshot and supported selection across Wiki, Explorer, Architecture, Evolution and metrics. Architecture opens a bounded repository graph and offers a separate file neighborhood. Show visible and filtered counts. Use the shared [pink claymorphism design](docs/UI_UX.md#pink-claymorphism) and keep source and relationship navigation accessible with a keyboard |
| FR-35 | P2 | Source-linked walkthroughs | From a supported Rust symbol, follow a bounded static path with a source link per step. Synchronize the step, map and evidence panel. Label branches, unknown targets, cycles and limits |
| FR-36 | P2 | Revision change stories | Select two compatible snapshots and explain observed changes with base/head links, coverage and bounded impact paths. Show incompatibility and keep historical co-change distinct |
| FR-37 | P2 | Metrics dashboard and hotspots | Filter ranked bars, table and treemap by scope, language and supported measures. Show composition, metric definitions, units, denominators and missing values. Link trends to comparable snapshots and history evidence. Show scan outcomes and session-local graph load and layout timings in Overview |
| FR-38 | P2 | Saved investigations and recaps | Reopen a local investigation with its questions, evidence links and pinned snapshots. Recaps distinguish supported findings and open questions. Report unavailable evidence after snapshot removal and allow deletion |
| FR-39 | P3 | Shareable walkthroughs | Preview a local export of an accepted walkthrough with source references and exclusions. Keep captions or a transcript for any narration and preserve stop reasons |

## Evidence and accuracy

| Status | Meaning | Example |
|---|---|---|
| Observed | Extracted source/index/history fact with provenance | Function declaration at bytes 85–170 of named content hash |
| Derived | Deterministic measurement or graph calculation within explicit scope | An SCC in the resolved import projection |
| Inferred | Heuristic or candidate supported by partial evidence | Possible unresolved same-name target |
| Predicted | Model estimate for a defined target, with version and evaluation | File ranked highly for next-commit co-change |
| Unresolved/unavailable | Not enough information or unsupported capability | Dynamic dispatch target cannot be established |

Generated interpretations are a separate presentation layer (not a sixth evidence category or verified finding). They cite observed/derived/inferred/predicted evidence but cannot create, promote or alter it. Severity (informational, low, medium, high) describes potential importance, not confidence. Do not assign arbitrary percentages to heuristic results or label uncalibrated model scores probabilities. An inferred cycle must be clearly separated from a cycle in resolved static relationships. Test filename matching is not runtime test coverage. A local import edge does not prove execution.

A result must identify its snapshot, producer, scope and limitations. Use [the evidence records](docs/ARCHITECTURE.md) to connect a claim to its inputs. For example, a search hit can be observed while an ambiguous call in the same file remains unresolved.

## Acceptance

For M1, demonstrate FR-01 through FR-07 against a fixture with independently labeled declarations and a real local Rust repository. Verify search after restart, cancellation during a rescan, stale source detection and unchanged input files. Record actual results and unsupported constructs.

The [interface guide](docs/UI_UX.md) defines visible states. The [capability guide](docs/CAPABILITIES.md) defines language limits and measurements. The [evaluation plan](docs/EVALUATION.md) defines tests and performance targets.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Incorrect cross-file semantics | Conservative resolution, explicit ambiguity, independently labeled fixtures, optional semantic enrichment |
| False-positive “bugs” | Evidence categories, target labels, transparent thresholds. No automatic defect claims |
| Feature leakage / domain shift | Time-aware and repository-disjoint splits, grouped forks, train-only preprocessing, OOD warnings |
| Large repo freezes | Bounded jobs, cancellation, pagination/aggregation, profiling and resource limits |
| Workspace inconsistency on update | Snapshot atomicity, hashes, invalidation dependencies, full fallback, equivalence tests |
| Fragile dependency versions | Lockfile, tested stable toolchain, small integration checks before adoption |
| Sensitive source or history exposure | Offline defaults, relative paths, opt-in exports, no complete source persistence, cache deletion |
| Ambitious scope | Ship vertical slices with real exit criteria, avoid unused abstractions and placeholders |
| Misleading product name/research scope | Proposed brand not legally cleared. Defect prediction and optimization are long-term research goals |
| Artifact provenance/licensing | Document data/model origin. Review licenses before publication. No unknown executable deserialization |
| Remote fallback leaks/code hallucinations/cost | Local-first routing, strict opt-in and payload preview, bounded budgets, protected key storage, evidence validation, abstain, no source upload by default |

## Open decisions

- StratiGraph name and research title are proposed. Check project/trademark/package naming before public release.
- Proposed Apache-2.0 license subject to owner approval. Datasets and weights may have separate licenses.
- Choose public datasets and language adapter order from actual user workflows and licensing.
- Select actual pretrained encoder/optional local coding model and remote provider only after license, compatibility, memory, latency and user preferences. No mandatory provider.
- Confirm available hardware, test corpus, native build prerequisites and measured performance after M1.
