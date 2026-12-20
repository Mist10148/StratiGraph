# M5 co-change research

[M5 checklist](../tasks/phase_tasks.md#m5-local-models) · [Evaluation contract](EVALUATION.md)

## M5.01 / FR-20 dataset contract

The task predicts whether a candidate file will change in the next first-parent commit, conditional on a known anchor changing. The cutoff is that event's first parent. The candidate set is every other indexed Rust file in that parent tree. An eligible event uses each changed parent-tree Rust file as an anchor. A recognized exact rename touches its old path for labeling because the candidate set is drawn from the parent. Newly created files fall outside that candidate set. Two paths touching the same future commit is the positive label. Temporal order uses parent links. Commit clocks are recorded with the event.

Collection reads the same bounded M4 Git objects and tracked source as historical indexing. Exclude merges, bulk changes, shallow boundaries, initial events without a parent, events with no eligible earlier history, truncated parent indexes and events with no valid anchor/candidate. Skip events exceeding 500 candidates per anchor. Stop on the 250,000-row bound. Keep all eligible negatives, including anchors with zero positives. Report exclusions even if the input yields no usable split. The CLI opens no desktop index and outputs JSON to stdout.

The `co_change.pair.v1` schema uses these candidate features. Counts are nonnegative integers. Unknown values are JSON null.

| Feature | Unit and cutoff |
|---|---|
| Physical lines | Lines in the candidate blob at the parent |
| Complexity | Parent snapshot's Rust decision count, nullable where unsupported |
| Fan-in | Distinct resolved import consumers of the candidate in the parent, nullable on syntax errors |
| Reverse import distance | Import hops from candidate back to the anchor in the parent, nullable beyond 12 hops or when unreachable in the resolved graph |
| Prior churn | Added plus deleted lines over known eligible changes in the preceding 20 first-parent commits, nullable if any candidate line count is unavailable |
| Prior changes | Eligible commits changing the candidate in the same prior window |
| Prior pair support | Eligible commits changing both literal paths in that window |

Historical feature rows retain the exact preceding commit IDs. The timeline retains first-parent links and exclusions. Validation rejects future cutoff or history IDs, duplicate pairs and overlapping or altered split manifests. Temporal splits group all rows from one event and cut eligible events oldest to newest at 60% and 80%. The separate transfer manifest holds out entire declared lineages for validation and test. It rejects overlapping input commit histories, including mislabeled mirrors. Lineage IDs are reviewed metadata. This does not detect source copies in projects with disjoint commit IDs. No source, model artifact or dataset JSON is checked into StratiGraph.

### Pinned pilot cohort

Use local, checkout-free Git object databases. Clone at most 61 commits, or create a new scratch repository and fetch only the exact revision with `git fetch --depth=61 --no-tags URL REVISION`. Do not run project dependencies, hooks or source. The top-level license files below identify the recorded terms. These runs kept source and row JSON locally and published only aggregate measurements and provenance.

| Project lineage | Pinned revision | Recorded license | Eligible events | Positive/negative pairs |
|---|---|---|---:|---:|
| BurntSushi/ripgrep | `3e85c6c148fdce38a99ceeb9d2780dc7b03b4a4f` | [MIT](https://github.com/BurntSushi/ripgrep/blob/3e85c6c148fdce38a99ceeb9d2780dc7b03b4a4f/LICENSE-MIT) or [Unlicense](https://github.com/BurntSushi/ripgrep/blob/3e85c6c148fdce38a99ceeb9d2780dc7b03b4a4f/UNLICENSE) | 32 | 220 / 7,107 |
| helix-editor/helix | `ffcec2edeb996a0169ca50e5d3e707cf1a1fb4b4` | [MPL-2.0](https://github.com/helix-editor/helix/blob/ffcec2edeb996a0169ca50e5d3e707cf1a1fb4b4/LICENSE) | 48 | 48 / 17,042 |
| starship/starship | `adeae9bdfd7a6b570f5b6b186a2c96717fa4f50f` | [ISC](https://github.com/starship/starship/blob/adeae9bdfd7a6b570f5b6b186a2c96717fa4f50f/LICENSE) | 17 | 256 / 14,009 |
| dtolnay/anyhow | `d31ea48146d747359f550c4df79914b9c75aeefe` | [MIT](https://github.com/dtolnay/anyhow/blob/d31ea48146d747359f550c4df79914b9c75aeefe/LICENSE-MIT) or [Apache-2.0](https://github.com/dtolnay/anyhow/blob/d31ea48146d747359f550c4df79914b9c75aeefe/LICENSE-APACHE) | 9 | 0 / 324 |
| rust-lang/log | `38d4dd42bac93ebca745e1d5e935205275ae8861` | [MIT](https://github.com/rust-lang/log/blob/38d4dd42bac93ebca745e1d5e935205275ae8861/LICENSE-MIT) or [Apache-2.0](https://github.com/rust-lang/log/blob/38d4dd42bac93ebca745e1d5e935205275ae8861/LICENSE-APACHE) | 0 | 0 / 0 |
| sharkdp/fd | `d5e53849ce96ee1dd8a9a8daa50942bc820d7811` | [MIT](https://github.com/sharkdp/fd/blob/d5e53849ce96ee1dd8a9a8daa50942bc820d7811/LICENSE-MIT) or [Apache-2.0](https://github.com/sharkdp/fd/blob/d5e53849ce96ee1dd8a9a8daa50942bc820d7811/LICENSE-APACHE) | 0 | 0 / 0 |

Use a 50-commit window. The same extraction command applies to each project by substituting the recorded values.

```powershell
strata dataset RIPGREP_OBJECT_ROOT 3e85c6c148fdce38a99ceeb9d2780dc7b03b4a4f 50 https://github.com/BurntSushi/ripgrep BurntSushi/ripgrep "MIT OR Unlicense" > ripgrep.json
strata dataset-transfer helix-editor/helix starship/starship ripgrep.json helix.json starship.json > transfer.json
strata experiment ripgrep.json 73 > ripgrep-experiment.json
```

The observed dataset fingerprints were:

- ripgrep `577da2be793a5af717c20a526d0f7f597c16401b6d03d1352b44bc75564b2fe2`
- helix `9ccb4d2804665182df101a8569f2aa68d4f7139781201f20225ade3daf7550cb`
- starship `55e479e20cf317334759b1e91a97f79584c6714a731101daac6ee5511f96c153`

The transfer manifest reserves ripgrep for training, Helix for validation and Starship for test. This run validated the transfer split and did not fit a transfer model. The 50-commit extraction took 30.2 s for ripgrep, 72.2 s for Helix and 43.2 s for Starship. The log and fd windows excluded 48 and 46 merges respectively. Training on the anyhow input rejected its lack of positive examples.

## M5.02 / FR-21 and FR-24 temporal experiment

The offline candidate is a class-weighted logistic regression. It uses zero filling plus explicit missingness indicators, standardizes using training rows only, clips standardized inputs to ±12, and applies a fixed 0.001 L2 weight penalty. Candidate optimization uses seed 73 and selects the best validation MRR among learning rates 0.01 and 0.03 and epoch counts 8 and 24. Ties prefer the earlier grid entry. Baseline and candidate ranks use identical candidate sets and break score ties by relative path. The ripgrep training split had 19 events and 134 positive / 3,909 negative pairs. Validation had six events and 4 positive / 812 negative pairs. Validation selected rate 0.03 and eight epochs with MRR 0.0895 before scoring the held-out fold.

The held-out fold had seven events and 24 event-anchor groups, of which 23 had a positive. It contained 82 positive and 2,386 negative pairs. Precision and reciprocal rank average across all anchors, including zero-positive anchors. Recall averages across positive anchors. At each cutoff the precision denominator is the smaller of cutoff and candidate count. Variance is sample variance across event MRR values.

| Method | P@1 | R@1 | P@3 | R@3 | P@5 | R@5 | MRR | Event variance |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Prior change frequency | 0.2917 | 0.0870 | 0.2083 | 0.1826 | 0.2083 | 0.2696 | 0.4124 | 0.1584 |
| Prior pair support | 0.2917 | 0.0870 | 0.1944 | 0.1478 | 0.1333 | 0.1652 | 0.3422 | 0.1288 |
| Reverse import distance | 0 | 0 | 0 | 0 | 0 | 0 | 0.0436 | 0.0006 |
| Logistic regression | 0 | 0 | 0.1389 | 0.1391 | 0.1167 | 0.1739 | 0.2249 | 0.0280 |

Two runs on a Windows 11 Ryzen 7 7435HS machine produced identical model parameters and ranking metrics. Each run took 10 ms for the training grid and validation. End-to-end times were 203 and 198 ms with sampled peak working sets of 11.89 and 11.99 MiB. Held-out logistic scoring and ranking took 0.1752 and 0.1749 ms across all 2,468 pairs. These are small-cohort pilot results. The prior-frequency baseline led every reported cutoff, and the learned candidate remains experimental. No model is active in the workbench.

The synthetic fixture rejects a future source cutoff, future history and overlapping temporal folds. It verifies parent-only features and deterministic fit after changing held-out data. Dataset collection and experiment output use the CLI. Model activation, portable artifact checks, ML Lab, anomaly and cluster studies, and the M5 exit review remain open.
