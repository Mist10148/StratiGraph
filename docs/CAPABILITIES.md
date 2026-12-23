# Language coverage and analysis rules

[StratiGraph](../README.md) / [Product requirements](../PRD.md)

**Rust syntax** — M1 uses Tree-sitter Rust 0.24.2. The [declaration fixture](../engine/tests/declarations.rs) checks these L1 cases.

| Construct | Verified behavior |
|---|---|
| Modules and functions | Duplicate names in inline modules retain their enclosing scope and distinct spans |
| Types | Structs, enums and traits expose their declaration ranges |
| Methods | Impl methods and trait signatures carry their enclosing type or trait |
| Tests | A directly preceding `#[test]` identifies a test function |
| Malformed files | A valid declaration before broken syntax remains visible with a diagnostic |

Positions use half-open UTF-8 byte ranges with one-based lines and Unicode scalar columns. Qualified names use lexical scopes within each file. Files with the same declaration remain separate. The engine does not expand macros, evaluate conditional compilation, run build scripts, infer trait dispatch or resolve external crates. Generated source is analyzed only if already present and included.

Search trims and lowercases the query and matches literal substrings of normalized paths or qualified names. The SQLite fallback uses parameterized `instr` queries, ordered by path and insertion order, with 25 displayed results and one lookahead. It scans labels and can slow down on large snapshots. No full-text query syntax is required.

The single worker processes one file at a time with no pending file queue. Defaults are 2 MiB per file, 256 MiB cumulative and 50,000 Rust candidates. Discovery skips links, VCS directories, common build outputs and names excluded through settings, `.gitignore` or `.ignore`. Limits include 48 directory levels, 100,000 entries per directory, 20,000 declarations per file and 500,000 per snapshot. A hard failure preserves the previous snapshot. Overview lists up to 50 diagnostics.

## Structural coverage

The [resolver fixture](../engine/tests/resolution.rs) and [graph fixture](../engine/tests/graph.rs) exercise a Rust syntax subset. This is a source graph, independent of Cargo builds.

| Construct | rust.scope.v1 behavior |
|---|---|
| Local calls | Match a unique free function in the same lexical module. Retain scope, owner, byte range and up to eight candidates. Block potential parameter and local shadows conservatively across their owner. |
| Modules | Inline modules and direct sibling files declared by a single lib.rs or main.rs in the same directory. No Cargo target discovery, custom paths, recursive file module loading or mod.rs mapping. |
| Imports | Simple crate, self and single super paths, grouped leaves and aliases for functions, structs, traits and enums. Root-relative names require a supported local declaration. A grouped leaf span selects its binding, and the recorded name includes its prefix. |
| Calls through imports | An explicit unique binding can resolve a free function. Constructors and dynamic method dispatch stay unresolved. |
| Partial information | Unsupported syntax, ambiguous declarations, conditional targets, opaque macro scopes and uncertain visibility can prevent resolution. No type checking or inference of build configuration. Reference extraction covers imports, call targets and macro invocations. |
| Projections | File endpoints, directed from consumer to provider. Distinct resolved imports alone count for fan-in, fan-out and cycles, including self-imports. Calls appear on the map. Unresolved sites appear in Analysis. Package labels approximate directories preceding src. |

An SCC yields one witness, with evidence IDs in traversal order. Its first member by file ID anchors the finding. Import cycles are derived and medium severity. Unresolved sites are informational. M2 suppressions are snapshot-local. New decisions survive replacement only when the versioned rule, grammar, affected paths, content hashes, summary and supporting sites match. Changed or deleted evidence drops the decision. A rescan discards the previous snapshot.

The scan accepts up to 20,000 sites per file, 250,000 per snapshot and 50,000 shadow entries per file. Site and declaration metadata are retained in memory during resolution. Queries rebuild the full analysis from SQLite before returning bounded results. Large snapshots can be slow and memory intensive.

The desktop repository map samples up to 80 files and 150 resolved sites. Its **All matching results** lists page through the same filtered scope at 25 rows per page. A link is eligible when both endpoint files match the path and package filters and its kind matches the link filter. Each row retains its snapshot and source evidence.

## Repository wiki coverage

The wiki groups indexed files by first-level directory and pages through them 40 at a time. A file guide shows up to 100 declarations and reference sites. Type cards use declared lexical scopes. The sequence view shows up to 12 static call paths per file with at most four steps each. It follows uniquely resolved calls with a single next call site and shows where resolution, branching, cycles, or limits stop the path. Runtime ordering and inheritance need language evidence the current adapters do not provide.

GitHub tracking indexes the supported regular files available in a pinned commit archive. Archive rules can exclude tracked files. Git history comparisons still use local Git repositories with accessible objects. The GitHub cache follows one selected branch per workspace and keeps the latest published revision for offline evidence.

## Windows workbench coverage

| View | Supported workflow | Evidence limits |
|---|---|---|
| Wiki and Explorer | Narrow names, paths, or resolved references by scope. Open a Rust declaration walkthrough and inspect its call sites. | Selection rebinds by relative path and declaration identity after refresh. A walkthrough follows up to 12 entry calls and four steps per path. |
| Architecture and Evolution | Inspect resolved file edges, compare two pinned revisions, and trace scoped consumers. | Direction comes from the indexed dependency. Revision comparisons with different producers or scan settings withhold deltas. |
| Metrics | Rank files, inspect the treemap, and open comparable retained revision measurements. | Area uses physical lines. Fill uses approximate complexity. Unavailable measures stay separate from measured zero, and the trend follows indexing order. |
| Investigations | Reopen local notes and backlinks, review authored findings and open questions, and check source citations in the pinned snapshot. | Citation checks verify indexed source bytes and span bounds. Claims in the notes are user-authored. Missing, changed, or expired source is reported as unavailable. |
| Walkthrough export | Preview and save selected call steps as a new plain-text file outside the analyzed repository. | The export includes relative paths, coordinates, versions, coverage, and stop reasons. It contains no source excerpts. |

