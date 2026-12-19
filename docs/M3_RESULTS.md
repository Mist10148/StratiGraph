# M3 Windows acceptance record

[README](../README.md) · [Tasks](../tasks/phase_tasks.md#m3-incremental-and-multilanguage-indexing) · [Supported constructs](CAPABILITIES.md)

M3.01, M3.02, M3.04 and exit cover FR-11, FR-12, FR-14 and FR-15. M3.03 / FR-13 is optional and deferred until a named producer, pinned interchange format and matching revision fixtures can support interoperability and rejection tests. No semantic index is loaded. This record covers Windows development builds only.

## Verification

Use the [M2 environment and build commands](M2_RESULTS.md#integrated-acceptance). At `6231145` the release build, formatting, workspace check, Clippy, 28 Rust tests in Cargo offline mode and two frontend tests passed. The additional configuration cancellation assertions in `a9f46b1` passed in the refresh suite. Reproduce specific cases with these commands.

```powershell
cargo test --locked -p strata --test refresh --test languages --test similarity
cargo test --locked -p strata --lib registry_contract
```

- The [refresh tests](../engine/tests/refresh.rs) compare against full scans after edits, create, rename, delete, configuration changes, missing notifications, stale versions, malformed cache records and cancellation. A staged cancellation allowed another reader to see the complete old snapshot. All adapters matched the full build on recovery.
- File handles are mapped to relative paths and finding IDs derived from handles are normalized. Search is compared by ordered path and declaration. Snapshot IDs, creation times, elapsed time and cache accounting are run-specific. The comparison retains symbols, exact spans, hashes, coverage, errors, metrics, ordered references, candidates, findings and similarity scores.
- The [mixed fixture](../engine/tests/languages.rs) verifies syntax errors, nested declarations, aliases, TSX, dynamic imports and cross-language isolation. The Windows app and CLI reported 13 declarations in a four-file variant excluding the error and TSX files. Eight of nine sites remained unresolved. Only Rust linked the same-name function.
- The [similarity fixture](../engine/tests/similarity.rs) returned three pairs among two exact copies and one variable rename. Imports, short boilerplate and unrelated code produced none. On desktop the renamed pair showed 41 shared shingles out of 41, a 0.80 threshold and two working spans of 123 and 119 bytes. Similarity is an inferred candidate. No code is modified.
- Suppression remained attached across an unrelated addition. Edited evidence, deletion and recreation, or a changed rule key removed the decision. M2 decisions remain snapshot-local.

## Branch and latency checks

A disposable Git fixture contained a Rust crate root and two sibling modules importing one another, plus Python, JS, TS and TSX files. A second branch changed one provider and the Python file, renamed the TS file and removed the JS file. Switch branches externally, run `strata refresh ROOT`, capture analyze and search, then compare with a clean scan in a separate application data directory. Both directions matched. The engine timer reported 4 and 5 ms, three reused files and one possible rename in each direction. Git status remained clean. The application does not invoke Git.

On the same Windows machine at `6231145`, a release CLI scan of the StratiGraph working tree indexed 27 Rust and seven TypeScript files, 186,699 bytes, in 118 ms. Three unchanged refreshes reused all 34 files in 61, 68 and 69 ms. No syntax diagnostics remained. The sorted path and file SHA-256 digest before and after was `0f34441c8c435384c6846811860a5c138b64cff08ba2481dd16a216d04d24137`. Line endings can change checkout sizes. Timers exclude final publication and rendering. Caches were warm. These measurements do not predict large-project latency.

Use the [CLI commands](../README.md#windows-cli) with default settings and a fresh index, followed by three refreshes. The worker rereads and hashes every candidate, reuses only matching parse metadata and rebuilds all relationships. Configuration, grammar and resolver changes force a full parse. A missing, incompatible or malformed cache entry falls back to parsing that file. No watcher, compiler-level resolution or external semantic import is claimed. Similarity is limited to eligible whole Rust files.
