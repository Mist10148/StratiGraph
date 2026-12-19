# Language coverage and analysis rules

[StratiGraph](../README.md) / [Product requirements](../PRD.md)

**Current coverage** — M1 uses Tree-sitter Rust 0.24.2. The [declaration fixture](../engine/tests/declarations.rs) checks these L1 cases.

| Construct | Verified behavior |
|---|---|
| Modules and functions | Duplicate names in inline modules retain their enclosing scope and distinct spans |
| Types | Structs, enums and traits expose their declaration ranges |
| Methods | Impl methods and trait signatures carry their enclosing type or trait |
| Tests | A directly preceding `#[test]` identifies a test function |
| Malformed files | A valid declaration before broken syntax remains visible with a diagnostic |

Positions use half-open UTF-8 byte ranges with one-based lines and Unicode scalar columns. Qualified names use lexical scopes within each file. Files with the same declaration remain separate. The engine does not expand macros, evaluate conditional compilation, run build scripts, infer trait dispatch or resolve imports and external crates. Generated source is analyzed only if already present and included.

Search trims and lowercases the query and matches literal substrings of normalized paths or qualified names. The SQLite fallback uses parameterized `instr` queries, ordered by path and insertion order, with 25 displayed results and one lookahead. It scans labels and can slow down on large snapshots. No full-text query syntax is required.

The single worker processes one file at a time with no pending file queue. Defaults are 2 MiB per file, 256 MiB cumulative and 50,000 Rust candidates. Discovery skips links, VCS directories, common build outputs and names excluded through settings, `.gitignore` or `.ignore`. Limits include 48 directory levels, 100,000 entries per directory, 20,000 declarations per file and 500,000 per snapshot. A hard failure preserves the previous snapshot. Overview lists up to 50 diagnostics.

## Planned support

| Level | Capability |
|---|---|
| L0 | Discover and classify file |
| L1 | Parse syntax and extract declarations/spans |
| L2 | Extract imports, scopes, reference sites and defined structural metrics |
| L3 | Resolve supported symbol relationships with verified semantics |
| L4 | Additional specialized language-specific analyses |

Rust M1 = supported L1 constructs, not L3. Rust macro expansion, cfg-dependent declarations, trait dispatch, external crates and generated code must remain explicitly limited. Rust M2 adds selected L2/L3 constructs with fixture-backed rules. Python and JS/TS M3 have stated partial levels. Later Go, Java, C/C++, C#, PHP, others follow demand and tests. External packages, build configuration, generated code, macros, reflection and dynamic dispatch can limit precision/recall. Per-feature coverage is more informative than a single global language badge.

## Reading a result

Suppose `a.rs` and `b.rs` both declare `parse`. M1 should return two hits with separate paths and spans. In M2, a bare call without enough scope information stays unresolved. A unique supported import can establish a dependency.

For resolved imports `A → B`, `B → A` and `C → A`, the cycle contains A and B. A has two inbound neighbors. A reverse search from B reaches A directly and C through A. Exclude the starting node from its own impact list and report any depth or size limit.

## Rust metrics v1

Count physical lines with LF or CRLF separators, without an extra line after a final newline. Whitespace-only lines are blank. Mask Tree-sitter comments outside opaque macro invocations. Remaining nonblank text counts as code, including mixed lines. Other nonblank lines count as comments. Per-file approximate complexity starts at one and adds one for each if, while, for and match arm, including wildcard arms. It excludes Boolean operators, unconditional loops and macro expansions. Syntax errors leave code, comment and complexity unavailable.

## Analysis definitions

SCC means strongly connected component. BFS means breadth-first search. Record the graph projection, rule version and coverage with each calculation.

| Analysis | Method and guardrails |
|---|---|
| Size | Physical lines, code/comment/blank classification only where defined. Language-specific limitations |
| Complexity | Approximate cyclomatic complexity = 1 + explicitly defined control-flow decision constructs in supported language. Version definition. Not a guarantee of behavior |
| Coupling | Distinct inbound/outbound neighbor count on selected resolved dependency projection. Report scope/filter |
| Cycles | SCC (size > 1 or self-loop) on directed dependency projection. Produce concrete edge path and evidence |
| Hotspots | Transparent thresholds, normalized cohorts and optional churn. Show raw features and threshold |
| Similar code | Token normalization, k-shingles, candidate hashes, exact Jaccard or verified similarity. Exclude boilerplate/short snippets using documented rules |
| Potential dead code | No known static incoming uses in a documented projection. Exclude exports, tests and likely dynamic entry points. Explicitly heuristic |
| Impact | Reverse BFS, deduplicated direct/transitive consumers with shortest explanation paths and truncation. Not runtime failure prediction |
| Churn | Added/deleted lines per file per bounded revision history, document merges/renames/binary/submodule treatment |
| Change coupling | Commit co-occurrence/support and normalized association over explicit window, cap bulk commits, no causal interpretation |
| Drift | Graph snapshot diff, new cycles, metric changes and boundary violations. Comparable adapter/rule versions and coverage checked |
| Recommendations | Rule-based “inspect these dependencies”, “review highly coupled module”, “consider extracting repeated logic”. Link evidence and avoid automatic edits |

## Coverage reporting

Report discovered, indexed, skipped and failed files separately. Count unsupported constructs and unresolved sites. A measured zero requires a supported calculation over a known scope. If the calculation cannot run, show the reason.

For a finding, retain the rule, severity, evidence links and affected scope. A suppression records its reason and scope without deleting the underlying evidence. See [evaluation](EVALUATION.md) for fixture checks.
