# Verification and research plan

[StratiGraph](../README.md) / [Product requirements](../PRD.md)

The [M1 acceptance record](M1_RESULTS.md) includes local scan and search measurements. See [M2 results](M2_RESULTS.md) for the graph oracle and [M3 results](M3_RESULTS.md) for refresh equivalence. Model experiments remain planned. Record the revision, platform, hardware, fixture hash, configuration and exact commands with each run.

## M1 acceptance exercise

1. Prepare a Rust fixture with nested modules, duplicate names, a multibyte character before a declaration, broken syntax and ignored files. Label expected byte ranges independently of the parser. Hash the input tree.
2. Scan offline and compare the stored paths, counts, diagnostics and declaration slices against those labels. Search by path and symbol. Check that equal names in different modules remain distinct.
3. Restart the desktop application and repeat the queries. Change one fixture file externally and verify that the old span is marked stale. Record the intentional change separately.
4. Cancel a rescan during parsing and again while staging writes. Inject a write failure. In each case reopen the last complete snapshot and check for dangling records.
5. Complete a fresh scan, verify the changed declaration and compare the input tree with the expected hashes. Repeat the workflow on a real local repository.

## Checks as features land

- Unit: canonical path constraints, skip/classify, byte spans, scoped identity, cancellation flags, metric formulas, FTS sanitization, projection, SCC/reverse BFS/duplicate candidates.
- Fixtures: Rust source with nested modules, duplicate names, imports, methods/traits, explicit unresolved dynamic/macro cases, invalid syntax, ignored files. Known graph cycles. Independently labeled expectations. Separate Python and JS/TS fixtures later. Include non-ASCII byte/line test.
- End-to-end: open → scan → database → query → inspect actual source → reopen persisted index. Cancel/retry and error preserve prior state. Modified source marks old preview stale. Invalid/locked DB errors actionable.
- Incremental: add/edit/delete/rename/config changes and missed event recovery equal normalized outputs of clean rescan. Semantic-import mismatch rejection.
- Git fixture: known commit tree and co-change/churn outcomes, rename/merge handling, snapshot delta.
- M4 parity: compare the same snapshot IDs across the Windows workbench and CLI. Record observed graph deltas, an incompatible pair, and a historical span whose working-tree text differs. Record wall time separately from per-snapshot indexing time. See [M4 results](M4_RESULTS.md).
- ML: synthetic dataset, temporal leakage checks, split disjointness, preprocessing isolation, seeded repeatability within tolerance, artifact schema/error cases, baseline comparison and no-data UI. Encoder model absent/mismatch/hash invalidation, stable dimensions and search fallback.
- Providers (M6): evidence citation/claim validation, no network by default, approved/redacted payload only, credentials excluded from logs, local timeout/remote denial/error/cancel returns deterministic evidence, no graph mutations.
- Safety: symlink escape, traversal, oversized or binary file, malformed FTS/model/index, no scanned repository code execution/network calls.
- UI smoke: open/scan/cancel/retry/search/source/keyboard/window resizing, stale warning, settings/removal, real graph inspection, unavailable ML states. If GUI cannot launch in build environment, disclose and document manual steps.

### Performance targets (proposed, unmeasured)

On a documented ordinary developer laptop and a pinned fixture of roughly 1,000 modest source files (record bytes, language, complexity, CPU/RAM/storage and versions):
- Cold scan target ≤30 s (measure and report, not guarantee).
- Warm indexed search p95 ≤200 ms over a fixed query suite.
- Single-file incremental refresh target ≤2 s when safe invalidation is local. Broaden scope when necessary.
- No heavyweight parse/DB write/training on webview or Tauri event loop. Usable progress/cancel.
- Graph viewport bounded by configurable node/edge limits and paged expansion. Initial example: ~250 visible nodes. Graph size limit is a UI setting, not data deletion.
- Conservative configurable defaults (initial proposals, not hardcoded universal limits): 2 MiB per source file, 50,000 candidate files, 4 parser workers or fewer when memory/cores warrant, bounded cumulative bytes, history window, queue size and model loads. Expose caps and skipped coverage.

Record actual results and failure cases. Optimize with profiling rather than speculative concurrency. Large monorepository scale is M7 investigation, not MVP promise.

## Predictive research

Research objective: measure whether learned patterns improve prioritization over transparent baselines without making deterministic observations less trustworthy. No generative model required for any analysis, retrieval or prediction.

