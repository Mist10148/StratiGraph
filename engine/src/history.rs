//! Local Git objects. No checkout, index reads, hooks or transport.
use crate::{adapters, scan, Config, Report, Store};
use anyhow::{bail, ensure, Context, Result};
use git2::{Commit, ObjectType, Odb, Oid, Patch, Repository, Tree};
use serde::Serialize;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};

const MAX_COMMIT_BYTES: usize = 1024 * 1024;
const MAX_TREE_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_COMMITS: usize = 200;
const MAX_CHANGED_PATHS: usize = 100;
const MAX_TREE_ENTRIES: usize = 25_000;
const MAX_DIFF_BYTES: usize = 32 * 1024 * 1024;
const MAX_BLOB_BYTES: usize = 512 * 1024;

#[derive(Serialize)]
pub struct Window {
    pub policy: &'static str,
    pub anchor: String,
    pub limit: usize,
    pub shallow: bool,
    pub truncated: bool,
    pub commits: Vec<Revision>,
}

#[derive(Serialize)]
pub struct Revision {
    pub id: String,
    pub parent: Option<String>,
    pub timestamp: i64,
    pub excluded: Option<&'static str>,
    pub changes: Vec<Change>,
}

#[derive(Serialize)]
pub struct Change {
    pub path: String,
    pub previous_path: Option<String>,
    pub kind: &'static str,
    pub additions: Option<usize>,
    pub deletions: Option<usize>,
    pub unavailable: Option<&'static str>,
}

#[derive(Serialize)]
pub struct HistoryReport {
    pub schema: u32,
    pub window: Window,
    pub eligible_commits: usize,
    pub files: Vec<FileHistory>,
    pub omitted_files: usize,
    pub co_change: Option<CoChange>,
}

#[derive(Default, Serialize)]
pub struct FileHistory {
    pub path: String,
    pub commits: usize,
    pub additions: Option<usize>,
    pub deletions: Option<usize>,
    pub churn: Option<usize>,
    pub unmeasured_commits: usize,
}

#[derive(Serialize)]
pub struct CoChange {
    pub path: String,
    pub anchor_commits: usize,
    pub pairs: Vec<Association>,
    pub omitted_pairs: usize,
}

#[derive(Serialize)]
pub struct Association {
    pub path: String,
    pub support: usize,
    pub union_commits: usize,
    pub jaccard: f64,
    pub evidence: Vec<String>,
}

