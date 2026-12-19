use anyhow::Result;
use serde_json::{json, Value};
use std::{collections::BTreeMap, fs};
use strata::{Report, Store};
fn full(s: &Store) -> Result<Report> {
    s.index(|_| Ok(()), |tx| Ok(tx.commit()?))
}
fn refresh(s: &Store) -> Result<Report> {
    s.refresh(|_| Ok(()), |tx| Ok(tx.commit()?))
}
// Normalize local handles by relative path, preserving ordering and byte spans.
fn semantic(s: &Store) -> Result<Value> {
    let snap = s.snapshot()?.unwrap();
    let a = s.analyze(snap.id.clone())?;
    let path = |id: i64| a.nodes[&id].path.clone();
    let hits: Vec<_> = s
        .search(snap.id, "", 0, false)?
        .into_iter()
        .map(|h| json!([h.path, h.symbol]))
        .collect();
    assert!(hits.len() < 26);
    let nodes: BTreeMap<_, _> = a
        .nodes
        .iter()
        .map(|(&id, n)| {
            let mut v = json!(n);
            v.as_object_mut().unwrap().remove("id");
            (path(id), v)
        })
        .collect();
    let sites: Vec<_> = a
        .sites
        .iter()
        .map(|site| {
            let mut v = json!(site);
            v["source"] = json!(path(site.source));
            v["target"] = json!(site.target.map(path));
            for (i, c) in site.candidates.iter().enumerate() {
                v["candidates"][i]["file"] = json!(path(c.file))
            }
            v
        })
        .collect();
    let findings: Vec<_> = a
        .findings
        .iter()
        .map(|f| {
            let mut v = json!(f);
            if let Some(pair) = &f.similarity {
                v["id"] = json!([path(pair.left), path(pair.right)]);
                v["similarity"]["left"] = json!(path(pair.left));
                v["similarity"]["right"] = json!(path(pair.right));
            }
            v["members"] = json!(f.members.iter().copied().map(path).collect::<Vec<_>>());
            if f.rule == "imports.cycle.v1" {
                v["id"] = json!(format!("cycle-{}", f.scope))
            }
            v
        })
        .collect();
    let mut coverage = a.coverage;
    coverage.elapsed_ms = 0;
    coverage.refresh = None;
    Ok(json!([
        a.repo,
        a.grammar,
        a.resolver,
        a.definitions,
        a.limitations,
        a.projection,
        a.unresolved,
        coverage,
        hits,
        nodes,
        sites,
        findings
    ]))
}
#[test]
fn reconcile_without_events() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let clean = tempfile::tempdir()?;
    let p = dir.path();
    let open = || Store::open(p, data.path());
    let s = open()?;
    fs::write(p.join("lib.rs"), "mod a; mod b;")?;
    fs::write(p.join("a.rs"), "use crate::b::b; pub fn a(){b();}")?;
    fs::write(p.join("b.rs"), "use crate::a::a; pub fn b(){a();}")?;
    let compare = || -> Result<_> {
        let r = refresh(&open()?)?.refresh.unwrap();
        let reference = Store::open(p, clean.path())?;
        reference.save(&s.config()?)?;
        full(&reference)?;
        assert_eq!(semantic(&s)?, semantic(&reference)?);
        Ok(r)
    };
    assert_eq!(compare()?.added, 3);
    assert_eq!(compare()?.reused, 3);
    fs::write(p.join("b.rs"), "pub fn changed(){}")?;
    let r = compare()?;
    assert_eq!((r.reused, r.modified), (2, 1));
    assert!(
        s.search(s.snapshot()?.unwrap().id, "changed", 0, false)?
            .len()
            == 1
    );
    fs::rename(p.join("b.rs"), p.join("c.rs"))?;
    let r = compare()?;
    assert_eq!((r.rename_candidates, r.added, r.removed), (1, 1, 1));
    fs::write(p.join("bad.rs"), "fn valid(){} fn {")?;
    assert_eq!(compare()?.added, 1);
    assert_eq!(compare()?.reused, 4);
    fs::remove_file(p.join("c.rs"))?;
    assert_eq!(compare()?.removed, 1);
    assert!(s
        .search(s.snapshot()?.unwrap().id, "changed", 0, false)?
        .is_empty());
    let mut cfg = s.config()?;
    cfg.exclude.push("bad.rs".into());
    s.save(&cfg)?;
    let r = compare()?;
    assert!(r.fallback.is_some());
    assert_eq!(r.reused, 0);
    let c = rusqlite::Connection::open(data.path().join(format!("{}.sqlite", s.repo.0)))?;
    for sql in [
        "UPDATE structures SET version='legacy'",
        "UPDATE snapshots SET grammar='legacy'",
    ] {
        c.execute_batch(sql)?;
        let r = compare()?;
        assert_eq!(r.reused, 0);
        assert!(r.fallback.is_some());
    }
    c.execute_batch("UPDATE parse_cache SET payload='bad'")?;
    assert_eq!(compare()?.reused, 0);
    Ok(())
}
#[test]
fn cancelled_refresh_retains_readers() -> Result<()> {
    let p = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let s = Store::open(p.path(), data.path())?;
    fs::write(p.path().join("lib.rs"), "fn first(){first();}")?;
    full(&s)?;
    let before = semantic(&s)?;
    fs::write(p.path().join("other.rs"), "fn next(){}")?;
    let mut staged = false;
    let r = s.refresh(
        |_| Ok(()),
        |_tx| {
            staged = true;
            assert_eq!(semantic(&s)?, before);
            anyhow::bail!("cancel before publish")
        },
    );
    assert!(staged && r.is_err());
    assert_eq!(semantic(&Store::open(p.path(), data.path())?)?, before);
    assert_eq!(refresh(&s)?.refresh.unwrap().reused, 1);
    assert_ne!(semantic(&s)?, before);
    Ok(())
}

