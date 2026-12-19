use crate::similarity;
use crate::{
    graph::Graph,
    resolver::{Site, RULE},
    Metrics, RepoId, Report, SnapshotId, Store,
};
use anyhow::{ensure, Context, Result};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::collections::BTreeMap;
pub(crate) const METRIC_VERSION: &str = "rust.metrics.v1";
#[derive(Serialize)]
pub struct Node {
    pub id: i64,
    pub path: String,
    pub package: String,
    pub hash: String,
    pub errors: bool,
    pub metrics: Metrics,
    pub language: String,
    pub fan_in: Option<usize>,
    pub fan_out: Option<usize>,
}
#[derive(Serialize)]
pub struct Finding {
    pub id: String,
    pub rule: &'static str,
    pub status: &'static str,
    pub severity: &'static str,
    pub scope: String,
    pub members: Vec<i64>,
    pub evidence: Vec<i64>,
    pub summary: String,
    pub recommendation: &'static str,
    pub suppression: Option<String>,
    pub similarity: Option<similarity::Pair>,
}
#[derive(Serialize)]
pub struct Analysis {
    pub schema: u32,
    pub repo: RepoId,
    pub snapshot: SnapshotId,
    pub coverage: Report,
    pub grammar: String,
    pub resolver: String,
    pub projection: &'static str,
    pub definitions: &'static str,
    pub limitations: &'static str,
    pub unresolved: usize,
    pub similarity_available: bool,
    pub nodes: BTreeMap<i64, Node>,
    pub sites: Vec<Site>,
    pub findings: Vec<Finding>,
}
impl Store {
    pub fn analyze(&self, snapshot: SnapshotId) -> Result<Analysis> {
        let mut c = self.connect()?;
        let tx = c.transaction()?;
        self.read_analysis(&tx, snapshot)
    }
    pub(crate) fn read_analysis(
        &self,
        tx: &rusqlite::Connection,
        snapshot: SnapshotId,
    ) -> Result<Analysis> {
        let (coverage,grammar,resolver):(String,String,String)=tx.query_row("SELECT report,grammar,version FROM snapshots JOIN structures ON id=snapshot WHERE id=?",[snapshot.0],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).context("Snapshot expired or predates structural analysis. Rescan.")?;
        ensure!(resolver == RULE, "Unsupported resolver. Rescan.");
        let mut nodes = BTreeMap::new();
        let mut q=tx.prepare("SELECT id,path,hash,metrics,errors FROM files JOIN measurements ON id=file AND files.snapshot=measurements.snapshot WHERE files.snapshot=? ORDER BY id")?;
        let mut rows = q.query([snapshot.0])?;
        while let Some(r) = rows.next()? {
            let id = r.get(0)?;
            let path: String = r.get(1)?;
            let package = path
                .split_once("src/")
                .filter(|(p, _)| p.is_empty() || p.ends_with('/'))
                .map(|(p, _)| p.trim_end_matches('/'))
                .filter(|p| !p.is_empty())
                .unwrap_or(".")
                .to_owned();
            nodes.insert(
                id,
                Node {
                    id,
                    language: crate::adapters::detect(std::path::Path::new(&path))
                        .context("Unknown adapter")?
                        .language
                        .into(),
                    path,
                    package,
                    hash: r.get(2)?,
                    metrics: serde_json::from_str(&r.get::<_, String>(3)?)?,
                    errors: r.get(4)?,
                    fan_in: None,
                    fan_out: None,
                },
            );
        }
        let mut q = tx.prepare("SELECT evidence FROM sites WHERE snapshot=? ORDER BY id")?;
        let mut sites: Vec<Site> = vec![];
        for row in q.query_map([snapshot.0], |r| r.get::<_, String>(0))? {
            sites.push(serde_json::from_str(&row?)?)
        }
        let graph = Graph::imports(nodes.keys().copied(), &sites);
        for n in nodes.values_mut() {
            if n.language == "Rust" && !n.errors {
                n.fan_in = Some(graph.incoming[&n.id].len());
                n.fan_out = Some(graph.outgoing[&n.id].len())
            }
        }
        let mut findings = vec![];
        for cycle in graph.cycles() {
            let first = cycle.members[0];
            findings.push(Finding {
                id: format!("cycle-{first}"),
                scope: nodes[&first].path.clone(),
                rule: "imports.cycle.v1",
                severity: "medium",
                status: "derived",
                summary: if cycle.members.len() == 1 {
                    "Import cycle · self-loop".into()
                } else {
                    format!("Import cycle · {} files", cycle.members.len())
                },
                recommendation:
                    "Review the import path and consider separating shared declarations.",
                members: cycle.members,
                evidence: cycle.evidence,
                suppression: None,
                similarity: None,
            });
        }
        let stored: Option<String> = tx
            .query_row(
                "SELECT pairs FROM similarity WHERE snapshot=?",
                [snapshot.0],
                |r| r.get(0),
            )
            .optional()?;
        let similarity_available = stored.is_some();
        if let Some(raw) = stored {
            for pair in serde_json::from_str::<Vec<similarity::Pair>>(&raw)? {
                findings.push(Finding{id:format!("pair-{}-{}",pair.left,pair.right),scope:nodes[&pair.left].path.clone(),members:vec![pair.left,pair.right],evidence:vec![],rule:similarity::RULE,status:"inferred",severity:"low",summary:format!("Similar Rust files · Jaccard {}/{} ({:.3})",pair.intersection,pair.union,pair.score),recommendation:"Compare both files before drawing conclusions. Five-token shingles, review threshold 0.80.",suppression:None,similarity:Some(pair)});
            }
        }
        let mut unresolved = 0;
        for s in sites.iter().filter(|s| s.target.is_none()) {
            unresolved += 1;
            findings.push(Finding {
                id: format!("site-{}", s.id),
                scope: nodes[&s.source].path.clone(),
                rule: if s.rule == RULE {
                    "rust.unresolved.v1"
                } else {
                    "syntax.unresolved.v1"
                },
                severity: "informational",
                status: "unresolved",
                summary: s.reason.clone(),
                recommendation: "Inspect this site manually before relying on the graph.",
                members: vec![s.source],
                evidence: vec![s.id],
                similarity: None,
                suppression: None,
            });
        }
        let mut q = tx.prepare("SELECT finding,reason FROM suppressions WHERE snapshot=?")?;
        let mut reasons = q
            .query_map([snapshot.0], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<BTreeMap<_, _>>>()?;
        for f in &mut findings {
            if reasons.is_empty() {
                break;
            }
            f.suppression = reasons
                .remove(&f.id)
                .or_else(|| reasons.remove(&scope_key(f, &nodes, &sites, &grammar)))
        }
        Ok(Analysis{schema:2,repo:self.repo.clone(),snapshot,coverage:serde_json::from_str(&coverage)?,grammar,resolver,projection:"file.imports.v1 · distinct resolved consumer → provider",definitions:"rust.metrics.v1 · physical LF lines, code before comments, whitespace blank, complexity 1 + if/while/for/match arms per file",limitations:"Python, JavaScript and TypeScript are syntax-only. Rust static subset only. Direct sibling modules, simple free functions. No macro expansion, cfg evaluation, external resolution, trait dispatch or runtime guarantees. Up to eight candidates. Packages estimated by src directory.",nodes,sites,findings,unresolved,similarity_available})
    }
    pub(crate) fn reconcile(&self, tx: &rusqlite::Connection, id: i64) -> Result<()> {
        let mut q=tx.prepare("SELECT finding,scope,reason FROM suppressions JOIN snapshots ON snapshots.id=snapshot WHERE snapshot<>? AND revision IS NULL AND finding LIKE 'stable-%'")?;
        let mut prior = q
            .query_map([id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    (r.get::<_, String>(1)?, r.get::<_, String>(2)?),
                ))
            })?
            .collect::<rusqlite::Result<BTreeMap<_, _>>>()?;
        if prior.is_empty() {
            return Ok(());
        }
        let a = self.read_analysis(tx, SnapshotId(id))?;
        for f in &a.findings {
            let key = scope_key(f, &a.nodes, &a.sites, &a.grammar);
            if let Some((path, reason)) = prior.remove(&key) {
                if f.scope == path {
                    tx.execute(
                        "INSERT INTO suppressions VALUES(?,?,?,?)",
                        params![id, key, path, reason],
                    )?;
                }
            }
        }
        Ok(())
    }
    pub fn suppress(
        &self,
        snapshot: SnapshotId,
        id: &str,
        scope: &str,
        reason: Option<&str>,
    ) -> Result<()> {
        ensure!(id.len() <= 64 && scope.len() <= 32768, "Invalid finding");
        let a = self.analyze(snapshot.clone())?;
        let f = a
            .findings
            .iter()
            .find(|f| f.id == id && f.scope == scope)
            .context("Finding or scope expired")?;
        let key = scope_key(f, &a.nodes, &a.sites, &a.grammar);
        let c = self.connect()?;
        if let Some(text) = reason {
            let text = text.trim();
            ensure!(
                !text.is_empty() && text.len() <= 512,
                "Supply a reason up to 512 bytes"
            );
            c.execute(
                "INSERT OR REPLACE INTO suppressions VALUES(?,?,?,?)",
                params![snapshot.0, key, scope, text],
            )?;
        } else {
            ensure!(
                c.execute(
                    "DELETE FROM suppressions WHERE snapshot=? AND finding IN (?,?) AND scope=?",
                    params![snapshot.0, id, key, scope]
                )? == 1,
                "Suppression expired"
            )
        }
        Ok(())
    }
}