### Research questions

- RQ1: Does semantic index enrichment improve edge precision/recall compared with syntax-only extraction at a documented coverage level?
- RQ2: Do graph features and past history improve future co-change ranking over graph-only and frequency-only approaches?
- RQ3: Do unsupervised methods identify independently reviewed structural anomalies beyond robust thresholds?
- RQ4: Do neural models provide meaningful accuracy or latency advantages over classical methods on the same task and held-out splits?
- RQ5 (later): Can graph representations and reviewed defect labels support useful defect-risk prioritization across repositories?
- RQ6: Does a local pretrained code encoder improve repository retrieval/clone-candidate ranking over FTS, token shingles and graph proximity?
- RQ7: Do optional evidence-constrained local or hosted language-model explanations improve task completion over deterministic summaries without increasing unsupported claims?

### Data strategy

M1–M4: synthetic golden fixtures with independently specified declarations, reference oracles and commit outcomes. Use licensed, pinned public repositories later. Record source URL, commit, license, collection steps and allowed use. Never download or redistribute data blindly. Opt-in local projects are private.

Construct feature rows at file/module granularity (or anchor-candidate pairs for co-change) with snapshot/revision, feature version, extraction cutoff, label definition, label horizon, missingness, project lineage and exclusions. Store reproducible manifests and split hashes. Use time-aware source snapshots from before the prediction event. Deduplicate forks/near duplicates and group lineage across splits. Build independently reviewed labels for supervised defect tasks. Issue-linked fixes still may have attribution errors. Keyword “fix” and revert alone are weak labels. If labels are insufficient, keep model unavailable.

Features: LOC, function count, defined complexity summaries, fan-in/out, SCC size, graph distance, shared neighbors, prior co-change count/support, recent churn, commit frequency, time since last change, file age, language, module boundary indicator, test association proxy and missingness. Fit scaling/encoding/imputation only on training data. Distinguish unsupported from zero. Avoid future-data leakage (including later revisions, later labels, global future normalization).

### Model candidates and targets

| Task | Target / output | Baseline | Candidate |
|---|---|---|---|
| Anomaly detection | Outlier score, not a defect probability | Median/MAD + percentile rank by comparable scope | Isolation Forest or another validated compatible model |
| Module similarity | Feature-space neighbors/clusters, not automatic semantic architecture | Standardized cosine/Euclidean nearest neighbors | Seeded K-means. Optionally learned embedding later |
| Impact ranking | Which candidate files appear alongside anchor in next eligible held-out commit/window | Historical frequency/co-change, reverse graph distance | Logistic regression, tree-based classifier/ranker |
| Neural ranking | Same co-change target and candidate sets | Best classical model | Small MLP with same features and splits |
| Defect-risk research | Whether independently reviewed bug-fix linkage occurs in a defined future horizon | Historical defect frequency, complexity-only | Logistic/tree-based model. Later MLP/GNN |
| Graph representation (later) | Learned node representation for defined downstream task | Engineered graph features | Small GNN only if dataset and evaluation justify it |
| Code retrieval/similarity (M6) | Ranked source/symbol candidates, not proof of identical behavior | FTS + token similarities + graph proximity | Non-generative pretrained code encoder with local embedding inference |

Co-change formulation: given pre-event snapshot S, anchor file a and candidate b from a specified eligible set, predict whether b is changed with a in the target future event. Preserve real event candidate sets, class imbalance, negatives and documented sampling. Cap candidates for interactive inference. Evaluate consistent full or declared sampled sets. No “breakage” or “bug” language for this target.

Example CPU MLP experiment: input dimension determined by versioned numeric feature pipeline. Hidden widths 64 and 32, ReLU, single binary logit, BCE-with-logits with documented imbalance strategy, Adam, validation early stopping, fixed recorded seed. Treat widths and optimizer as initial hypotheses, tune on validation only. Use Burn if compatible. Verify it independently. Compare on same data. Prefer simpler model unless gains justify extra cost.

### Training and portable inference

