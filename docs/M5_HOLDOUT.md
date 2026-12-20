# M5 and M6 evaluation freeze

Reproduce the [pilot](M5_RESULTS.md) separately. Train on ripgrep and Starship in that order. Validate on Helix. Reserve each of the following unrelated lineages as a separate test, using the same frozen training and validation data in both runs.

| Test lineage | Revision | License file |
|---|---|---|
| casey/just | `4aadabce262a9e35618a86e8863d23996c62ebef` | [CC0-1.0](https://github.com/casey/just/blob/4aadabce262a9e35618a86e8863d23996c62ebef/LICENSE) |
| sharkdp/bat | `486090bdb6aa222eef5fe41dc5d7b10315ba0ba2` | [MIT](https://github.com/sharkdp/bat/blob/486090bdb6aa222eef5fe41dc5d7b10315ba0ba2/LICENSE-MIT) |

Use depth 61, a 50-commit window and the pilot eligibility, feature, tie and negative policies. Keep exclusions and zero-positive anchors. Report unusable folds without replacement. Check shared commit IDs and producer compatibility. Record split fingerprints before fitting.

Use seed 73, the pilot logistic grid and validation MRR for selection. Compare prior frequency, pair support and reverse import distance on the same rows. Report MRR and precision and recall at 1, 3 and 5 per test project. For the optional CPU comparison use the same rows, training-only normalization, weighted binary loss and a single eight-unit ReLU hidden layer. Select epochs by validation MRR only. Require a consistent improvement over the strongest baseline across projects, acceptable inference cost and replay before considering promotion. Inconclusive results retain frequency.
