use anyhow::Result;
use serde_json::Value;
use std::{fs, process::Command};
use strata::{impact::Limits, SnapshotId, Store};
#[test]
fn command_contract() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let path = root.path().to_str().unwrap();
    let run = |args: &[&str]| {
        Command::new(env!("CARGO_BIN_EXE_strata"))
            .env("LOCALAPPDATA", data.path())
            .args(args)
            .output()
            .unwrap()
    };
    let help = run(&["--help"]);
    assert!(help.status.success() && help.stderr.is_empty());
    let usage = String::from_utf8(help.stdout)?;
    for command in [
        "scan",
        "refresh",
        "search",
        "analyze",
        "export",
        "history",
        "impact",
        "diff",
        "dataset",
        "dataset-transfer",
        "experiment",
        "experiment-transfer",
        "model-replay",
        "replay-transfer",
        "study",
    ] {
        assert!(usage.contains(&format!("strata {command} ")));
        let invalid = run(&[command]);
        assert_eq!(invalid.status.code(), Some(2));
        assert!(invalid.stdout.is_empty());
        assert_eq!(String::from_utf8(invalid.stderr)?, usage);
    }
    fs::write(root.path().join("lib.rs"), "fn jump(){jump();}")?;
    for (args, code) in [(vec!["search", path], 2), (vec!["analyze", path], 1)] {
        let o = run(&args);
        assert_eq!(o.status.code(), Some(code));
        assert!(!o.stderr.is_empty() && o.stdout.is_empty());
    }
    assert!(run(&["scan", path]).status.success());
    let result = run(&["search", path, "jump"]);
    assert!(result.status.success());
    let parsed: Value = serde_json::from_slice(&result.stdout)?;
    assert_eq!(parsed["hits"][0]["symbol"]["name"], "jump");
    let result = run(&["analyze", path]);
    let a: Value = serde_json::from_slice(&result.stdout)?;
    assert_eq!(a["sites"][0]["target"], 1);
    assert_eq!(a["schema"], 2);
    let dest = data.path().join("report.json");
    let export = || run(&["export", path, dest.to_str().unwrap()]);
    assert!(export().status.success());
    assert_eq!(export().status.code(), Some(1));
    assert_eq!(serde_json::from_slice::<Value>(&fs::read(dest)?)?, a);
    assert!(!run(&[
        "export",
        path,
        root.path().join("bad.json").to_str().unwrap()
    ])
    .status
    .success());
    assert!(!root.path().join("bad.json").exists());
    let update = run(&["refresh", path]);
    let report: Value = serde_json::from_slice(&update.stdout)?;
    assert_eq!(report["coverage"]["refresh"]["reused"], 1);
    Ok(())
}

#[test]
fn versioned_history_commands_share_snapshot_results() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let path = root.path().to_str().unwrap();
    let run = |args: &[&str]| -> Result<Value> {
        let output = Command::new(env!("CARGO_BIN_EXE_strata"))
            .env("LOCALAPPDATA", data.path())
            .args(args)
            .output()?;
        anyhow::ensure!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        Ok(serde_json::from_slice(&output.stdout)?)
    };
    assert!(run(&["history", path])?.is_null());
    let git = git2::Repository::init(root.path())?;
    let signature = git2::Signature::now("Fixture", "fixture@example.invalid")?;
    let mut files = git.treebuilder(None)?;
    for (path, content) in [
        ("lib.rs", "mod a; mod b;"),
        ("a.rs", "pub fn alpha() {}"),
        ("b.rs", "use crate::a::alpha; pub fn beta() {}"),
    ] {
        files.insert(path, git.blob(content.as_bytes())?, 0o100644)?;
    }
    let tree = git.find_tree(files.write()?)?;
    let base = git.commit(Some("HEAD"), &signature, &signature, "base", &tree, &[])?;
    files.insert(
        "a.rs",
        git.blob(b"pub fn alpha() {}\npub fn newer() {}\n")?,
        0o100644,
    )?;
    let tree = git.find_tree(files.write()?)?;
    let head = git.commit(
        Some("HEAD"),
        &signature,
        &signature,
        "head",
        &tree,
        &[&git.find_commit(base)?],
    )?;
    let output = run(&["diff", path, &base.to_string(), "HEAD", "20"])?;
    assert_eq!(output["schema"], 3);
    assert_eq!(output["base"]["revision"], base.to_string());
    assert_eq!(output["head"]["revision"], head.to_string());
    assert!(output["comparable"].as_bool().unwrap());
    let base_id = SnapshotId(output["base"]["snapshot"].as_i64().unwrap());
    let head_id = SnapshotId(output["head"]["snapshot"].as_i64().unwrap());
    let store = Store::open(
        root.path(),
        &data.path().join("app.stratigraph.desktop/indexes"),
    )?;
    assert!(store.snapshot()?.is_none());
    assert_eq!(
        output,
        serde_json::to_value(store.compare(base_id, head_id.clone(), 20)?)?
    );
    let selector = format!("snapshot:{}", head_id.0);
    let impact = run(&["impact", path, "a.rs", "3", "20", &selector])?;
    assert_eq!(impact["consumers"][0]["path"], "b.rs");
    assert_eq!(
        impact,
        serde_json::to_value(store.impact(
            head_id,
            "a.rs",
            Limits {
                depth: 3,
                results: 20
            }
        )?)?
    );
    let history = run(&["history", path, "HEAD", "20", "a.rs"])?;
    assert_eq!(
        history,
        serde_json::to_value(store.history("HEAD", 20, Some("a.rs"), 100)?)?
    );

    let failed = Command::new(env!("CARGO_BIN_EXE_strata"))
        .env("LOCALAPPDATA", data.path())
        .args(["diff", path, &base.to_string(), "missing", "20"])
        .output()?;
    assert_eq!(failed.status.code(), Some(1));
    assert!(failed.stdout.is_empty());
    assert!(String::from_utf8_lossy(&failed.stderr).contains("full SHA-1"));
    Ok(())
}
