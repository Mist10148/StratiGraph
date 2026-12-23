use anyhow::Result;
use std::fs;
use strata::{SnapshotId, Store};
fn fixture(root: &std::path::Path) -> Result<()> {
    for (path, text) in [
        ("lib.rs", "mod a; mod b; mod c; mod d;"),
        ("a.rs", "use crate::b::beta;\npub fn alpha(){beta();}"),
        ("b.rs", "use crate::a::alpha;\npub fn beta(){alpha();}"),
        (
            "c.rs",
            "use crate::a::alpha; use crate::a::alpha as again; fn f(){unknown();}",
        ),
        ("d.rs", "use crate::d::local as x; pub fn local(){}"),
    ] {
        fs::write(root.join(path), text)?;
    }
    Ok(())
}
#[test]
fn restart_and_suppress() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    fixture(dir.path())?;
    let open = || Store::open(dir.path(), data.path());
    let s = open()?;
    s.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let read = || open()?.analyze(SnapshotId(1));
    let a = read()?;
    assert_eq!(a.nodes[&1].fan_in, Some(2));
    assert_eq!(a.nodes[&3].fan_out, Some(1));
    assert_eq!(a.findings.len(), 3);
    assert_eq!(a.unresolved, 1);
    let f = a.findings.iter().find(|f| f.scope == "a.rs").unwrap();
    assert_eq!(f.evidence, [1, 3]);
    let change = |scope, reason| s.suppress(SnapshotId(1), &f.id, scope, reason);
    assert!(change("b.rs", Some("reviewed")).is_err());
    assert!(change("a.rs", Some(" ")).is_err());
    change("a.rs", Some("reviewed"))?;
    let b = read()?;
    let saved = b.findings.iter().find(|g| g.id == f.id).unwrap();
    assert_eq!(saved.suppression.as_deref(), Some("reviewed"));
    assert_eq!(saved.evidence, f.evidence);
    change("a.rs", None)?;
    assert!(read()?.findings.iter().all(|f| f.suppression.is_none()));
    Ok(())
}

#[test]
fn filtered_snapshot_projection() -> Result<()> {
    use strata::{view::Filter, Kind};
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    fixture(dir.path())?;
    let s = Store::open(dir.path(), data.path())?;
    let scan = || s.index(|_| Ok(()), |t| Ok(t.commit()?));
    scan()?;
    let a = s.analyze(SnapshotId(1))?;
    let filter = || Filter {
        center: Some(1),
        direction: "out".into(),
        depth: 1,
        nodes: 2,
        edges: 2,
        kind: Some(Kind::Imports),
        ..Default::default()
    };
    let v = a.view(filter())?;
    assert_eq!(v["edges"][0]["target"], 2);
    assert_eq!(v["edges"].as_array().unwrap().len(), 1);
    assert_eq!(v["truncated"], true);
    let v = a.view(Filter {
        direction: "in".into(),
        edges: 5,
        nodes: 5,
        ..filter()
    })?;
    assert_eq!(v["edges"].as_array().unwrap().len(), 3);
    assert!(a
        .view(Filter {
            depth: 6,
            ..filter()
        })
        .is_err());
    assert_eq!(
        a.view(Filter {
            scope: "b.rs".into(),
            ..Default::default()
        })?["count"],
        1
    );
    scan()?;
    assert!(s.analyze(SnapshotId(1)).is_err());
    assert!(s.analyze(SnapshotId(2))?.view(filter()).is_err());
    Ok(())
}

