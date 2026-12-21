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

#[test]
fn comparison_reports_indexed_drift_and_gates_incompatible_versions() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let git = Repository::init(root.path())?;
    let base = commit(
        &git,
        Some("HEAD"),
        &[],
        &[
            ("lib.rs", b"mod a; mod b; mod c; mod old;", 0o100644),
            (
                "a.rs",
                b"use crate::b::beta;\npub fn alpha() {}\n",
                0o100644,
            ),
            (
                "b.rs",
                b"use crate::a::alpha;\npub fn beta() {}\n",
                0o100644,
            ),
            ("c.rs", b"pub fn gamma() {}\n", 0o100644),
            ("old.rs", b"fn same() {}\n", 0o100644),
        ],
    )?;
    let head = commit(
        &git,
        Some("HEAD"),
        &[base],
        &[
            ("lib.rs", b"mod a; mod b; mod c; mod new;", 0o100644),
            (
                "a.rs",
                b"use crate::c::gamma;\npub fn alpha() {}\npub fn added() {}\n",
                0o100644,
            ),
            ("b.rs", b"pub fn beta() {}\n", 0o100644),
            (
                "c.rs",
                b"use crate::a::alpha;\npub fn gamma() {}\n",
                0o100644,
            ),
            ("new.rs", b"fn same() {}\n", 0o100644),
        ],
    )?;
    let store = Store::open(root.path(), data.path())?;
    let index = |id: Oid| {
        store
            .index_revision(&id.to_string(), |_| Ok(()), |tx| Ok(tx.commit()?))
            .map(|r| r.0)
    };
    let a = index(base)?;
    let b = index(head)?;
    let comparison = store.compare(a.clone(), b.clone(), 15)?;
    assert!(comparison.comparable);
    assert!(!comparison.coverage_limited);
    assert_eq!(comparison.base.revision, Some(base.to_string()));
    assert_eq!(comparison.head.revision, Some(head.to_string()));
    let changes = comparison.changes.unwrap();
    assert_eq!(changes.modules.total, 1);
    let module = &changes.modules.items[0];
    assert_eq!(
        (
            module.module.as_str(),
            module.added,
            module.removed,
            module.modified
        ),
        (".", 1, 1, 4)
    );
    assert_eq!(changes.files.added.items[0].path, "new.rs");
    assert_eq!(changes.files.removed.items[0].path, "old.rs");
    assert!(changes
        .symbols
        .added
        .items
        .iter()
        .any(|s| s.symbol.name == "added"));
    assert_eq!(changes.rename_candidates.items[0].before.path, "old.rs");
    assert_eq!(changes.relationships.added.total, 2);
    assert_eq!(changes.relationships.removed.total, 2);
    assert_eq!(changes.cycles.added.items[0].members, ["a.rs", "c.rs"]);
    assert_eq!(changes.cycles.removed.items[0].members, ["a.rs", "b.rs"]);
    let metric = changes
        .metrics
        .items
        .iter()
        .find(|m| m.before.path == "a.rs")
        .unwrap();
    assert_eq!(metric.delta.physical, 1);
    assert_eq!(metric.delta.code, Some(1));
    assert!(
        store
            .compare(a.clone(), b.clone(), 1)?
            .changes
            .unwrap()
            .relationships
            .added
            .truncated
    );
    let metrics = |scope: &str| {
        store.metrics(
            b.clone(),
            strata::metrics::Filter {
                scope: scope.into(),
                file: Some("a.rs".into()),
                ..Default::default()
            },
        )
    };
    let report = metrics("")?;
    assert_eq!(report.totals.files, store.analyze(b.clone())?.nodes.len());
    assert_eq!(report.totals.physical, 8);
    assert_eq!(
        report.languages.values().sum::<usize>(),
        report.totals.files
    );
    let python = store.metrics(
        b.clone(),
        strata::metrics::Filter {
            language: Some("Python".into()),
            ..Default::default()
        },
    )?;
    assert_eq!(python.languages, report.languages);
    assert!(python.rows.iter().all(|row| row.path.ends_with(".py")));
    assert_eq!(
        python.totals.files,
        report.languages.get("Python").copied().unwrap_or_default()
    );
    assert_eq!(
        report
            .rows
            .iter()
            .find(|row| row.path == "a.rs")
            .unwrap()
            .metrics
            .complexity,
        Some(1)
    );
    assert_eq!(
        report
            .trend
            .iter()
            .map(|point| point.totals.as_ref().unwrap().physical)
            .collect::<Vec<_>>(),
        [2, 3]
    );
    assert!(metrics("missing")?
        .trend
        .iter()
        .all(|point| point.totals.is_none()));
    let db = rusqlite::Connection::open(data.path().join(format!("{}.sqlite", store.repo.0)))?;
    db.execute(
        "UPDATE snapshots SET definitions='future' WHERE id=?",
        [b.0],
    )?;
    let dashboard = store.metrics(a.clone(), Default::default())?;
    assert_eq!(
        dashboard.trend[1].status,
        "Incompatible producer or scan settings"
    );
    assert!(dashboard.trend[1].totals.is_none());
    let incompatible = store.compare(a, b, 20)?;
    assert!(!incompatible.comparable);
    assert!(incompatible.changes.is_none());
    assert!(incompatible
        .cautions
        .iter()
        .any(|v| v.contains("producer versions")));
    Ok(())
}