The [Windows verification record](WORKBENCH_RESULTS.md) lists the tested desktop and CLI flows. Optional narration, semantic import, local encoders, and system-wide accessibility and installation acceptance are pending.

## Similarity candidates

`rust.shingles.v1` compares complete syntax-valid Rust files. It walks Tree-sitter leaves in order, excluding comments, attributes and use declarations. A token is a grammar kind ID, so names and literal spellings of the same kind collapse. Each file needs 45–4,096 retained tokens and at least 24 distinct contiguous five-token sequences. Short and repetitive boilerplate is excluded.

An inverted index nominates files sharing a sequence. The score is the exact set intersection size divided by the union size. A candidate requires Jaccard ≥ 0.80. Both complete file spans are evidence. The score describes token similarity only. Review candidates manually. The first 128 eligible files in scan order and up to 500 matches are considered. Limits produce a diagnostic. Older snapshots require a rescan.

## Partial syntax adapters

The [mixed repository fixture](../engine/tests/languages.rs) verifies named declarations, nested scopes, alias bindings and syntax diagnostics. Coverage counts extracted unsupported sites separately from syntax errors and failed files. Discovery skips before adapter selection stay in the global skip counts.

| Adapter | Verified declarations and sites | Limits |
|---|---|---|
| Python 0.25.0 (.py) | Nested functions and classes, from-import aliases, calls and dynamic attributes | Methods are scoped functions. No evaluation, module lookup, attribute resolution or environment loading. |
| JavaScript 0.25.0 (.js, .jsx, .mjs, .cjs) | Named exported functions, classes, methods, renamed imports and dynamic import sites | No runtime loading, package or module resolution. |
| TypeScript 0.23.2 (.ts, .mts, .cts, .tsx) | Classes, methods, named TSX functions, renamed and type-only import statements | No compiler services or type inference. |

These adapters provide L1 and selected L2 syntax. They record imports and call sites as unresolved with no candidates. They never enter Rust lookup. They measure physical and blank lines. Code, comment, decision and coupling metrics remain unavailable. No coverage guarantee applies to anonymous functions, computed names, destructuring or re-exports. A named export is searchable by its declaration, without a resolved export edge.

## Capability levels

| Level | Capability |
|---|---|
| L0 | Discover and classify file |
| L1 | Parse syntax and extract declarations/spans |
| L2 | Extract imports, scopes, reference sites and defined structural metrics |
| L3 | Resolve supported symbol relationships with verified semantics |
| L4 | Additional specialized language-specific analyses |

Rust M1 = supported L1 constructs, not L3. Rust macro expansion, cfg-dependent declarations, trait dispatch, external crates and generated code must remain explicitly limited. Rust M2 supports the selected L2/L3 constructs above. Python and JS/TS have the partial levels above. Later Go, Java, C/C++, C#, PHP, others follow demand and tests. External packages, build configuration, generated code, macros, reflection and dynamic dispatch can limit precision/recall. Per-feature coverage is more informative than a single global language badge.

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
| Impact ranking | On complete local Git snapshots, rank 1–500 other indexed Rust files by prior changes or an explicitly selected compatible logistic model. Show up to 20 in the desktop view. Predict the next eligible event conditional on the anchor changing. Scores are uncalibrated. [Model card](M5_HOLDOUT.md) |
| ML Lab | Seeded temporal CPU training, replay, selection and portable JSON. Transfer training runs through the CLI. Burn requires the optional research feature. The structural study compares three-neighbor distances with robust deviation and reports cluster agreement without semantic labels. |
| Wiki evidence | Local symbol and path search checks up to eight hits against snapshot source, with a 32 KiB record bound. It reports indexed locations and abstains on stale source. Gemini requires a separate review of each payload. |
| Churn | Added/deleted lines per file per bounded revision history, document merges/renames/binary/submodule treatment |
| Change coupling | Commit co-occurrence/support and normalized association over explicit window, cap bulk commits, no causal interpretation |
| Drift | Graph snapshot diff, new cycles, metric changes and boundary violations. Comparable adapter/rule versions and coverage checked |
| Recommendations | Rule-based “inspect these dependencies”, “review highly coupled module”, “consider extracting repeated logic”. Link evidence and avoid automatic edits |

## Coverage reporting

M4 history follows first parents over a pinned commit window. It records merge, bulk and shallow exclusions and uses exact unique blob matches for rename candidates. Historical co-change reports support and Jaccard over commits touching either path. Static Impact follows only resolved dependency sites and returns a single shortest path per consumer. Import cycles and fan counts continue to use the resolved import projection.

Evolution matches file identity by exact relative path and declarations by path, kind, qualified name and occurrence order. Distinct relationships match by source path, target path and relationship type. Import cycles match by their sorted member paths and include witness edges. A unique exact-content match among removed and added paths is a possible move. Coverage flags qualify observed deltas and incompatible versions or scan policies suppress comparison output. [M4 history policies and verification](M4_RESULTS.md).

Report discovered, indexed, skipped and failed files separately. Count unsupported constructs and unresolved sites. A measured zero requires a supported calculation over a known scope. If the calculation cannot run, show the reason.

For a finding, retain the rule, severity, evidence links and affected scope. A suppression records its reason and scope without deleting the underlying evidence. See [evaluation](EVALUATION.md) for fixture checks.
