use anyhow::Result;
use std::fs;
use strata::{impact::Limits, SnapshotId, Store};

#[test]
fn diamond_cycle_isolation_and_limits() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    for (path, text) in [
        ("lib.rs", "mod a; mod b; mod c; mod d; mod isolated;"),
        ("a.rs", "use crate::d::delta; pub fn alpha() {}"),
        (
            "b.rs",
            "use crate::a::alpha; use crate::a::alpha as second; pub fn beta() {}",
        ),
        ("c.rs", "use crate::a::alpha; pub fn gamma() {}"),
        (
            "d.rs",
            "use crate::b::beta; use crate::c::gamma; pub fn delta() { unknown(); }",
        ),
        ("isolated.rs", "pub fn solo() {}"),
    ] {
        fs::write(root.path().join(path), text)?;
    }
    let store = Store::open(root.path(), data.path())?;
    store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let run = |path, depth, results| store.impact(SnapshotId(1), path, Limits { depth, results });
    let impact = run("a.rs", 8, 30)?;
    assert_eq!(impact.unresolved, 1);
    assert!(!impact.truncated);
    let consumers: Vec<_> = impact
        .consumers
        .iter()
        .map(|c| (c.path.as_str(), c.distance))
        .collect();
    assert_eq!(consumers, [("b.rs", 1), ("c.rs", 1), ("d.rs", 2)]);
    let diamond = &impact.consumers[2];
    assert_eq!(
        diamond
            .evidence
            .iter()
            .map(|s| (s.path.as_str(), s.target.as_str()))
            .collect::<Vec<_>>(),
        [("d.rs", "b.rs"), ("b.rs", "a.rs")]
    );
    for step in &diamond.evidence {
        let source = store.source(SnapshotId(1), strata::FileId(step.site.source))?;
        assert_eq!(blake3::hash(source.as_bytes()).to_hex().as_str(), step.hash);
        assert!(source
            .get(step.site.span.start..step.site.span.end)
            .is_some_and(|text| text.contains("crate::")));
    }
    let isolated = run("isolated.rs", 1, 1)?;
    assert!(isolated.consumers.is_empty());
    assert!(!isolated.truncated);
    assert!(run("a.rs", 1, 10)?.truncated);
    assert!(run("a.rs", 10, 2)?.truncated);
    assert!(!run("a.rs", 2, 3)?.truncated);
    assert!(run("a.rs", 13, 3).is_err());
    assert!(run("missing.rs", 1, 1).is_err());
    Ok(())
}