#[test]
fn package_paging_and_limits() -> Result<()> {
    use strata::{view::Filter, Kind};
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    for pkg in ["one", "two"] {
        let src = dir.path().join(pkg).join("src");
        fs::create_dir_all(&src)?;
        fixture(&src)?;
        fs::write(
            src.join("extra.rs"),
            format!("fn run(){{{}}}", "missing();".repeat(11)),
        )?;
    }
    let s = Store::open(dir.path(), data.path())?;
    s.index(|_| Ok(()), |t| Ok(t.commit()?))?;
    let a = s.analyze(SnapshotId(1))?;
    let map = || Filter {
        package: "two".into(),
        depth: 2,
        nodes: 3,
        edges: 1,
        kind: Some(Kind::Calls),
        direction: "both".into(),
        ..Default::default()
    };
    let v = a.view(map())?;
    assert_eq!(v["packages"], serde_json::json!(["one", "two"]));
    assert_eq!(v["truncated"], true);
    assert_eq!(v["edges"][0]["kind"], "Calls");
    assert!(v["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .all(|n| n["package"] == "two"));
    assert_eq!(
        a.view(Filter { nodes: 1, ..map() })?["nodes"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert!(a
        .view(Filter {
            edges: 151,
            ..map()
        })
        .is_err());
    let q = || Filter {
        scope: "one/src".into(),
        rule: "rust.unresolved.v1".into(),
        severity: "informational".into(),
        status: "unresolved".into(),
        sort: "scope".into(),
        ..Default::default()
    };
    assert_eq!(a.view(q())?["count"], 12);
    assert_eq!(
        a.view(Filter { page: 1, ..q() })?["findings"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    assert_eq!(
        a.view(Filter {
            status: "derived".into(),
            ..q()
        })?["count"],
        0
    );
    Ok(())
}

#[test]
fn repository_graph_spans_components_and_isolates() -> Result<()> {
    use strata::{view::Filter, Kind};
    let dir = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    for package in ["one", "two"] {
        let src = dir.path().join(package).join("src");
        fs::create_dir_all(&src)?;
        fixture(&src)?;
    }
    fs::write(dir.path().join("build.rs"), "fn main() {}")?;
    let store = Store::open(dir.path(), data.path())?;
    store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let analysis = store.analyze(SnapshotId(1))?;
    let filter = || Filter {
        overview: true,
        nodes: 6,
        edges: 4,
        direction: "both".into(),
        kind: Some(Kind::Imports),
        ..Default::default()
    };
    let view = analysis.view(filter())?;
    let nodes = view["nodes"].as_array().unwrap();
    assert_eq!(view["filtered_files"], 11);
    assert_eq!(view["filtered_links"], 10);
    assert_eq!(nodes.len(), 6);
    assert_eq!(view["edges"].as_array().unwrap().len(), 4);
    assert_eq!(view["truncated"], true);
    assert!(view["center"].is_null());
    assert!(nodes.iter().any(|node| node["path"] == "build.rs"));
    for package in ["one", "two"] {
        assert!(
            nodes
                .iter()
                .filter(|node| node["package"] == package)
                .count()
                >= 2
        );
    }
    for edge in view["edges"].as_array().unwrap() {
        for endpoint in ["source", "target"] {
            assert!(nodes.iter().any(|node| node["id"] == edge[endpoint]));
        }
    }
    assert_eq!(view, analysis.view(filter())?);
    let isolate = analysis.view(Filter {
        path: "BUILD.RS".into(),
        ..filter()
    })?;
    assert_eq!(isolate["filtered_files"], 1);
    assert_eq!(isolate["filtered_links"], 0);
    assert_eq!(isolate["truncated"], false);
    let empty = analysis.view(Filter {
        path: "missing".into(),
        ..filter()
    })?;
    assert_eq!(empty["nodes"], serde_json::json!([]));
    assert!(analysis
        .view(Filter {
            center: Some(-1),
            ..filter()
        })
        .is_err());
    Ok(())
}

#[test]
fn repository_graph_pages_outside_the_visual_limits() -> Result<()> {
    use strata::{
        view::{Filter, GraphBrowse},
        Kind,
    };

    let source = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let mut modules = String::new();
    let mut calls = String::from("fn run() {\n");
    for index in 0..28 {
        let name = format!("unit_{index:02}");
        modules.push_str(&format!("mod {name};\n"));
        calls.push_str(&format!("    {name}::item();\n"));
        fs::write(source.path().join(format!("{name}.rs")), "pub fn item() {}")?;
    }
    fs::write(source.path().join("lib.rs"), modules + &calls + "}\n")?;
    let store = Store::open(source.path(), data.path())?;
    store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let analysis = store.analyze(SnapshotId(1))?;
    let filter = || Filter {
        overview: true,
        nodes: 4,
        edges: 1,
        direction: "both".into(),
        kind: Some(Kind::Calls),
        ..Default::default()
    };

    let graph = analysis.view(filter())?;
    assert_eq!(graph["filtered_files"], 29);
    assert_eq!(graph["filtered_links"], 28);
    assert_eq!(graph["nodes"].as_array().unwrap().len(), 4);
    assert_eq!(graph["edges"].as_array().unwrap().len(), 1);
    let files = |page| {
        analysis.view(Filter {
            graph_browse: Some(GraphBrowse::Files),
            page,
            ..filter()
        })
    };
    assert_eq!(files(0)?["file_page"].as_array().unwrap().len(), 25);
    let tail = files(1)?;
    assert_eq!(tail["count"], 29);
    assert_eq!(tail["file_page"][0]["path"], "unit_24.rs");
    assert_eq!(tail["file_page"][3]["path"], "unit_27.rs");
    assert_eq!(files(2)?["file_page"], serde_json::json!([]));

    let links = |page, path: &str| {
        analysis.view(Filter {
            graph_browse: Some(GraphBrowse::Links),
            page,
            path: path.into(),
            ..filter()
        })
    };
    let head = links(0, "")?;
    assert_eq!(head["link_page"].as_array().unwrap().len(), 25);
    let tail = links(1, "")?;
    assert_eq!(tail["count"], 28);
    assert_eq!(tail["link_page"].as_array().unwrap().len(), 3);
    assert_eq!(tail["link_page"][0]["source"], "lib.rs");
    assert_eq!(tail["link_page"][0]["target"], "unit_25.rs");
    assert_eq!(tail["link_page"][0]["site"]["span"]["line"], 55);
    assert_ne!(
        head["link_page"][24]["site"]["id"],
        tail["link_page"][0]["site"]["id"]
    );
    assert_eq!(links(0, "unit_")?["count"], 0);
    assert_eq!(analysis.view(filter())?, graph);
    assert!(analysis
        .view(Filter {
            graph_browse: Some(GraphBrowse::Files),
            overview: false,
            ..filter()
        })
        .is_err());
    Ok(())
}
