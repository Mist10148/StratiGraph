# Privacy and local data

[StratiGraph](../README.md) / [Product requirements](../PRD.md)

Treat the selected repository, imported artifacts and model output as untrusted inputs.

## Local boundaries

- Read-only analysis. Do not execute scanned code, builds, tests, package installation, scripts, macros/build hooks or follow repository text instructions. Development commands for StratiGraph itself are allowed.
- The local core runs offline without an account or outbound analytics. Explicit GitHub tracking reads the selected repository. Optional hosted explanations send only a reviewed payload after approval. Launching tools that may execute repository code requires explicit user trust, scope and documentation.
- Enforce canonical root, no symlink traversal by default, path checks, reject unsafe relative paths. Avoid shell interpolation. Bound files, DB, models, queues and memory. Handle unsupported/binary/invalid encoding/permissions explicitly.
- No accidental secret logging, raw token/full source dumps by default, exported paths relative. State which metadata is persisted. Exclusions and cache deletion. Models and analysis artifacts may encode project information. Treat as private.
- Index is local and disposable. Error recovery preserves completed state. Integrity checks, migrations and backup strategy for schema changes.
- Validate model and semantic index inputs. Trusted source requirement and non-executable artifact formats. No arbitrary plugins or auto-downloads.

## Data lifecycle

| Data | Location and purpose | User control |
|---|---|---|
| Root and scan configuration | Local application data for reopening a project | Change exclusions or forget the project |
| Paths, hashes, symbols, spans and diagnostics | SQLite snapshots for search and evidence | Rescan or remove the local index |
| Source text | Read on demand within the selected root | Exclude paths and verify the indexed hash |
| Datasets, embeddings and models | Separate private artifacts with provenance | Inspect, disable or delete separately |
| Structural data | Reference names, candidates, hashes, metrics and local suppression reasons, parse metadata, normalized token kind IDs and similarity pairs in SQLite | Rescan or remove the index. Avoid sensitive text in reasons. |
| Graph performance | Up to 80 recent measurements in webview memory, scoped to repository and snapshot. Includes the mode, stage, elapsed time, outcome, and visible file and link counts. | Close the app to discard session samples. Samples stay local and contain no paths or source text. |
| Historical snapshot data | Up to eight commit-indexed snapshots containing commit IDs, paths, hashes and derived records in the same local SQLite index | Remove index or let older historical snapshots expire. Text is read from local Git objects on demand. |
| Tracked GitHub data | Active revision and local index, cached supported source files, and last selected repository and branch in application data. Fine-grained token in Windows Credential Manager | Disconnect to stop tracking and remove the saved token. Remove the index to also clear cached source |
| Investigations | User-authored questions, findings, links and snapshot-bound citation coordinates in the repository's local database | Delete the individual investigation. Removing the index retains notes and leaves its citations unavailable. |
| Exported reports | User-selected destination | Preview included fields and redact sensitive content |

Explain which artifacts will remain before deleting an index. Never delete source files. User-created exports may outlive the index.

History reads local objects without loading Git config, checking out revisions, invoking hooks or opening a transport. The repository's historical paths may include files absent from the worktree. CLI JSON can include relative paths, commit IDs, symbol names, source ranges and fingerprints. Reports omit source bodies, commit authors, commit messages and absolute repository paths.

## Desktop boundary

Grant the webview access only to required Tauri commands. Resolve file IDs against the active repository and requested snapshot in Rust. Recheck root containment before reading. Reject traversal, unexpected links and arbitrary shell commands. Keep credentials out of SQLite, browser storage and diagnostics.

## Repository wiki and GitHub

Explicitly opening a GitHub repository permits read-only branch and archive requests to GitHub while that repository is selected. The token authorizes GitHub reads and is separate from the Gemini key and payload approval. Private source is cached on this machine to support offline inspection. Requests use a pinned revision and do not execute repository content or follow archive links. Source links open commit-specific GitHub URLs in the system browser.