impl Window {
    pub fn summarize(self, focus: Option<&str>, limit: usize) -> Result<HistoryReport> {
        ensure!((1..=200).contains(&limit), "Invalid history result limit");
        ensure!(focus.is_none_or(safe_path), "Invalid co-change anchor path");
        let mut per_file = BTreeMap::<_, FileHistory>::new();
        let mut evidence = BTreeMap::<_, Vec<String>>::new();
        let mut eligible_commits = 0;
        for commit in &self.commits {
            if commit.excluded.is_some() {
                continue;
            }
            eligible_commits += 1;
            // An exact move is attributed to the destination of this commit.
            // Historical names remain separate across the window.
            let changed: BTreeSet<_> = commit.changes.iter().map(|c| c.path.as_str()).collect();
            for change in &commit.changes {
                let file = per_file
                    .entry(change.path.clone())
                    .or_insert_with(|| FileHistory {
                        path: change.path.clone(),
                        additions: Some(0),
                        deletions: Some(0),
                        ..FileHistory::default()
                    });
                file.commits += 1;
                match (change.additions, change.deletions) {
                    (Some(add), Some(del)) => {
                        file.additions = file.additions.map(|sum| sum + add);
                        file.deletions = file.deletions.map(|sum| sum + del);
                    }
                    _ => {
                        file.unmeasured_commits += 1;
                        file.additions = None;
                        file.deletions = None;
                    }
                }
            }
            if let Some(anchor) = focus.filter(|p| changed.contains(p)) {
                for path in changed.into_iter().filter(|p| *p != anchor) {
                    evidence
                        .entry(path.to_owned())
                        .or_default()
                        .push(commit.id.clone());
                }
            }
        }
        let co_change = focus.map(|focus| {
            let anchor_commits = per_file.get(focus).map_or(0, |file| file.commits);
            let mut pairs: Vec<_> = evidence
                .into_iter()
                .map(|(path, evidence)| {
                    let support = evidence.len();
                    let union_commits = anchor_commits + per_file[&path].commits - support;
                    Association {
                        path,
                        support,
                        union_commits,
                        jaccard: support as f64 / union_commits as f64,
                        evidence,
                    }
                })
                .collect();
            pairs.sort_by(|a, b| {
                b.jaccard
                    .total_cmp(&a.jaccard)
                    .then(b.support.cmp(&a.support))
                    .then(a.path.cmp(&b.path))
            });
            let omitted_pairs = pairs.len().saturating_sub(limit);
            pairs.truncate(limit);
            CoChange {
                path: focus.to_owned(),
                anchor_commits,
                pairs,
                omitted_pairs,
            }
        });
        let mut files: Vec<_> = per_file.into_values().collect();
        for file in &mut files {
            file.churn = file.additions.zip(file.deletions).map(|(a, d)| a + d);
        }
        files.sort_by(|a, b| {
            b.churn
                .cmp(&a.churn)
                .then(b.commits.cmp(&a.commits))
                .then(a.path.cmp(&b.path))
        });
        let omitted_files = files.len().saturating_sub(limit);
        files.truncate(limit);
        // Keep the per-commit change records for file history and for drilldown.
        Ok(HistoryReport {
            schema: 3,
            window: self,
            eligible_commits,
            files,
            omitted_files,
            co_change,
        })
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Entry {
    id: Oid,
    mode: i32,
}

type Delta = (Option<Entry>, Option<Entry>);

struct TreeDiff {
    entries_left: usize,
    changes: BTreeMap<String, Delta>,
    exclusion: Option<&'static str>,
}

impl Store {
    pub fn history(
        &self,
        revision: &str,
        commits: usize,
        focus: Option<&str>,
        results: usize,
    ) -> Result<Option<HistoryReport>> {
        let Some(git) = LocalHistory::open(&self.root)? else {
            return Ok(None);
        };
        if revision == "HEAD" && git.head()?.is_none() {
            return Ok(None);
        }
        Ok(Some(
            git.window(revision, commits)?.summarize(focus, results)?,
        ))
    }
}

pub struct LocalHistory {
    objects: Repository,
    metadata: PathBuf,
    shallow: BTreeSet<Oid>,
}

impl LocalHistory {
    pub(crate) fn resolve(&self, revision: &str) -> Result<String> {
        Ok(self.commit(self.commit_id(revision)?)?.id().to_string())
    }

    pub(crate) fn scan(
        &self,
        revision: &str,
        config: &Config,
        sink: &mut dyn scan::Sink,
    ) -> Result<Report> {
        config.validate()?;
        let commit = self.commit(self.commit_id(revision)?)?;
        let mut walk = SnapshotWalk {
            git: self,
            config,
            sink,
            report: Report::default(),
            visits: 0,
            candidates: 0,
            bytes: 0,
        };
        walk.tree(commit.tree_id(), "", 0)?;
        Ok(walk.report)
    }
    /// Only open metadata at the selected root. A nested folder remains a
    /// valid source project, even when its parent belongs to Git.
    pub fn open(root: &Path) -> Result<Option<Self>> {
        let root = crate::scan::root(root)?;
        let metadata = root.join(".git");
        match fs::symlink_metadata(&metadata) {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            result => ensure!(
                result?.is_dir() && dunce::canonicalize(&metadata)? == metadata,
                "Git history requires a local .git directory inside the selected root"
            ),
        }
        for name in [
            "objects/info/alternates",
            "objects/info/http-alternates",
            "commondir",
        ] {
            match fs::symlink_metadata(metadata.join(name)) {
                Err(error) if error.kind() == ErrorKind::NotFound => {}
                Err(error) => return Err(error.into()),
                Ok(_) => bail!("External Git object stores are unsupported"),
            }
        }
        let objects_path = metadata.join("objects");
        validate_objects(&objects_path, 0, &mut 100_000)?;
        // Attach just the bounded object directory. Never load Git config,
        // attributes, index, worktree, or configured external drivers.
        let odb = Odb::new()?;
        odb.add_disk_alternate(
            objects_path
                .to_str()
                .context("Invalid Git object directory")?,
        )?;
        let shallow = optional_text(&metadata, "shallow", MAX_COMMIT_BYTES)?
            .iter()
            .flat_map(|s| s.lines())
            .map(parse_id)
            .collect::<Result<_>>()?;
        Ok(Some(Self {
            objects: Repository::from_odb(odb)?,
            metadata,
            shallow,
        }))
    }

    pub fn shallow(&self) -> bool {
        !self.shallow.is_empty()
    }

    pub fn head(&self) -> Result<Option<String>> {
        let mut name = "HEAD".to_owned();
        for _ in 0..8 {
            if let Some(value) = optional_text(&self.metadata, &name, 4096)? {
                let value = value.trim_end();
                if let Some(reference) = value.strip_prefix("ref: ") {
                    ensure!(
                        reference.starts_with("refs/") && safe_path(reference),
                        "Invalid Git reference"
                    );
                    name = reference.to_owned();
                } else {
                    return Ok(Some(parse_id(value)?.to_string()));
                }
            } else {
                ensure!(name != "HEAD", "Git HEAD is missing");
                let packed = optional_text(&self.metadata, "packed-refs", 4 * MAX_COMMIT_BYTES)?;
                for line in packed.iter().flat_map(|s| s.lines()) {
                    if let Some((id, _)) = line
                        .split_once(' ')
                        .filter(|(_, reference)| *reference == name)
                    {
                        return Ok(Some(parse_id(id)?.to_string()));
                    }
                }
                return Ok(None);
            }
        }
        bail!("Git symbolic reference depth exceeded")
    }

    fn commit_id(&self, revision: &str) -> Result<Oid> {
        let id = if revision == "HEAD" {
            self.head()?.context("Git repository has no commits")?
        } else {
            revision.to_owned()
        };
        parse_id(&id)
    }

    fn check_object(&self, id: Oid, expected: ObjectType, max: usize) -> Result<Option<usize>> {
        let (size, kind) = self.objects.odb()?.read_header(id)?;
        ensure!(kind == expected, "Unexpected Git object type for {id}");
        Ok((size <= max).then_some(size))
    }

    fn commit(&self, id: Oid) -> Result<Commit<'_>> {
        self.check_object(id, ObjectType::Commit, MAX_COMMIT_BYTES)?
            .context("Git commit exceeds the object size limit")?;
        Ok(self.objects.find_commit(id)?)
    }

    fn tree(&self, id: Oid) -> Result<Tree<'_>> {
        self.check_object(id, ObjectType::Tree, MAX_TREE_BYTES)?
            .context("Git tree exceeds the object size limit")?;
        Ok(self.objects.find_tree(id)?)
    }