// A snapshot-local row ID is never sufficient evidence for carrying a decision forward.
fn scope_key(f: &Finding, nodes: &BTreeMap<i64, Node>, sites: &[Site], grammar: &str) -> String {
    let mut h = blake3::Hasher::new();
    let mut add = |s: &str| {
        h.update(&(s.len() as u64).to_le_bytes());
        h.update(s.as_bytes());
    };
    for s in [f.rule, RULE, grammar, &f.scope, &f.summary] {
        add(s)
    }
    for member in &f.members {
        let n = &nodes[member];
        add(&n.path);
        add(&n.hash)
    }
    for id in &f.evidence {
        let site = &sites[*id as usize - 1];
        add(&nodes[&site.source].path);
        add(&site.rule);
        add(&site.reason);
        add(&site.span.start.to_string());
        add(&site.span.end.to_string());
        for candidate in &site.candidates {
            let n = &nodes[&candidate.file];
            add(&n.path);
            add(&n.hash);
            add(&candidate.symbol);
            add(&candidate.span.start.to_string())
        }
    }
    format!("stable-{}", h.finalize().to_hex())
}

#[test]
fn suppression_key_includes_rule_version() {
    let mut f = Finding {
        id: "example".into(),
        rule: "rule.v1",
        status: "derived",
        severity: "medium",
        scope: "a.rs".into(),
        members: vec![],
        evidence: vec![],
        summary: "unchanged".into(),
        recommendation: "Review",
        suppression: None,
        similarity: None,
    };
    let key = |f: &Finding| scope_key(f, &BTreeMap::new(), &[], "grammar");
    let before = key(&f);
    f.rule = "rule.v2";
    assert_ne!(before, key(&f));
}
