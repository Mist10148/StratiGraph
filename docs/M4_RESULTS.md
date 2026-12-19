# M4 history and impact verification

[M4 checklist](../tasks/phase_tasks.md#m4-history-and-impact) · [Evaluation](EVALUATION.md)

## Read-only history

M4.01 / FR-16 uses the local SHA-1 object database at the selected root. Revision selection accepts a full commit ID or resolves HEAD once for the window. Detached HEAD and loose or packed HEAD refs are supported. Standalone folders retain source analysis. External object stores, linked metadata, linked worktrees and other object formats are outside the current history scope.

`git.first-parent.v1` walks newest to oldest along first parents and records up to 200 commits, including excluded rows. It skips merge diffs to avoid double-counting integrated changes. The root commit is compared with an empty tree. A shallow boundary displays an exclusion instead of treating its contents as initial additions. Bulk commits exceeding 100 changed entries before rename matching, trees exceeding the entry/depth budget and unsupported paths exclude the entire commit. Oversized commit or tree objects return an error. The limit is 1 MiB per commit, 4 MiB per tree, 25,000 tree entries per diff and 64 levels of tree nesting. The object directory preflight allows up to 100,000 entries.

An unambiguous one-to-one move of identical regular blob IDs is a rename. Edited moves and ambiguous copies remain additions and deletions. Renames count under the destination path for that commit. The window keeps literal paths instead of merging historical file identities. Text churn sums added and deleted lines. NUL-containing files, invalid UTF-8, gitlinks and other non-regular entries retain change records with unavailable line counts. Blobs above 512 KiB and changes exceeding the remaining 32 MiB window diff budget also retain unavailable line counts. A file's total churn is unavailable when any contributing count is unavailable.

Eligible commits are the rows without exclusions. Pair support counts eligible commits changing both paths and the union counts eligible commits changing either path. Jaccard is support divided by the union. Results include supporting commit IDs and the number of eligible commits. Binary and submodule paths contribute occurrence evidence when their commit is eligible.

`cargo test -p strata --locked --test history` passed two controlled fixtures on Windows. The first walks a root, a rename with modification and deletion, a merge, and a bulk commit. The independently calculated peer churn was 3 lines (+2/−1), and the anchor/peer association had support 1 and union 2. The test compares HEAD, the index and the dirty working file byte-for-byte and reads the original blob while the worktree differs. The second fixture checks that a missing shallow parent produces an exclusion. These are fixture checks. M4 desktop parity, acceptance timings and the release build are pending.