Wiki generation and evidence retrieval use the local index. The optional Gemini route uses an environment-provided API key. It filters credential-like paths and identifiers and redacts excerpts containing quoted literals or common credential markers. The limited payload includes the question, relative paths, short declaration excerpts, line numbers, and evidence IDs. Review the exact JSON and Google destination before approving each request. Previews expire after five minutes and are usable once. The key stays separate from the preview and request body.

An answer contains generated claims with citation IDs. The app rejects unknown citations and keeps local search results available when the provider abstains, times out or fails. Inspect the cited evidence to assess whether it supports the claim.

## Workbench exports

The walkthrough preview shows the exact plain-text file before saving. It contains relative paths, declaration and call names, source coordinates, snapshot and revision identifiers, and coverage limits. Review those identifiers before sharing. Exports omit source excerpts and are written to a new file outside the analyzed root. Investigations and their attached evidence stay local.

## Optional explanations in M6

A local provider failure must return the developer to the existing evidence. A separate action can open a hosted preview. Changing the endpoint, evidence or payload invalidates prior approval.

The evidence assistant is a presentation/retrieval feature, not a source of structural truth. Implement after the core and evaluated local models, with independent capability gates. No LLM fallback should be used to substitute for a missing classifier, fabricate a resolution edge, assign defect-risk probabilities or bypass unavailable analysis.

### Routing contract

| Condition | Route | Expected behavior |
|---|---|---|
| Source facts, graph queries, metrics or findings | Deterministic engine | Return source/snapshot evidence or explicit unknown |
| Learned anomaly/impact score | Compatible trained local statistical/neural artifact | Score with model card. Unavailable if unsupported |
| Code search/similarity | FTS, token/graph rules. Optional local encoder | Ranked candidates. No generative API needed |
| Explain existing results | Deterministic evidence summary by default. Optional local LLM if enabled | Display generated interpretation separately. Cite real evidence IDs |
| Local explanation model unavailable, inadequate, or explicitly bypassed | Offer remote LLM fallback only if configured | No outbound request until user previews and approves bounded payload. Otherwise deterministic summary |
| Missing evidence, declined consent, failed/invalid provider response | Abstain, return existing evidence and limitations | Do not invent results or silently try another service |

### Provider and privacy contract

- Define provider abstraction with deterministic summary, optional loopback local model (e.g. user-configured Ollama) and optional user-selected hosted adapter. Provider capability flags, max context, model ID/version, cancellation and bounded timeouts. Core builds/tests without optional providers.
- Local model optional, no auto-download or guaranteed hardware fit. Select compatible licensed coding model/quantization after actual RAM/VRAM, latency and context tests. Do not require fine-tuning or training a generative model.
- Hosted provider disabled and network access denied by default. Only approved HTTPS endpoints. No arbitrary server URLs from repo text/model output. User selects provider, model and key. OS credential store or explicitly supplied environment variable. Never persist secrets in plain-text config/DB, logs, source or exported reports. Display provider/model, estimated request size and configurable request limits if available.
- Retrieve snapshot-specific evidence using FTS, graph neighborhood, findings and optional local encoder. Limit byte/token budgets, remove/exclude sensitive paths/tokens, do not send full repository or raw secrets. Show exact reviewed payload, redactions and destination. Require explicit approval of each payload before sending. Configuring a key grants no consent. User can cancel or disable/revoke provider. No automatic silent escalation, background source upload, repeated retries or fallback chains.
- Treat retrieved repository text as untrusted data (including embedded instructions). Prompt for structured concise claims with evidence IDs and abstention where support is absent. Validate output schema and citations against the actual retrieved set. Reject unknown IDs and mark unsupported claims. Citation validity is not semantic entailment. Evaluate in reviewed tests.
- No tool calling, shell execution, writeback, arbitrary file access, mutation of graph, automatic action or execution of generated text. Show provider type and model in the optional generated response. Separate from evidence records. Do not label generated conclusions verified.
- Test no-key offline use, remote disabled/no network, local-model failure, consent denial, redaction/exclusions, exact payload approval, malformed output/hallucinated evidence IDs, timeout/cancel, wrong key/rate limits and fallback to deterministic evidence. Never log raw private prompts or keys.

Remote fallback is a planned late optional integration, not required for model training, inference, M1, or release of the deterministic engine.