    /// Read exact bytes for a tracked regular file, with an object size check
    /// before loading the blob. Refuse symlinks, gitlinks and directory paths.
    pub fn source(&self, revision: &str, path: &str, max_bytes: usize) -> Result<Vec<u8>> {
        ensure!(safe_path(path), "Invalid Git source path");
        let commit = self.commit(self.commit_id(revision)?)?;
        let mut tree = self.tree(commit.tree_id())?;
        let mut components = path.split('/').peekable();
        while let Some(name) = components.next() {
            let entry = tree.get_name(name).context("Path absent from Git tree")?;
            let id = entry.id();
            let mode = entry.filemode();
            drop(entry);
            if components.peek().is_none() {
                ensure!(regular(mode), "Git source path must be a regular file");
                self.check_object(id, ObjectType::Blob, max_bytes)?
                    .context("Git blob exceeds the source size limit")?;
                return Ok(self.objects.find_blob(id)?.content().to_vec());
            }
            ensure!(mode == 0o040000, "Git source path is outside the tree");
            tree = self.tree(id)?;
        }
        unreachable!("safe paths have at least one component")
    }

    pub fn window(&self, revision: &str, limit: usize) -> Result<Window> {
        self.window_with_budget(revision, limit, false)
    }

    pub(crate) fn feature_window(&self, revision: &str, limit: usize) -> Result<Window> {
        self.window_with_budget(revision, limit, true)
    }

