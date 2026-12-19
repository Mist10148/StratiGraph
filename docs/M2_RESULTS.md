# M2 Windows acceptance record

[README](../README.md) · [Phase tasks](../tasks/phase_tasks.md#m2-structural-analysis) · [Capabilities](CAPABILITIES.md) · [Example export](M2_EXAMPLE.json)

## Resolver labels

The [independent Rust labels](../engine/tests/resolution.rs) at `d81a1f4` test the supported subset, including cases where the expected behavior is to abstain. Run `cargo test --locked -p strata --test resolution`.

| Case | Expected supported links | Correct links | Unresolved |
|---|---:|---:|---:|
| Scoped functions and import alias | 4 | 4 | 6 |
| Restricted, conditional, nested and macro bindings | 0 | 0 | 6 |
| Grouped aliases, type import and wildcard isolation | 3 | 3 | 2 |
| Total | 7 | 7 | 14 |

For these labels precision, recall and F1 were each 1.0 with seven true positives and zero false positives or false negatives. Fourteen of 21 sites remained unresolved (66.7%). The oracle counts unsupported constructs as expected abstentions. This does not measure compiler-equivalent resolution or real-world precision.

The [sanitized export](M2_EXAMPLE.json) uses the [five-file fixture](../engine/tests/graph.rs) and replaces the repository fingerprint with 64 zeroes. Run the CLI export command in the README against a copy of those five inputs. Compare by path and span because IDs and timing depend on index history.