#[test]
fn dataset_freezes_parent_features_and_rejects_leakage() -> Result<()> {
    use strata::dataset::{build, transfer_split, Source};
    let root = tempfile::tempdir()?;
    let git = Repository::init(root.path())?;
    let mut parent = None;
    let mut previous_b = "use crate::a::alpha;\npub fn beta() {}\n".to_owned();
    for i in 0..10 {
        let a = format!("pub fn alpha() {{ let _n = {i}; }}\n");
        if i % 2 == 1 {
            previous_b.push_str(&format!("// measured change {i}\n"));
        }
        parent = Some(commit(
            &git,
            Some("HEAD"),
            parent.as_slice(),
            &[
                ("lib.rs", b"mod a; mod b; mod c;", 0o100644),
                ("a.rs", a.as_bytes(), 0o100644),
                ("b.rs", previous_b.as_bytes(), 0o100644),
                ("c.rs", b"fn independent() {}\n", 0o100644),
            ],
        )?);
    }
    let dataset = build(
        root.path(),
        "HEAD",
        10,
        Source {
            url: "https://example.invalid/fixture".into(),
            lineage: "synthetic-history".into(),
            license: "synthetic fixture".into(),
        },
        || Ok(()),
    )?;
    assert_eq!(dataset.events.len(), 9);
    let first = &dataset.events[0];
    let pair = first
        .rows
        .iter()
        .find(|p| p.anchor == "a.rs" && p.candidate == "b.rs")
        .unwrap();
    assert!(pair.changed_together);
    assert_eq!(pair.features.physical_lines, 2);
    assert_eq!(pair.features.reverse_import_distance, Some(1));
    assert_eq!(pair.features.prior_pair_support, 1);
    assert_eq!(pair.features.prior_churn, Some(2));
    let next = dataset.events[1]
        .rows
        .iter()
        .find(|p| p.anchor == "a.rs" && p.candidate == "b.rs")
        .unwrap();
    assert!(!next.changed_together);
    assert_eq!(next.features.physical_lines, 3);
    let mut split = dataset.temporal_split()?;
    assert_eq!(
        (
            split.train.events.len(),
            split.validation.events.len(),
            split.test.events.len()
        ),
        (5, 2, 2)
    );
    dataset.verify_split(&split)?;
    split.train.events.push(split.test.events[0].clone());
    assert!(dataset.verify_split(&split).is_err());

    let mut future = dataset.clone();
    future.events[0].features_through = future.events[1].commit.clone();
    assert!(future.validate().is_err());
    let mut future = dataset.clone();
    future.events[0].history_commits[0] = future.events[1].commit.clone();
    assert!(future.validate().is_err());
    let mut fork = dataset.clone();
    fork.source.lineage = "mislabeled mirror".into();
    assert!(transfer_split(&[dataset.clone(), fork], "unused", "mislabeled mirror").is_err());
    // Remap every Git identifier to make independent synthetic timelines.
    let independent = |name: &str| -> anyhow::Result<_> {
        let mut json = serde_json::to_string(&dataset)?;
        for entry in &dataset.timeline {
            let replacement = blake3::hash(format!("{name}{}", entry.id).as_bytes()).to_hex();
            json = json.replace(&entry.id, &replacement[..40]);
        }
        let mut copy: strata::dataset::Dataset = serde_json::from_str(&json)?;
        copy.source.lineage = name.into();
        Ok(copy)
    };
    let mut inputs = [dataset.clone(), independent("dev")?, independent("test")?];
    check_research_cli(root.path(), &inputs)?;
    let transfer = strata::learning::transfer(&inputs, "dev", "test", 73, |_| Ok(()))?;
    #[cfg(feature = "neural")]
    {
        let (events, mut frozen) = strata::dataset::transfer_events(&inputs, "dev", "test")?;
        let mut calls = 0;
        let cancelled = strata::learning::neural::compare(&events, &frozen, 73, || {
            calls += 1;
            anyhow::ensure!(calls < 2, "cancelled");
            Ok(())
        });
        assert_eq!(cancelled.unwrap_err().to_string(), "cancelled");
        let measured = strata::learning::neural::compare(&events, &frozen, 73, || Ok(()))?;
        assert_eq!(measured["held_out"]["events"], 9);
        frozen.train.events.pop();
        assert!(strata::learning::neural::compare(&events, &frozen, 73, || Ok(())).is_err());
    }
    let trained = transfer.portable()?;
    assert_eq!(trained.replay_transfer(&inputs, "dev", "test")?.events, 9);
    assert!(trained.replay_transfer(&inputs, "test", "dev").is_err());
    inputs[2].resolver.push_str("-changed");
    assert!(strata::learning::transfer(&inputs, "dev", "test", 73, |_| Ok(())).is_err());
    let mut progress = Vec::new();
    let experiment = strata::learning::temporal(&dataset, 73, |stage| {
        progress.push(stage);
        Ok(())
    })?;
    assert_eq!(experiment.held_out.len(), 4);
    assert!(experiment
        .held_out
        .iter()
        .all(|e| e.positives == 2 && e.anchors == 3));
    let mut changed_test = dataset.clone();
    let first_test = experiment.split.train.events.len() + experiment.split.validation.events.len();
    changed_test.events[first_test].rows[0]
        .features
        .physical_lines += 300;
    let modified = strata::learning::temporal(&changed_test, 73, |_| Ok(()))?;
    assert_eq!(experiment.candidate.means, modified.candidate.means);
    assert_eq!(experiment.candidate.weights, modified.candidate.weights);
    let artifact = experiment.portable()?;
    let encoded = serde_json::to_vec(&artifact)?;
    let model: strata::learning::PortableArtifact = serde_json::from_slice(&encoded)?;
    let mut legacy: strata::learning::PortableArtifact = serde_json::from_slice(&encoded)?;
    let mut content: serde_json::Value = serde_json::from_str(&legacy.payload)?;
    content.as_object_mut().unwrap().remove("manifest");
    content.as_object_mut().unwrap().remove("limitations");
    legacy.payload = serde_json::to_string(&content)?;
    legacy.checksum = blake3::hash(legacy.payload.as_bytes()).to_hex().to_string();
    assert!(legacy.replay(&dataset).is_err());
    legacy.version = 1;
    legacy.replay(&dataset)?;
    let reloaded = model.replay(&dataset)?;
    assert!(
        (reloaded.mean_reciprocal_rank - experiment.held_out[3].mean_reciprocal_rank).abs()
            <= 1e-12
    );
    assert!(model.replay(&changed_test).is_err());
    let mut damaged: strata::learning::PortableArtifact = serde_json::from_slice(&encoded)?;
    damaged.payload.push(' ');
    assert!(damaged.replay(&dataset).is_err());
    let mut incompatible: strata::learning::PortableArtifact = serde_json::from_slice(&encoded)?;
    incompatible.payload = incompatible
        .payload
        .replace(strata::dataset::SCHEMA, "unsupported");
    incompatible.checksum = blake3::hash(incompatible.payload.as_bytes())
        .to_hex()
        .to_string();
    assert!(incompatible.replay(&dataset).is_err());
    let mut huge: strata::learning::PortableArtifact = serde_json::from_slice(&encoded)?;
    huge.payload.push_str(&" ".repeat(64 * 1024));
    assert!(huge.replay(&dataset).is_err());
    assert!(
        serde_json::from_str::<strata::learning::PortableArtifact>(r#"{"version":1}"#).is_err()
    );
    use strata::models::Prediction;
    let data = tempfile::tempdir()?;
    let registry = strata::models::Registry::open(&data.path().join("models"))?;
    fs::write(root.path().join("a.rs"), "fn working_copy() {}")?;
    let store = Store::open(root.path(), &data.path().join("indexes"))?;
    store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let working = store.snapshot()?.unwrap().id;
    let revision = dataset.events[2].parent.clone();
    let (historical, _) = store.index_revision(&revision, |_| Ok(()), |tx| Ok(tx.commit()?))?;
    let Prediction::Available(baseline) = registry.rank(&store, historical.clone(), "a.rs", 100)?
    else {
        anyhow::bail!("Expected frequency without an artifact");
    };
    assert!(baseline.model.is_none());
    assert_eq!(baseline.candidates.len(), 3);
    for row in &baseline.candidates {
        assert_eq!(row.score, row.features.prior_changes as f64);
    }
    assert!(baseline
        .candidates
        .windows(2)
        .all(|pair| pair[0].score > pair[1].score
            || (pair[0].score == pair[1].score && pair[0].path < pair[1].path)));
    let card = registry.import(&artifact)?;
    assert!(!card.active);
    let output = data.path().join("model.json");
    registry.export(&card.id, &output)?;
    assert!(registry.export(&card.id, &output).is_err());
    let exported = strata::models::read_report(&output)?;
    assert_eq!(exported.checksum, card.id);
    assert_eq!(exported.version, 2);
    let metadata: serde_json::Value = serde_json::from_str(&exported.payload)?;
    assert_eq!(metadata["task"], card.task);
    assert_eq!(metadata["feature_schema"], card.feature_schema);
    assert_eq!(metadata["features"], serde_json::json!(card.feature_order));
    assert_eq!(
        metadata["manifest"],
        serde_json::to_value(&experiment.split)?
    );
    let candidate: strata::learning::Candidate =
        serde_json::from_value(metadata["candidate"].clone())?;
    assert_eq!(candidate.epochs, experiment.candidate.epochs);
    for (stored, expected) in candidate
        .means
        .iter()
        .chain(&candidate.scales)
        .chain(&candidate.weights)
        .zip(
            experiment
                .candidate
                .means
                .iter()
                .chain(&experiment.candidate.scales)
                .chain(&experiment.candidate.weights),
        )
    {
        assert!((stored - expected).abs() <= 1e-12);
    }
    assert!((candidate.bias - experiment.candidate.bias).abs() <= 1e-12);
    assert!((candidate.rate - experiment.candidate.rate).abs() <= 1e-12);
    assert_eq!(metadata["limitations"], card.limitations);
    assert!((metadata["held_out_mrr"].as_f64().unwrap() - card.held_out_mrr).abs() <= 1e-12);
    exported.replay(&dataset)?;
    registry.select(Some(&card.id))?;
    assert!(registry.import(&damaged).is_err());
    assert!(strata::learning::temporal(&dataset, 73, |stage| {
        anyhow::ensure!(
            !matches!(stage, strata::learning::Progress::Training { epoch: 2, .. }),
            "Cancelled"
        );
        Ok(())
    })
    .is_err());
    let reopened = strata::models::Registry::open(&data.path().join("models"))?;
    let after_cancel = reopened.list()?;
    assert_eq!(after_cancel.len(), 1);
    assert!(after_cancel[0].active);
    assert_eq!(after_cancel[0].id, card.id);
    assert!(matches!(
        reopened.rank(&store, working.clone(), "a.rs", 1)?,
        Prediction::Unavailable { .. }
    ));
    let Prediction::Available(ranking) = reopened.rank(&store, historical.clone(), "a.rs", 1)?
    else {
        anyhow::bail!("Expected a compatible historical model ranking");
    };
    assert_eq!(ranking.model.as_ref().unwrap().id, card.id);
    assert_eq!(ranking.revision, revision);
    assert_eq!(ranking.eligible_candidates, 3);
    assert!(ranking.truncated);
    assert!(ranking.candidates[0].score.is_finite());
    reopened.select(None)?;
    assert!(matches!(
        reopened.rank(&store, historical, "a.rs", 1)?,
        Prediction::Available(result) if result.model.is_none()
    ));
    reopened.remove(&card.id)?;
    assert!(reopened.list()?.is_empty());
    assert_eq!(store.search(working, "working_copy", 0, false)?.len(), 1);
    assert!(matches!(
        progress.last(),
        Some(strata::learning::Progress::HeldOut)
    ));
    Ok(())
}

fn check_research_cli(
    project: &std::path::Path,
    inputs: &[strata::dataset::Dataset],
) -> Result<()> {
    use serde_json::{json, Value};
    use std::process::Command;

    let data = tempfile::tempdir()?;
    let project = project.to_str().unwrap();
    let scratch = data.path().to_str().unwrap();
    let run = |args: &[&str]| {
        Command::new(env!("CARGO_BIN_EXE_strata"))
            .env("LOCALAPPDATA", scratch)
            .args(args)
            .output()
    };
    let json_output = |args: &[&str]| -> Result<Value> {
        let output = run(args)?;
        assert_eq!(output.status.code(), Some(0), "{}", args[0]);
        let stdout = String::from_utf8(output.stdout)?;
        let stderr = String::from_utf8(output.stderr)?;
        for path in [project, scratch] {
            let escaped = path.replace('\\', "\\\\");
            for stream in [&stdout, &stderr] {
                assert!(!stream.contains(path) && !stream.contains(&escaped));
            }
        }
        if args[0] == "experiment" {
            assert!(stderr.contains("Scoring held-out events"));
        } else {
            assert!(stderr.is_empty(), "Unexpected diagnostic for {}", args[0]);
        }
        Ok(serde_json::from_str(&stdout)?)
    };
    let dataset = json_output(&[
        "dataset",
        project,
        "HEAD",
        "10",
        "https://example.invalid/fixture",
        "synthetic-history",
        "synthetic fixture",
    ])?;
    assert_eq!(dataset["dataset"], serde_json::to_value(&inputs[0])?);
    assert_eq!(
        dataset["split"],
        serde_json::to_value(inputs[0].temporal_split()?)?
    );
    let docs = [
        dataset,
        json!({"dataset": inputs[1]}),
        json!({"dataset": inputs[2]}),
    ];
    let paths: Vec<_> = docs
        .into_iter()
        .enumerate()
        .map(|(index, document)| -> Result<_> {
            let path = data.path().join(format!("dataset-{index}.json"));
            fs::write(&path, serde_json::to_vec(&document)?)?;
            Ok(path)
        })
        .collect::<Result<_>>()?;
    let files: Vec<_> = paths.iter().map(|path| path.to_str().unwrap()).collect();
    let stitched = json_output(&[&["dataset-transfer", "dev", "test"][..], &files].concat())?;
    assert_eq!(
        stitched,
        serde_json::to_value(strata::dataset::transfer_split(inputs, "dev", "test")?)?
    );

    for (report, replay, events) in [
        (
            json_output(&["experiment", files[0], "73"])?,
            "model-replay",
            2,
        ),
        (
            json_output(&[&["experiment-transfer", "dev", "test", "73"][..], &files].concat())?,
            "replay-transfer",
            9,
        ),
    ] {
        assert_eq!(report["feature_schema"], strata::dataset::SCHEMA);
        assert_eq!(report["artifact"]["version"], 2);
        let output = data.path().join(format!("{replay}.json"));
        fs::write(&output, serde_json::to_vec(&report)?)?;
        let output = output.to_str().unwrap();
        let args = if replay == "model-replay" {
            vec![replay, output, files[0]]
        } else {
            [&[replay, "dev", "test", output][..], &files].concat()
        };
        let measured = json_output(&args)?;
        assert_eq!(measured["events"], events);
        assert_eq!(measured["method"], "logistic");
    }

    let study = json_output(&["study", project, "HEAD", "73"])?;
    assert_eq!(study["eligible"], 4);
    assert_eq!(study["seed"], 73);
    for row in study["anomaly"].as_array().unwrap() {
        let path = row["path"].as_str().unwrap();
        assert!(matches!(path, "lib.rs" | "a.rs" | "b.rs" | "c.rs"));
    }
    let failure = run(&["experiment", files[0], "bad-seed"])?;
    assert_eq!(failure.status.code(), Some(1));
    assert!(failure.stdout.is_empty());
    assert!(String::from_utf8(failure.stderr)?.contains("Invalid experiment seed"));
    Ok(())
}
