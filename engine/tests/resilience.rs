//! Exercise failures in isolated indexes without filling the host disk.
use anyhow::Result;
use rusqlite::{Connection, ErrorCode};
use std::fs;
use strata::Store;

#[test]
fn migration_and_failed_publications_survive_restart() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let source = root.path().join("lib.rs");
    fs::write(&source, "fn original() {}")?;
    let open = || Store::open(root.path(), data.path());
    let store = open()?;
    store.index(|_| Ok(()), |t| Ok(t.commit()?))?;
    let id = store.snapshot()?.unwrap().id;
    let db = data.path().join(format!("{}.sqlite", store.repo.0));
    drop(store);
    // Recreate the v4 snapshots table shape, retaining a populated snapshot.
    Connection::open(&db)?.execute_batch(
        "ALTER TABLE snapshots DROP COLUMN revision;
        ALTER TABLE snapshots DROP COLUMN definitions; PRAGMA user_version=4;",
    )?;
    let store = open()?;
    assert_eq!(store.snapshot()?.unwrap().id, id);
    fs::write(&source, "fn updated() {}")?;
    for code in [ErrorCode::DiskFull, ErrorCode::ReadOnly] {
        let result = store.index(
            |_| Ok(()),
            |tx| {
                if code == ErrorCode::DiskFull {
                    let pages: i64 = tx.query_row("PRAGMA page_count", [], |r| r.get(0))?;
                    tx.pragma_update(None, "max_page_count", pages)?;
                    tx.execute(
                        "CREATE TABLE pressure AS SELECT zeroblob(4194304) AS data",
                        [],
                    )?;
                } else {
                    tx.pragma_update(None, "query_only", true)?;
                    tx.execute("DELETE FROM settings", [])?;
                }
                Ok(tx.commit()?)
            },
        );
        let failure = result.unwrap_err();
        assert_eq!(
            failure
                .downcast_ref::<rusqlite::Error>()
                .and_then(|e| e.sqlite_error_code()),
            Some(code),
            "{failure}"
        );
        let reopened = open()?;
        assert_eq!(reopened.snapshot()?.unwrap().id, id);
        assert_eq!(reopened.search(id.clone(), "original", 0, false)?.len(), 1);
        assert_eq!(fs::read_to_string(&source)?, "fn updated() {}");
    }
    open()?.index(|_| Ok(()), |t| Ok(t.commit()?))?;
    assert_ne!(open()?.snapshot()?.unwrap().id, id);
    Connection::open(db)?.execute_batch("PRAGMA user_version=99")?;
    assert!(open().unwrap_err().to_string().contains("newer"));
    Ok(())
}

#[test]
fn deep_unicode_paths_and_repeated_interruptions() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let mut dir = root.path().to_owned();
    for _ in 0..20 {
        dir.push("deep_nested_path");
    }
    fs::create_dir_all(&dir)?;
    let file = dir.join("naïve_日本.rs");
    fs::write(&file, "fn intact() {}")?;
    fs::write(root.path().join("broken.rs"), "fn {")?;
    for _ in 0..32 {
        dir.push("x");
    }
    fs::create_dir_all(&dir)?;
    fs::write(dir.join("hidden.rs"), "fn unreachable() {}")?;
    let store = Store::open(root.path(), data.path())?;
    let report = store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    assert_eq!(report.skipped["depth limit"], 1);
    assert_eq!(report.indexed, 2);
    let id = store.snapshot()?.unwrap().id;
    for _ in 0..10 {
        assert!(store
            .refresh(|_| Ok(()), |_| anyhow::bail!("interrupted"))
            .is_err());
        assert_eq!(store.snapshot()?.unwrap().id, id);
    }
    let hit = store.search(id.clone(), "intact", 0, false)?.remove(0);
    assert_eq!(store.source(id, hit.file)?, "fn intact() {}");
    assert_eq!(fs::read_to_string(file)?, "fn intact() {}");
    Ok(())
}
