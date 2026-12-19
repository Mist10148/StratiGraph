use anyhow::Result;
use git2::{Oid, Repository, Signature};
use std::fs;
use strata::{history::LocalHistory, SnapshotId, Store};

fn commit(
    repo: &Repository,
    update: Option<&str>,
    parents: &[Oid],
    files: &[(&str, &[u8], i32)],
) -> Result<Oid> {
    let mut tree = repo.treebuilder(None)?;
    for &(name, bytes, mode) in files {
        let id = if mode == 0o160000 {
            parents[0]
        } else {
            repo.blob(bytes)?
        };
        tree.insert(name, id, mode)?;
    }
    let tree = repo.find_tree(tree.write()?)?;
    let parents = parents
        .iter()
        .map(|&id| repo.find_commit(id))
        .collect::<Result<Vec<_>, _>>()?;
    let refs: Vec<_> = parents.iter().collect();
    let signature = Signature::new(
        "Fixture",
        "fixture@example.invalid",
        &git2::Time::new(1000, 0),
    )?;
    Ok(repo.commit(update, &signature, &signature, "Fixture", &tree, &refs)?)
}

#[test]
fn first_parent_history_oracle_keeps_dirty_project_intact() -> Result<()> {
    let root = tempfile::tempdir()?;
    assert!(LocalHistory::open(root.path())?.is_none());
    let repo = Repository::init(root.path())?;
    assert_eq!(LocalHistory::open(root.path())?.unwrap().head()?, None);
    let a = commit(
        &repo,
        Some("HEAD"),
        &[],
        &[
            ("old.rs", b"one\ntwo\n", 0o100644),
            ("peer.rs", b"before\n", 0o100644),
            ("gone.rs", b"remove\n", 0o100644),
        ],
    )?;
    let b_files: &[(&str, &[u8], i32)] = &[
        ("anchor.rs", b"one\ntwo\n", 0o100644),
        ("peer.rs", b"after\n", 0o100644),
        ("binary.bin", b"abc\0def", 0o100644),
        ("external", b"", 0o160000),
    ];
    let b = commit(&repo, Some("HEAD"), &[a], b_files)?;
    let side = commit(&repo, None, &[a], &[("side.rs", b"side\n", 0o100644)])?;
    let merge = commit(&repo, Some("HEAD"), &[b, side], b_files)?;
    let bulk_names: Vec<_> = (0..101).map(|i| format!("bulk-{i}.rs")).collect();
    let bulk_files: Vec<_> = bulk_names
        .iter()
        .map(|s| (s.as_str(), &b"bulk\n"[..], 0o100644))
        .collect();
    let bulk = commit(&repo, Some("HEAD"), &[merge], &bulk_files)?;

    let path = root.path().join("anchor.rs");
    fs::write(&path, "staged")?;
    let mut index = repo.index()?;
    index.add_path("anchor.rs".as_ref())?;
    index.write()?;
    fs::write(&path, "dirty")?;
    let head_before = fs::read(repo.path().join("HEAD"))?;
    let index_before = fs::read(repo.path().join("index"))?;
    let history = LocalHistory::open(root.path())?.unwrap();
    assert_eq!(history.head()?.unwrap(), bulk.to_string());
    assert_eq!(
        history.source(&b.to_string(), "anchor.rs", 8)?,
        b"one\ntwo\n"
    );
    assert!(history.source(&b.to_string(), "anchor.rs", 7).is_err());
    assert!(history.source(&b.to_string(), "../anchor.rs", 100).is_err());
    assert!(history.source(&b.to_string(), "external", 100).is_err());
    assert!(history.source("HEAD^{tree}", "anchor.rs", 100).is_err());

    let report = history
        .window("HEAD", 10)?
        .summarize(Some("anchor.rs"), 20)?;
    let rows = &report.window.commits;
    assert_eq!(
        rows.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(),
        [bulk, merge, b, a].map(|id| id.to_string())
    );
    assert_eq!(rows[0].excluded, Some("bulk change"));
    assert_eq!(rows[1].excluded, Some("merge"));
    assert_eq!(report.eligible_commits, 2);
    let changes = &rows[2].changes;
    let change = |path| changes.iter().find(|c| c.path == path).unwrap();
    assert_eq!(change("anchor.rs").previous_path.as_deref(), Some("old.rs"));
    assert_eq!(change("anchor.rs").kind, "renamed");
    assert_eq!(change("anchor.rs").additions, Some(0));
    assert_eq!(change("gone.rs").deletions, Some(1));
    assert_eq!(change("peer.rs").additions, Some(1));
    assert_eq!(change("peer.rs").deletions, Some(1));
    assert_eq!(
        change("binary.bin").unavailable,
        Some("binary or non-UTF-8")
    );
    assert_eq!(change("external").unavailable, Some("submodule"));
    let peer = report.files.iter().find(|f| f.path == "peer.rs").unwrap();
    assert_eq!(
        (peer.commits, peer.additions, peer.deletions, peer.churn),
        (2, Some(2), Some(1), Some(3))
    );
    let co = report.co_change.unwrap();
    let pair = co.pairs.iter().find(|p| p.path == "peer.rs").unwrap();
    assert_eq!(
        (
            co.anchor_commits,
            pair.support,
            pair.union_commits,
            pair.jaccard
        ),
        (1, 1, 2, 0.5)
    );
    assert_eq!(pair.evidence, [b.to_string()]);
    assert!(history.window("HEAD", 1)?.truncated);
    assert!(history.window("HEAD", 0).is_err());
    assert_eq!(fs::read(repo.path().join("HEAD"))?, head_before);
    assert_eq!(fs::read(repo.path().join("index"))?, index_before);
    assert_eq!(fs::read(&path)?, b"dirty");
    assert_eq!(repo.head()?.target(), Some(bulk));
    Ok(())
}