- Provide an explicit offline train workflow. Cancellation, progress, resource limits and meaningful insufficient-data errors.
- CPU-first. Accelerator support optional after baseline. No mandatory model downloads. Pretraining can mean training statistical/neural weights on licensed historical data offline and packaging them for compatible repositories, or importing a compatible existing non-generative model with its tokenizer and license. It does not mean requiring a generative LLM.
- Support custom local training and import trusted, versioned pre-trained artifacts. Artifact manifest includes ID, format/version, task, feature schema, feature order, scaler/encoder, label/horizon, training provenance, seed, hyperparameters, dataset/split checksums, evaluation, calibration, resource needs and payload SHA-256 or equivalent checksum.
- Parse structured supported formats with bounded sizes. Never unpickle arbitrary executable objects or run model-supplied code. Validate schema/shape/version and finite values before inference. Check checksum for integrity (not proof of publisher trust). Missingness and out-of-distribution warnings. No model/no eligible features = predictions unavailable, deterministic analysis remains.
- Model cards explain what was predicted, evaluation cohort, metrics, class balance and limitations. Show explainable feature contributions for linear models when possible. Do not invent causal explanations.

#### Model registry and model selection

Keep a single runtime registry of supported task-specific artifact kinds: anomaly scorer, clustering/nearest-neighbor model, co-change ranker, experimental defect scorer, non-generative encoder, and optional neural/graph model. Store per-task activation, compatibility and evaluation. No generic model can be assumed to support an unrelated task. Separate provider settings from model artifacts. A model resolver selects an explicitly enabled artifact for the task whose schema and input coverage match. Otherwise deterministic baseline or unavailable. Do not fall back to LLM-generated scores.

Expose import, inspect, select, disable, delete, train and cancel. Confirm destructive deletion of local model artifacts. Track actual training/inference durations, file checksum and model cards. Use safe serializable data formats and no scripted model downloads by default. A model registry may list compatible candidates and user-installed weights, not a fictitious catalog of ready-to-use models.

#### Local pretrained encoder (optional, M6)

Treat a code encoder as a separate non-generative inference adapter. Select actual weights only after checking their license, model format, tokenizer, CPU/RAM/VRAM use, supported languages and input limits, and compile a minimal inference test. A supported ONNX graph or native Rust runtime is a possible integration. Do not assume arbitrary model/architecture compatibility or download weights automatically.

Encode bounded symbol snippets or tokenized chunks with stable snapshot/entity/span IDs. Respect excluded/sensitive content. Store vectors locally with schema/version, dimension, normalization, source hash, model/tokenizer checksum and chunking configuration. Invalidate changed chunks. Never mix embedding versions. Use exact cosine retrieval for small corpora before evaluating an approximate nearest-neighbor index. Blend normalized ranking signals or rank fusion with FTS and graph proximity. Surface retrieval method and matched evidence. Embedding similarity is a candidate relationship, not proof of semantics or functional equivalence.

Train/import workflows remain distinct: tabular model artifacts consume versioned feature schemas. Encoders consume their validated text/tokenization pipeline. Graph models consume a defined graph representation. Pretrained artifacts are optional and do not require API credentials. If the model is missing, incompatible, too slow or unlicensed, retain deterministic search and token matching.

### Evaluation protocol

| Component | Measures |
|---|---|
| Parser / symbol resolver | Precision, recall, F1, unresolved rate and coverage by language/construct on independent labels |
| Deterministic graph/analysis | Exact result equivalence against oracle fixtures, graph invariants, incremental vs full |
| Co-change / defect ranking | Precision@k, recall@k, MRR, PR-AUC. Optionally ROC-AUC as secondary, Brier/calibration only for probability claims |
| Anomaly detection | Precision@k and reviewed/injected anomaly labels. Sensitivity analysis and false positives |
| Clustering | Silhouette and seeded stability. Manual cohort interpretation. No assumed ground-truth roles |
| Encoder retrieval | Recall@k, MRR, precision@k, false similarity candidates, latency and memory against FTS/token/graph baselines |
| Optional explanation | Citation validity, supported/unsupported claim rate on independently reviewed answers, abstention, task completion, latency and cost. Separate local/hosted results |
| Application | Index time, warm query p95, refresh duration, peak memory, UI responsiveness, prediction latency |

Use repository-disjoint splits for cross-project transfer and chronological splits for future event evaluation. Preserve grouped event/lineage boundaries, fit all preprocessing on training only, tune on validation only, freeze test set. Report sample counts, class imbalance, missingness, baselines, variation across seeds/projects and hardware. Avoid cherry-picking. If quality cannot be demonstrated, ship only experimental mode/cards or no predictions. No promised universal accuracy.

See [privacy and local data](PRIVACY.md) for the optional explanation tests and provider boundaries.
