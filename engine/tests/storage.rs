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
    rusqlite::Connection::open(db)?.execute_batch("DROP TABLE hits; PRAGMA user_version=0;")?;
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