    fn window_with_budget(&self, revision: &str, limit: usize, per_commit: bool) -> Result<Window> {
        ensure!(
            (1..=MAX_COMMITS).contains(&limit),
            "Invalid Git history limit"
        );
        let id = self.commit_id(revision)?;
        let mut next = Some(id);
        let mut window = Window {
            policy: "git.first-parent.v1",
            anchor: id.to_string(),
            limit,
            shallow: self.shallow(),
            truncated: false,
            commits: Vec::new(),
        };
        let mut bytes_left = MAX_DIFF_BYTES;
        while let Some(id) = next {
            if window.commits.len() == limit {
                window.truncated = true;
                break;
            }
            let commit = self.commit(id)?;
            let parent = (commit.parent_count() > 0)
                .then(|| commit.parent_id(0))
                .transpose()?;
            let mut row = Revision {
                id: id.to_string(),
                parent: parent.map(|id| id.to_string()),
                timestamp: commit.time().seconds(),
                excluded: None,
                changes: Vec::new(),
            };
            next = parent;
            let previous = match parent {
                Some(_) if self.shallow.contains(&id) => {
                    row.excluded = Some("shallow boundary");
                    window.commits.push(row);
                    break;
                }
                Some(id) => Some(self.commit(id)?.tree_id()),
                None => None,
            };
            if commit.parent_count() > 1 {
                row.excluded = Some("merge");
            } else {
                let mut diff = TreeDiff {
                    entries_left: MAX_TREE_ENTRIES,
                    changes: BTreeMap::new(),
                    exclusion: None,
                };
                self.diff_trees(previous, Some(commit.tree_id()), "", 0, &mut diff)?;
                row.excluded = diff.exclusion;
                if row.excluded.is_none() {
                    if per_commit {
                        // A later event must never change the availability of
                        // earlier line counts in a model feature window.
                        bytes_left = MAX_DIFF_BYTES;
                    }
                    row.changes = self.describe(diff.changes, &mut bytes_left)?;
                }
            }
            window.commits.push(row);
        }
        Ok(window)
    }

    fn diff_trees(
        &self,
        before: Option<Oid>,
        after: Option<Oid>,
        prefix: &str,
        depth: usize,
        diff: &mut TreeDiff,
    ) -> Result<()> {
        if before == after || diff.exclusion.is_some() {
            return Ok(());
        }
        if depth == 64 {
            diff.exclusion = Some("tree depth limit");
            return Ok(());
        }
        let mut entries = BTreeMap::<String, Delta>::new();
        for (old, tree) in [(true, before), (false, after)] {
            let Some(id) = tree else { continue };
            let tree = self.tree(id)?;
            let Some(left) = diff.entries_left.checked_sub(tree.len()) else {
                diff.exclusion = Some("tree entry limit");
                return Ok(());
            };
            diff.entries_left = left;
            for entry in tree.iter() {
                let Some(name) = entry
                    .name()
                    .ok()
                    .filter(|name| !name.contains('/') && safe_path(name))
                else {
                    diff.exclusion = Some("unsupported Git path");
                    return Ok(());
                };
                let slot = entries.entry(name.to_owned()).or_default();
                let value = Entry {
                    id: entry.id(),
                    mode: entry.filemode(),
                };
                if old {
                    slot.0 = Some(value);
                } else {
                    slot.1 = Some(value);
                }
            }
        }
        for (name, (old, new)) in entries {
            if old == new {
                continue;
            }
            let path = format!("{prefix}{name}");
            let old_tree = old.filter(|e| e.mode == 0o040000);
            let new_tree = new.filter(|e| e.mode == 0o040000);
            let old_file = old.filter(|e| e.mode != 0o040000);
            let new_file = new.filter(|e| e.mode != 0o040000);
            if old_file.is_some() || new_file.is_some() {
                if diff.changes.len() == MAX_CHANGED_PATHS {
                    diff.exclusion = Some("bulk change");
                    break;
                }
                diff.changes.insert(path.clone(), (old_file, new_file));
            }
            if old_tree.is_some() || new_tree.is_some() {
                self.diff_trees(
                    old_tree.map(|e| e.id),
                    new_tree.map(|e| e.id),
                    &format!("{path}/"),
                    depth + 1,
                    diff,
                )?;
                if diff.exclusion.is_some() {
                    break;
                }
            }
        }
        Ok(())
    }

