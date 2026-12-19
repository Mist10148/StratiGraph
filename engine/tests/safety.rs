use anyhow::Result;
use std::fs;
use strata::{Config, Store};
#[test]
fn cancellation_and_replacement() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let file = root.path().join("sample.rs");
    fs::write(&file, "fn one() {}")?;
    let store = Store::open(root.path(), data.path())?;
    let publish = || store.index(|_| Ok(()), |tx| Ok(tx.commit()?));
    publish()?;
    let id = store.snapshot()?.unwrap().id;
    let hit = store.search(id.clone(), "one", 0, false)?.remove(0);
    fs::write(
        &file,
        (0..150)
            .map(|i| format!("fn f{i}() {{}}\n"))
            .collect::<String>(),
    )?;
    // Discovery, read, parse, pre-write, then each batch of 64 symbols.
    for stop in 1..=7 {
        let mut checks = 0;
        let result = store.index(
            |_| {
                checks += 1;
                anyhow::ensure!(checks < stop, "cancel");
                Ok(())
            },
            |t| Ok(t.commit()?),
        );
        assert!(result.is_err());
        assert_eq!(store.snapshot()?.unwrap().id, id);
        assert_eq!(store.search(id.clone(), "one", 0, false)?.len(), 1);
    }
    fs::remove_file(&file)?;
    assert!(store.source(id.clone(), hit.file.clone()).is_err());
    fs::write(&file, "fn two() {}")?;
    assert!(store.source(id.clone(), hit.file).is_err());
    store.save(&Config {
        exclude: vec!["sample.rs".into()],
        ..Default::default()
    })?;
    assert_eq!(publish()?.indexed, 0);
    assert!(store.search(id, "", 0, false).is_err());
    Ok(())
}

#[cfg(windows)]
#[test]
fn junction_replacing_indexed_folder() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let outside = tempfile::tempdir()?;
    let nested = root.path().join("nested");
    fs::create_dir(&nested)?;
    for dir in [nested.as_path(), outside.path()] {
        fs::write(dir.join("lib.rs"), "fn one() {}")?;
    }
    let store = Store::open(root.path(), data.path())?;
    let publish = || store.index(|_| Ok(()), |tx| Ok(tx.commit()?));
    publish()?;
    let id = store.snapshot()?.unwrap().id;
    let hit = store.search(id.clone(), "one", 0, false)?.remove(0);
    fs::rename(&nested, data.path().join("previous"))?;
    let output = std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "New-Item -ItemType Junction -Path $env:SG_LINK -Target $env:SG_DEST -ErrorAction Stop",
        ])
        .env("SG_LINK", &nested)
        .env("SG_DEST", outside.path())
        .output()?;
    assert!(output.status.success());
    assert!(store.source(id, hit.file).is_err());
    let link = root.path().join("linked.rs");
    let symbolic = std::os::windows::fs::symlink_file(outside.path().join("lib.rs"), link);
    if let Err(err) = &symbolic {
        eprintln!("Symbolic link unavailable: {err}");
    }
    let report = publish()?;
    assert_eq!(report.indexed, 0);
    assert_eq!(report.skipped["link"], 1 + usize::from(symbolic.is_ok()));
    Ok(())
}
