# Milestones and release criteria

[StratiGraph](../README.md) / [Product requirements](../PRD.md)

The [M1 Windows preview](M1_RESULTS.md) covers the local explorer. [M2](M2_RESULTS.md) adds Rust structural analysis and a CLI. [M3](M3_RESULTS.md) adds refresh, partial language adapters and Rust similarity. Semantic import is deferred. [M4](M4_RESULTS.md) adds local Git history, impact paths and revision comparisons. [M5 and M6](M5_HOLDOUT.md) compare local rankings on temporal and lineage splits. M7 release gates remain open. The [PRD](../PRD.md) defines priorities.

Use the [phase checklist](../tasks/phase_tasks.md) for implementation order, dependencies and acceptance tests. The [requirement index](../tasks/phase_tasks.md#requirement-index) maps each FR to its tasks.

| Gate | Scope | Definition of done |
|---|---|---|
| M1 — Usable explorer | Rust scanner/adapter, persistence/search, GUI source reader, background job, config/coverage | Open actual fixture/real local repo. Correct spans and search. Cancellation and reopening pass |
| M2 — Structural intelligence | Resolver, typed graph, cycle/coupling/complexity, Analysis, bounded graph, initial CLI/export | Fixture relationships and traversal correct. Unknown distinct. Real evidence navigation |
| M3 — Efficient multi-language | Incremental invalidation, Python/JS/TS, candidate duplication, optional semantic import | Clean/incremental equivalence. Per-language contract tests and capability documentation |
| M4 — Evolution and impact | Git snapshots/churn/co-change, reverse dependency paths, graph diffs | Deterministic known fixture outcomes. Evidence-backed comparisons |
| M5 — Applied ML | Feature artifacts, datasets, baselines, candidate classical models, ML Lab, import/inference | Real evaluation with leakage controls. Valid artifact and unavailable behavior |
| M6 — Neural/retrieval research and optional explanation | Small neural trial, optional encoder/graph/defect experiments, deterministic summary, optional local LLM and gated API fallback as separate sub-gates | Fair comparisons, real model cards and evidence-grounded explanation. No-key/offline and consent/error tests pass. No unsupported claims |
| M7 — Release readiness | Profiling, accessibility, recovery, packaging and CLI compatibility | Verify the packaged build on each claimed platform and publish reproducible checks, measured results and limitations |

## Delivery order

| Milestone | Requirements introduced or extended |
|---|---|
| M1 | FR-01–07 |
| M2 | FR-08–10, FR-15 and initial FR-19 |
| M3 | FR-11–15 |
| M4 | FR-16–19 |
| M5 | FR-20–24 |
| M6 | FR-25–30 and FR-33, subject to data and provider gates |
| Desktop wiki | FR-31–32 after the snapshot, source evidence and refresh contracts |
| M7 | Regression and packaging checks across shipped features |
| Repository workbench | FR-34–39 once the wiki, source inspection, and relevant graph and history contracts are available |

## Repository workbench

Build on the existing desktop wiki, graph, history, and metrics. The first increment establishes the shared repository workspace, its [pink claymorphism design](UI_UX.md#pink-claymorphism), and a source-linked Rust walkthrough. Follow with revision change stories, a metrics dashboard and hotspots, saved investigations and recaps, then shareable explainers with optional narration. Apply the shared design to each view as it lands.

The [workbench plan](WORKBENCH_PLAN.md) records the product research, dependencies, and open choices. The [workbench tasks](../tasks/phase_tasks.md#repository-workbench) define acceptance for each increment. M7 remains the release gate for whichever workbench increments a build claims.

## First week estimate

This is a possible sequence for one developer. If integration or correctness takes longer, finish the explorer before starting graph work.

| Day | Deliverable |
|---|---|
| 1 | Initialize Cargo workspace, domain/config, Tauri 2 shell with React and TypeScript, repo picker, fixtures and checks |
| 2 | Safe discovery, hashing, scan worker/events and cancel |
| 3 | Rust syntax extraction, exact spans, parser diagnostics and fixture tests |
| 4 | SQLite schema, atomic snapshot publication, symbol/path search |
| 5 | Real Explorer, Overview, source inspection, errors, reopen previous snapshot |
| 6 | Fix correctness/performance gaps. If M1 passes, build small import graph and basic cycles |
| 7 | End-to-end tests, real demo repository, actual benchmark notes, README/capability matrix and packaged dev build |

## Research gates

**M6 sub-gates:** M6A evaluate an actual small neural model and publish a model card. M6B optional local encoder and quality benchmark. M6C deterministic evidence summary and optional local explanation provider with citation/error tests. M6D optionally add a hosted fallback after the deterministic summary path and privacy gate have passed. Not having local LLM weights is a valid bounded fallback case. Remote features cannot block the core release. Graph and defect-risk experiments remain optional and depend on suitable evidence/data.

## Release checklist

An MVP build is ready when P0 tests and end-to-end flow pass, source remains unchanged, UI shows genuine persisted results and honest unsupported coverage, cancellation/error state is safe, actual commands and known limitations are documented, and a developer can reproduce the tested workflow from the README.

A later research feature is ready only if its target, feature schema, evaluation, model artifact and evidence semantics are recorded and validated. Success is a useful, reproducible tool — not the number of available AI models.

Attach [test evidence](EVALUATION.md), platform details, known limitations and reproduction steps to the release. Review [privacy controls](PRIVACY.md) and confirm distribution rights for dependencies and bundled assets.