    fn describe(
        &self,
        mut deltas: BTreeMap<String, Delta>,
        budget: &mut usize,
    ) -> Result<Vec<Change>> {
        let mut deleted = BTreeMap::<Oid, Vec<String>>::new();
        let mut added = BTreeMap::<Oid, Vec<String>>::new();
        for (path, (old, new)) in &deltas {
            match (old, new) {
                (Some(entry), None) if regular(entry.mode) => {
                    deleted.entry(entry.id).or_default().push(path.clone())
                }
                (None, Some(entry)) if regular(entry.mode) => {
                    added.entry(entry.id).or_default().push(path.clone())
                }
                _ => {}
            }
        }
        let mut renames = BTreeMap::new();
        for (id, from) in deleted {
            if let (Some([to]), [from]) = (added.get(&id).map(Vec::as_slice), from.as_slice()) {
                let (old, _) = deltas.remove(from).expect("deleted path exists");
                deltas.get_mut(to).expect("added path exists").0 = old;
                renames.insert(to.clone(), from.clone());
            }
        }
        deltas
            .into_iter()
            .map(|(path, (old, new))| {
                let previous_path = renames.remove(&path);
                let kind = match (old, new) {
                    (Some(_), Some(_)) if previous_path.is_some() => "renamed",
                    (Some(_), Some(_)) => "modified",
                    (None, Some(_)) => "added",
                    (Some(_), None) => "deleted",
                    _ => unreachable!("empty tree delta"),
                };
                let lines = self.lines(old, new, budget)?;
                let (additions, deletions, unavailable) = match lines {
                    Ok((a, d)) => (Some(a), Some(d), None),
                    Err(reason) => (None, None, Some(reason)),
                };
                Ok(Change {
                    path,
                    previous_path,
                    kind,
                    additions,
                    deletions,
                    unavailable,
                })
            })
            .collect()
    }

    fn lines(
        &self,
        old: Option<Entry>,
        new: Option<Entry>,
        budget: &mut usize,
    ) -> Result<std::result::Result<(usize, usize), &'static str>> {
        let mut bytes = 0usize;
        for entry in old.into_iter().chain(new) {
            if !regular(entry.mode) {
                return Ok(Err(if entry.mode == 0o160000 {
                    "submodule"
                } else {
                    "non-regular entry"
                }));
            }
            let Some(size) = self.check_object(entry.id, ObjectType::Blob, MAX_BLOB_BYTES)? else {
                return Ok(Err("blob size limit"));
            };
            bytes += size;
        }
        let Some(left) = budget.checked_sub(bytes) else {
            return Ok(Err("window diff byte limit"));
        };
        *budget = left;
        let before = old.map(|e| self.objects.find_blob(e.id)).transpose()?;
        let after = new.map(|e| self.objects.find_blob(e.id)).transpose()?;
        if before
            .iter()
            .chain(&after)
            .any(|b| b.content().contains(&0) || std::str::from_utf8(b.content()).is_err())
        {
            return Ok(Err("binary or non-UTF-8"));
        }
        let patch = Patch::from_buffers(
            before.as_ref().map_or(&[], git2::Blob::content),
            None,
            after.as_ref().map_or(&[], git2::Blob::content),
            None,
            None,
        )?;
        let (_, added, deleted) = patch.line_stats()?;
        Ok(Ok((added, deleted)))
    }
}

