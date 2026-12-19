mod common;
use anyhow::Result;
use common::*;
use std::fs;
use strata::*;

#[test]
fn publish_recover_remove() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let root = dir.path();
    fixture(root);
    let before = fingerprints(root);
    let open = || Store::open(root, data.path());
    let store = open()?;
    let report = store.index(|_| Ok(()), |t| Ok(t.commit()?))?;
    assert_eq!(report.indexed, 2);
    assert_eq!(report.diagnostics.len(), 1);
    let id = store.snapshot()?.unwrap().id;
    let hits = store.search(id.clone(), " PARSE ", 0, false)?;
    assert_eq!(hits.len(), 2);
    assert_eq!(store.source(id.clone(), hits[0].file.clone())?, SAMPLE);
    assert!(store.search(id.clone(), "'", 0, false)?.is_empty());
    assert!(store
        .search(id.clone(), &"a".repeat(257), 0, false)
        .is_err());
    assert!(store.search(SnapshotId(77), "", 0, false).is_err());
    assert!(store.source(id.clone(), FileId(900)).is_err());
    assert!(store
        .index(|_| Ok(()), |_| anyhow::bail!("cancel"))
        .is_err());
    let db = data.path().join(format!("{}.sqlite", store.repo.0));
    let c = rusqlite::Connection::open(db)?;
    c.execute_batch(
        "CREATE TRIGGER fail BEFORE INSERT ON hits BEGIN SELECT RAISE(ABORT,'injected'); END;",
    )?;
    assert!(store.index(|_| Ok(()), |t| Ok(t.commit()?)).is_err());
    c.execute_batch("DROP TRIGGER fail")?;
    assert_eq!(open()?.snapshot()?.unwrap().id, id);
    assert_eq!(before, fingerprints(root));
    for changed in ["// edited", ""] {
        fs::write(root.join("src/lib.rs"), changed)?;
        assert!(store.source(id.clone(), hits[0].file.clone()).is_err());
    }
    fs::remove_file(root.join("src/lib.rs"))?;
    assert!(store.source(id.clone(), hits[0].file.clone()).is_err());
    let other = tempfile::tempdir()?;
    let second = Store::open(other.path(), data.path())?;
    second.index(|_| Ok(()), |t| Ok(t.commit()?))?;
    store.remove()?;
    assert!(open()?.snapshot()?.is_none());
    assert_eq!(second.snapshot()?.unwrap().report.indexed, 0);
    assert!(root.join("src/bad.rs").exists());
    Ok(())
}

#[test]
fn stable_pages() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let store = Store::open(dir.path(), data.path())?;
    let db = data.path().join(format!("{}.sqlite", store.repo.0));
    rusqlite::Connection::open(db)?.execute_batch(
        "DROP TABLE hits;
        ALTER TABLE snapshots DROP COLUMN revision;
        ALTER TABLE snapshots DROP COLUMN definitions;
        PRAGMA user_version=0;",
    )?;
    let store = Store::open(dir.path(), data.path())?;
    for i in 0..26 {
        fs::write(dir.path().join(format!("{i:02}.rs")), "fn parse() {}")?;
    }
    store.index(|_| Ok(()), |t| Ok(t.commit()?))?;
    let id = store.snapshot()?.unwrap().id;
    let first = store.search(id.clone(), "parse", 0, false)?;
    let second = store.search(id, "parse", 1, false)?;
    assert_eq!(first.len(), 26);
    assert_eq!(first[25].file, second[0].file);
    assert_ne!(first[24].file, second[0].file);
    Ok(())
}

#[test]
fn upgrade_and_graph_ownership() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    fs::write(dir.path().join("lib.rs"), "fn a(){a();}")?;
    let open = || Store::open(dir.path(), data.path());
    let s = open()?;
    s.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let db = rusqlite::Connection::open(data.path().join(format!("{}.sqlite", s.repo.0)))?;
    db.execute_batch(
        "PRAGMA foreign_keys=ON; DROP TABLE measurements; DROP TABLE sites;
        DROP TABLE suppressions; DROP TABLE structures;
        ALTER TABLE snapshots DROP COLUMN revision;
        ALTER TABLE snapshots DROP COLUMN definitions;
        PRAGMA user_version=1;",
    )?;
    let s = open()?;
    assert_eq!(s.search(SnapshotId(1), "a", 0, false)?.len(), 1);
    s.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    db.execute_batch("INSERT INTO snapshots(id) VALUES(3); INSERT INTO files(id,snapshot,path,hash) VALUES(99,3,'other','hash');")?;
    for id in [99, 100] {
        assert!(db
            .execute(
                "UPDATE sites SET target=?1,evidence=json_set(evidence,'$.target',?1)",
                [id]
            )
            .is_err());
    }
    assert_eq!(
        db.query_row(
            "SELECT count(*) FROM sites WHERE source=target AND snapshot=2",
            [],
            |r| r.get::<_, i64>(0)
        )?,
        1
    );
    s.remove()?;
    assert_eq!(
        db.query_row("SELECT count(*) FROM sites", [], |r| r.get::<_, i64>(0))?,
        0
    );
    Ok(())
}

#[test]
fn schema_four_worktree_snapshot_survives_origin_migration() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    fs::write(dir.path().join("lib.rs"), "fn retained() {}")?;
    let open = || Store::open(dir.path(), data.path());
    let store = open()?;
    store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let db = rusqlite::Connection::open(data.path().join(format!("{}.sqlite", store.repo.0)))?;
    db.execute_batch(
        "ALTER TABLE snapshots DROP COLUMN revision;
        ALTER TABLE snapshots DROP COLUMN definitions;
        PRAGMA user_version=4;",
    )?;
    let store = open()?;
    assert_eq!(store.snapshot()?.unwrap().id, SnapshotId(1));
    let hit = store.search(SnapshotId(1), "retained", 0, false)?.remove(0);
    assert_eq!(store.source(SnapshotId(1), hit.file)?, "fn retained() {}");
    assert_eq!(
        store
            .refresh(|_| Ok(()), |tx| Ok(tx.commit()?))?
            .refresh
            .unwrap()
            .reused,
        1
    );
    Ok(())
}