#[test]
fn decision_lifetime() -> Result<()> {
    let p = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let path = p.path().join("x.rs");
    let src = "fn f(){missing();}";
    fs::write(&path, src)?;
    let s = Store::open(p.path(), data.path())?;
    full(&s)?;
    let read = || s.analyze(s.snapshot()?.unwrap().id);
    let suppress = || {
        let a = read()?;
        s.suppress(a.snapshot, &a.findings[0].id, "x.rs", Some("reviewed"))
    };
    suppress()?;
    fs::write(p.path().join("a.rs"), "fn unrelated(){}")?;
    refresh(&s)?;
    assert_eq!(read()?.findings[0].suppression.as_deref(), Some("reviewed"));
    let c = rusqlite::Connection::open(data.path().join(format!("{}.sqlite", s.repo.0)))?;
    c.execute_batch("UPDATE suppressions SET finding='stable-prior-rule'")?;
    refresh(&s)?;
    assert!(read()?.findings[0].suppression.is_none());
    suppress()?;
    fs::write(&path, format!("{src} // edited"))?;
    refresh(&s)?;
    assert!(read()?.findings[0].suppression.is_none());
    suppress()?;
    fs::remove_file(&path)?;
    refresh(&s)?;
    assert!(read()?.findings.is_empty());
    fs::write(&path, src)?;
    refresh(&s)?;
    assert!(read()?.findings[0].suppression.is_none());
    Ok(())
}

#[test]
fn mixed_tree_replacement() -> Result<()> {
    let p = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let clean = tempfile::tempdir()?;
    let s = Store::open(p.path(), data.path())?;
    let other = Store::open(p.path(), clean.path())?;
    let src="fn sum(input: &[i32])->i32 { let mut result=0; for x in input { if *x > 0 { result += x; } else { result -= 1; } } result }";
    for (name, text) in [
        ("a.rs", src),
        ("b.rs", src),
        ("a.py", "def go(): pass"),
        ("a.js", "export function f(){go()}"),
        ("a.ts", "export class X {}"),
        ("a.tsx", "function Z(){return <div/>}"),
    ] {
        fs::write(p.path().join(name), text)?
    }
    full(&s)?;
    let old = semantic(&s)?;
    for store in [&s, &other] {
        let mut cfg = store.config()?;
        cfg.total -= 1;
        store.save(&cfg)?;
    }
    let mut reached = false;
    assert!(s
        .refresh(
            |_| Ok(()),
            |_| {
                reached = true;
                anyhow::bail!("cancel")
            }
        )
        .is_err());
    assert!(reached);
    assert_eq!(semantic(&s)?, old);
    let settings = refresh(&s)?.refresh.unwrap();
    assert_eq!(settings.reused, 0);
    assert_eq!(settings.fallback.as_deref(), Some("Scan settings changed"));
    full(&other)?;
    assert_eq!(semantic(&s)?, semantic(&other)?);
    for (name, src) in [
        ("a.py", "class X: pass"),
        ("a.js", "export function changed(){}"),
        ("a.ts", "import type {X} from 'x';"),
        ("a.tsx", "function Q(){return <span/>}"),
        ("a.rs", "fn changed(){}"),
    ] {
        fs::write(p.path().join(name), src)?;
        let r = refresh(&s)?.refresh.unwrap();
        assert_eq!(r.reused, 5);
        full(&other)?;
        assert_eq!(semantic(&s)?, semantic(&other)?);
    }
    fs::remove_file(p.path().join("a.js"))?;
    fs::write(p.path().join("a.ts"), "class NewTree {}")?;
    fs::write(p.path().join("other.py"), "def b(): pass")?;
    refresh(&s)?;
    full(&other)?;
    assert_eq!(semantic(&s)?, semantic(&other)?);
    Ok(())
}
