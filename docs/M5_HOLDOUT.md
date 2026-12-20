# M5 and M6 evaluation freeze

Reproduce the [pilot](M5_RESULTS.md) separately. Train on ripgrep and Starship in that order. Validate on Helix. Reserve each of the following unrelated lineages as a separate test, using the same frozen training and validation data in both runs.

| Test lineage | Revision | License file |
|---|---|---|
| casey/just | `4aadabce262a9e35618a86e8863d23996c62ebef` | [CC0-1.0](https://github.com/casey/just/blob/4aadabce262a9e35618a86e8863d23996c62ebef/LICENSE) |
| sharkdp/bat | `486090bdb6aa222eef5fe41dc5d7b10315ba0ba2` | [MIT](https://github.com/sharkdp/bat/blob/486090bdb6aa222eef5fe41dc5d7b10315ba0ba2/LICENSE-MIT) |

Use depth 61, a 50-commit window and the pilot eligibility, feature, tie and negative policies. Keep exclusions and zero-positive anchors. Report unusable folds without replacement. Check shared commit IDs and producer compatibility. Record split fingerprints before fitting.

Use seed 73, the pilot logistic grid and validation MRR for selection. Compare prior frequency, pair support and reverse import distance on the same rows. Report MRR and precision and recall at 1, 3 and 5 per test project. For the optional CPU comparison use the same rows, training-only normalization, weighted binary loss and a single eight-unit ReLU hidden layer. Select epochs by validation MRR only. Require a consistent improvement over the strongest baseline across projects, acceptable inference cost and replay before considering promotion. Inconclusive results retain frequency.

## Reproduction

Run the release CLI from the trusted workspace. Use local files outside the checkout for all inputs and outputs. Use PowerShell 7.4 or later for byte-preserving native redirection. Load the three unchanged [pilot datasets](M5_RESULTS.md#pinned-pilot-cohort) with their recorded pins, lineage strings and license strings. Fetch the two new pins with the same depth and no checkout. The initial runs used shallow clones at those heads.

```powershell
strata dataset JUST_ROOT 4aadabce262a9e35618a86e8863d23996c62ebef 50 https://github.com/casey/just casey/just CC0-1.0 > just.json
strata dataset BAT_ROOT 486090bdb6aa222eef5fe41dc5d7b10315ba0ba2 50 https://github.com/sharkdp/bat sharkdp/bat MIT > bat.json
strata dataset-transfer helix-editor/helix sharkdp/bat ripgrep.json starship.json helix.json bat.json
strata dataset-transfer helix-editor/helix casey/just ripgrep.json starship.json helix.json just.json > just.freeze
strata experiment ripgrep.json 73 > newpilot.json
strata model-replay newpilot.json ripgrep.json
strata experiment-transfer helix-editor/helix casey/just 73 ripgrep.json starship.json helix.json just.json > transfer1.json
strata replay-transfer helix-editor/helix casey/just transfer1.json ripgrep.json starship.json helix.json just.json
cargo build --release --locked -p strata --features neural --example neural
neural ripgrep.json
neural ripgrep.json starship.json helix.json just.json
```

The optional example executable is in `target/release/examples`. The last two inputs of a transfer run specify validation and test lineages. Restore file arguments to the same order for replay. The CLI verifies the aggregate manifest and ordered fold hashes. The logistic probe and replayed MRR tolerate absolute drift of 1e-12.

## M5.02–M5.04 and M6A.01 model card

**Decision.** Use prior change counts by default on eligible historical snapshots. Keep logistic selection explicit and the Burn experiment outside the desktop build. Use rankings for file review after a known anchor changes. Scores do not estimate defect probability, runtime effects or causation. Working trees, truncated indexes and absent history cannot support this prediction. Graph paths remain independent. No weights or datasets ship.

**Cohorts.** Training comprised 49 events with 476 positive and 21,116 negative pairs. Helix supplied 48 validation events with 48 positives and 17,042 negatives. All 50 bat commits were merges, so that test was rejected. Just excluded 15 events without eligible anchors or candidates and one without history. Its 34 remaining events yielded 284 anchors, including two with no positives, and 9,506 positive and 68,558 negative pairs. No other test was substituted.

Only reverse import distance had missing values. Counts were 7,314 in ripgrep, 14,265 in Starship, 17,088 in Helix and 78,064 in just. The just graph ranking therefore measures relative-path tie order only. These projects support one usable new transfer estimate, with no measure of between-project variation. A large event can dominate the anchor average.

| Fingerprint | BLAKE3 |
|---|---|
| Just dataset | `7ed9e1bf350ee6ddffd9864d4edbdcec272ce11b12e7a22b8445ac1c3e615fc6` |
| Lineage manifest | `4c447c5d237d3f9a2424d4fcf25b979aba1b77dada451660bd65f387709baec3` |
| Train | `92f6519a99171394adab1bd7f1744a68377f7ead7935042bb3afc563ea922cfd` |
| Validation | `e841111a0fa227544bd06cbcd18f2b227010f317c64ecb054a3d938c5bab7c44` |
| Test | `7d4dfd466e7de918acb38a8e8d3f61fbe6084b0a72f09d60caaef9ad8e759486` |

**Training.** Logistic regression selected rate 0.01 and eight epochs for transfer. Both runs reproduced artifact checksum `a5de8c806b9183234b57718c4274195cd9ebc68fffe01af8c92a5c8362cc1b4b`. The existing ripgrep temporal run replayed at MRR 0.224927. The [Burn ndarray](https://docs.rs/burn-ndarray/0.18.0/burn_ndarray/) f32 CPU probe verified a fixed matrix product and ReLU before fitting. The 11–8–1 network used seed 73, class-balanced binary cross-entropy and full-batch gradient descent at 0.1. Stop after six epochs without improvement or 40 epochs. The best validation epochs were six on ripgrep and five on transfer. Scoring used the scalar forward pass after an in-memory JSON round trip, checking every held-out logit within 1e-5. Both repeated fits reproduced their weight hashes. No saved neural deployment format is supported.

| Just test | P@1 | R@1 | P@3 | R@3 | P@5 | R@5 | MRR | Event variance |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Frequency | .4824 | .0333 | .3779 | .0850 | .3986 | .1337 | .6198 | .1075 |
| Pair support | .2359 | .0286 | .1772 | .0593 | .2063 | .0945 | .3482 | .0701 |
| Import distance | 0 | 0 | .0023 | .0035 | .0732 | .0106 | .1092 | .0034 |
| Logistic | .4296 | .0224 | .3415 | .0643 | .2873 | .1012 | .5306 | .0734 |
| Burn | .4085 | .0185 | .2394 | .0522 | .3000 | .0946 | .5291 | .0797 |

On the previously seen seven-event ripgrep test, Burn scored MRR .4828 against frequency .4124. Burn precision/recall was .3750/.1130 at one, .2917/.2174 at three and .2167/.2725 at five. Event variance was .1301. The advantage did not transfer. A later desktop training check used just's temporal split after transfer evaluation. That check is excluded from selection and future work should reserve new lineages.

| Windows 11 release, Ryzen 7 7435HS | Training and validation ms | Test ranking ms | Peak process working set MiB |
|---|---|---|---|
| Ripgrep logistic | 10, 11 | .182, .192 | 11.39, 11.29 |
| Ripgrep Burn | 16, 15 | .365, .475 | 12.00, 11.95 |
| Transfer logistic | 71, 67 | 7.870, 7.757 | 98.12, 98.05 |
| Transfer Burn | 91, 90 | 12.239, 11.448 | 97.37, 97.54 |

Process peaks include dataset loading. Frequency ranking took .222 and .328 ms on ripgrep and 6.469 and 6.565 ms on just. Repeating one seed measures reproducibility only.
