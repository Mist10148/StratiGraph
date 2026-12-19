use anyhow::Result;
use serde_json::Value;
use std::{fs, process::Command};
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