struct SnapshotWalk<'a> {
    git: &'a LocalHistory,
    config: &'a Config,
    sink: &'a mut dyn scan::Sink,
    report: Report,
    visits: usize,
    candidates: usize,
    bytes: usize,
}

impl SnapshotWalk<'_> {
    fn tree(&mut self, id: Oid, prefix: &str, depth: usize) -> Result<()> {
        for entry in self.git.tree(id)?.iter() {
            self.sink.progress(&self.report)?;
            if self.report.truncated {
                break;
            }
            self.visits += 1;
            if self.visits > 200_000 {
                self.report.discovered += 1;
                self.report.skip("entry limit");
                self.report.truncated = true;
                break;
            }
            self.report.discovered += 1;
            let Some(name) = entry
                .name()
                .ok()
                .filter(|n| !n.contains('/') && safe_path(n))
            else {
                self.report.skip("invalid path");
                continue;
            };
            if scan::excluded(self.config, name) {
                self.report.skip("ignored");
                continue;
            }
            let path = format!("{prefix}{name}");
            let mode = entry.filemode();
            let id = entry.id();
            if mode == 0o040000 {
                if depth == 47 {
                    self.report.skip("depth limit");
                    continue;
                }
                self.report.discovered -= 1;
                self.tree(id, &format!("{path}/"), depth + 1)?;
                continue;
            }
            if !regular(mode) {
                self.report.skip(if mode == 0o160000 {
                    "submodule"
                } else {
                    "non-regular entry"
                });
                continue;
            }
            let Some(adapter) = adapters::detect(Path::new(&path)) else {
                self.report.skip("unsupported");
                continue;
            };
            if self.candidates == self.config.files {
                self.report.truncated = true;
                self.report.skip("file count limit");
                break;
            }
            self.candidates += 1;
            let Some(bytes) = self
                .git
                .check_object(id, ObjectType::Blob, self.config.bytes)?
            else {
                self.report.skip("oversized");
                continue;
            };
            if bytes > self.config.total - self.bytes {
                self.report.skip("byte budget");
                continue;
            }
            self.bytes += bytes;
            let blob = self.git.objects.find_blob(id)?;
            scan::ingest(self.sink, &mut self.report, adapter, path, blob.content())?;
        }
        Ok(())
    }
}

fn parse_id(id: &str) -> Result<Oid> {
    ensure!(
        id.len() == 40 && id.bytes().all(|byte| byte.is_ascii_hexdigit()),
        "Use HEAD or a full SHA-1 Git commit ID"
    );
    Ok(Oid::from_str(id)?)
}

fn optional_text(base: &Path, name: &str, limit: usize) -> Result<Option<String>> {
    let mut path = base.to_owned();
    for part in name.split('/') {
        path.push(part);
        match fs::symlink_metadata(&path) {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            result => ensure!(
                !crate::scan::link(&result?),
                "Linked Git metadata is unsupported"
            ),
        }
    }
    Ok(Some(String::from_utf8(crate::scan::read(
        base, &path, limit,
    )?)?))
}

fn validate_objects(path: &Path, depth: usize, left: &mut usize) -> Result<()> {
    ensure!(depth <= 2, "Unsupported Git object directory layout");
    let meta = fs::symlink_metadata(path)?;
    ensure!(
        !crate::scan::link(&meta),
        "Linked Git objects are unsupported"
    );
    if meta.is_dir() {
        for entry in fs::read_dir(path)? {
            *left = left
                .checked_sub(1)
                .context("Git object directory entry limit reached")?;
            validate_objects(&entry?.path(), depth + 1, left)?;
        }
    } else {
        ensure!(depth > 0 && meta.is_file(), "Invalid Git object storage");
    }
    Ok(())
}

fn regular(mode: i32) -> bool {
    matches!(mode, 0o100644 | 0o100755)
}

fn safe_path(path: &str) -> bool {
    !path.is_empty()
        && !path.contains(['\\', ':', '\0'])
        && path
            .split('/')
            .all(|name| !matches!(name, "" | "." | "..") && !name.eq_ignore_ascii_case(".git"))
}