#[test]
fn shallow_boundary_is_not_an_initial_addition() -> Result<()> {
    let root = tempfile::tempdir()?;
    let repo = Repository::init(root.path())?;
    let parent = commit(&repo, Some("HEAD"), &[], &[("a.rs", b"a", 0o100644)])?;
    let child = commit(&repo, Some("HEAD"), &[parent], &[("a.rs", b"b", 0o100644)])?;
    let object = parent.to_string();
    fs::remove_file(
        repo.path()
            .join("objects")
            .join(&object[..2])
            .join(&object[2..]),
    )?;
    fs::write(repo.path().join("shallow"), format!("{child}\n"))?;
    let window = LocalHistory::open(root.path())?
        .unwrap()
        .window("HEAD", 10)?;
    assert!(window.shallow);
    assert_eq!(window.commits.len(), 1);
    assert_eq!(window.commits[0].excluded, Some("shallow boundary"));
    assert!(window.commits[0].changes.is_empty());
    Ok(())
}

#[test]
fn historical_snapshot_preserves_worktree_refresh_and_serves_original_spans() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let repo = Repository::init(root.path())?;
    let old = b"// \xcf\x80\r\npub fn original() {}\r\n";
    let original = commit(&repo, Some("HEAD"), &[], &[("lib.rs", old, 0o100644)])?;
    fs::write(root.path().join("lib.rs"), "fn dirty() {}")?;
    let open = || Store::open(root.path(), data.path());
    let publish = |tx: rusqlite::Transaction<'_>| Ok(tx.commit()?);
    let s = open()?;
    s.index(|_| Ok(()), publish)?;
    let (historical, report) = s.index_revision("HEAD", |_| Ok(()), publish)?;
    assert_eq!(report.indexed, 1);
    assert_eq!(s.snapshot()?.unwrap().id, SnapshotId(1));
    let hit = s
        .search(historical.clone(), "original", 0, false)?
        .remove(0);
    assert_eq!(
        s.source(historical.clone(), hit.file.clone())?.as_bytes(),
        old
    );
    let span = hit.symbol.unwrap().span;
    assert_eq!(&old[span.start..span.end], b"pub fn original() {}");
    assert!(s.source(SnapshotId(1), hit.file.clone()).is_err());
    assert!(s
        .index_revision(
            &original.to_string(),
            |_| anyhow::bail!("Cancelled"),
            publish
        )
        .is_err());
    assert!(s.analyze(SnapshotId(historical.0 + 1)).is_err());
    commit(
        &repo,
        Some("HEAD"),
        &[original],
        &[("lib.rs", b"fn later() {}", 0o100644)],
    )?;
    assert_eq!(
        open()?.source(historical.clone(), hit.file)?.as_bytes(),
        old
    );
    assert_eq!(s.refresh(|_| Ok(()), publish)?.refresh.unwrap().reused, 1);
    assert_ne!(s.snapshot()?.unwrap().id, historical);
    assert_eq!(s.search(historical, "original", 0, false)?.len(), 1);
    assert_eq!(fs::read(root.path().join("lib.rs"))?, b"fn dirty() {}");
    Ok(())
}
