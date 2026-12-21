use crate::{
    analysis::{Analysis, Node, METRIC_VERSION},
    impact::Step,
    resolver::RULE,
    Config, FileId, Metrics, RepoId, Report, SnapshotId, Store, Symbol,
};
use anyhow::{ensure, Context, Result};
use rusqlite::Connection;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct Comparison {
    pub schema: u32,
    pub repo: RepoId,
    pub base: SnapshotIdentity,
    pub head: SnapshotIdentity,
    pub comparable: bool,
    pub coverage_limited: bool,
    pub cautions: Vec<&'static str>,
    pub changes: Option<Changes>,
}

#[derive(Serialize)]
pub struct SnapshotIdentity {
    pub snapshot: SnapshotId,
    pub revision: Option<String>,
    pub adapters: String,
    pub resolver: String,
    pub definitions: String,
    pub config: Config,
    pub coverage: Report,
    pub unresolved: Option<usize>,
}

#[derive(Serialize)]
pub struct Changes {
    pub modules: Limited<ModuleChange>,
    pub files: Difference<FileEvidence>,
    pub symbols: Difference<Declaration>,
    pub relationships: Difference<Step>,
    pub cycles: Difference<CycleEvidence>,
    pub metrics: Limited<MetricChange>,
    pub rename_candidates: Limited<RenameCandidate>,
}

#[derive(Default, Serialize)]
pub struct ModuleChange {
    pub module: String,
    pub added: usize,
    pub removed: usize,
    pub modified: usize,
}

#[derive(Serialize)]
pub struct Difference<T> {
    pub added: Limited<T>,
    pub removed: Limited<T>,
}

#[derive(Serialize)]
pub struct Limited<T> {
    pub total: usize,
    pub truncated: bool,
    pub items: Vec<T>,
}

#[derive(Clone, Serialize)]
pub struct FileEvidence {
    pub file: FileId,
    pub path: String,
    pub hash: String,
}

#[derive(Serialize)]
pub struct Declaration {
    pub file: FileEvidence,
    pub symbol: Symbol,
}

#[derive(Serialize)]
pub struct CycleEvidence {
    pub members: Vec<String>,
    pub evidence: Limited<Step>,
}

#[derive(Serialize)]
pub struct RenameCandidate {
    pub before: FileEvidence,
    pub after: FileEvidence,
    pub confidence: &'static str,
}

#[derive(Serialize)]
pub struct MetricChange {
    pub before: FileEvidence,
    pub after: FileEvidence,
    pub base: Metrics,
    pub head: Metrics,
    pub delta: MetricDelta,
}

#[derive(Serialize)]
pub struct MetricDelta {
    pub physical: i64,
    pub code: Option<i64>,
    pub comment: Option<i64>,
    pub blank: i64,
    pub complexity: Option<i64>,
    pub fan_in: Option<i64>,
    pub fan_out: Option<i64>,
}

impl Store {
    pub fn historical_snapshots(&self) -> Result<Vec<SnapshotIdentity>> {
        let c = self.connect()?;
        let mut q = c.prepare("SELECT id FROM snapshots WHERE revision IS NOT NULL AND report IS NOT NULL ORDER BY id DESC LIMIT 8")?;
        let ids = q.query_map([], |r| Ok(SnapshotId(r.get(0)?)))?;
        ids.map(|id| identity(&c, id?)).collect()
    }

    pub fn compare(&self, base: SnapshotId, head: SnapshotId, limit: usize) -> Result<Comparison> {
        ensure!((1..=200).contains(&limit), "Comparison limit must be 1–200");
        let mut connection = self.connect()?;
        let tx = connection.transaction()?;
        let mut base = identity(&tx, base)?;
        let mut head = identity(&tx, head)?;
        let mut cautions = Vec::new();
        let settings_match =
            serde_json::to_string(&base.config)? == serde_json::to_string(&head.config)?;
        let compatible_versions = base.adapters == head.adapters
            && base.resolver == RULE
            && head.resolver == RULE
            && base.definitions == METRIC_VERSION
            && head.definitions == METRIC_VERSION;
        if !compatible_versions {
            cautions.push("Snapshot producer versions differ or are unsupported");
        }
        if !settings_match || base.revision.is_some() != head.revision.is_some() {
            cautions.push("Snapshot selection policies or scan settings differ");
        }
        let comparable = cautions.is_empty();
        let limited = [&base, &head].iter().any(|side| partial(&side.coverage));
        let mut coverage_limited = limited;
        let changes = if comparable {
            let old = self.read_analysis(&tx, base.snapshot.clone())?;
            let new = self.read_analysis(&tx, head.snapshot.clone())?;
            base.unresolved = Some(old.unresolved);
            head.unresolved = Some(new.unresolved);
            coverage_limited |= old.unresolved > 0 || new.unresolved > 0;
            Some(changes(&tx, &old, &new, limit, limited)?)
        } else {
            None
        };
        if coverage_limited {
            cautions.push("Results describe indexed evidence. Missing coverage can hide files, symbols, relationships or cycles");
        }
        Ok(Comparison {
            schema: 3,
            repo: self.repo.clone(),
            base,
            head,
            comparable,
            coverage_limited,
            cautions,
            changes,
        })
    }
}

pub(crate) fn identity(c: &Connection, snapshot: SnapshotId) -> Result<SnapshotIdentity> {
    let (revision, adapters, resolver, definitions, config, coverage): (
        Option<String>,
        String,
        String,
        String,
        String,
        String,
    ) = c
        .query_row(
            "SELECT revision,grammar,COALESCE(version,''),definitions,config,report FROM snapshots
            LEFT JOIN structures ON id=snapshot WHERE id=? AND report IS NOT NULL",
            [snapshot.0],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .context("Comparison snapshot expired or belongs to another project")?;
    Ok(SnapshotIdentity {
        snapshot,
        revision,
        adapters,
        resolver,
        definitions,
        config: serde_json::from_str(&config)?,
        coverage: serde_json::from_str(&coverage)?,
        unresolved: None,
    })
}

pub(crate) fn partial(coverage: &Report) -> bool {
    coverage.truncated
        || coverage.failed > 0
        || coverage
            .languages
            .iter()
            .any(|(language, l)| language != "Rust" || l.syntax_errors > 0)
        || coverage
            .skipped
            .keys()
            .any(|reason| !matches!(reason.as_str(), "ignored" | "unsupported"))
}

fn file(node: &Node) -> FileEvidence {
    FileEvidence {
        file: FileId(node.id),
        path: node.path.clone(),
        hash: node.hash.clone(),
    }
}

fn step(a: &Analysis, site: &crate::resolver::Site) -> Step {
    let node = &a.nodes[&site.source];
    Step {
        path: node.path.clone(),
        target: a.nodes[&site.target.expect("resolved edge")].path.clone(),
        hash: node.hash.clone(),
        site: site.clone(),
    }
}

fn edges(a: &Analysis) -> BTreeMap<(&str, &str, u8), Step> {
    let mut map = BTreeMap::new();
    for site in a.sites.iter().filter(|site| site.status == "resolved") {
        if let Some(provider) = site.target {
            map.entry((
                a.nodes[&site.source].path.as_str(),
                a.nodes[&provider].path.as_str(),
                site.kind as u8,
            ))
            .or_insert_with(|| step(a, site));
        }
    }
    map
}

fn cycles(a: &Analysis, limit: usize) -> BTreeMap<Vec<String>, CycleEvidence> {
    a.findings
        .iter()
        .filter(|f| f.rule == "imports.cycle.v1")
        .map(|finding| {
            let mut members: Vec<_> = finding
                .members
                .iter()
                .map(|id| a.nodes[id].path.clone())
                .collect();
            members.sort();
            let evidence = limited(
                finding
                    .evidence
                    .iter()
                    .map(|id| step(a, &a.sites[*id as usize - 1])),
                limit,
            );
            (members.clone(), CycleEvidence { members, evidence })
        })
        .collect()
}

type SymbolKey = (String, String, String, usize);
fn symbols(c: &Connection, a: &Analysis) -> Result<BTreeMap<SymbolKey, Declaration>> {
    let mut result = BTreeMap::new();
    let mut counts = BTreeMap::new();
    let mut q = c.prepare(
        "SELECT h.file,h.symbol FROM hits h JOIN files f ON f.id=h.file
        WHERE f.snapshot=? AND h.symbol IS NOT NULL ORDER BY h.file,h.id",
    )?;
    let mut rows = q.query([a.snapshot.0])?;
    while let Some(row) = rows.next()? {
        let node = &a.nodes[&row.get::<_, i64>(0)?];
        let symbol: Symbol = serde_json::from_str(&row.get::<_, String>(1)?)?;
        let key = (
            node.path.clone(),
            symbol.kind.clone(),
            symbol.qualified.clone(),
        );
        let ordinal = counts.entry(key.clone()).or_insert(0);
        result.insert(
            (key.0, key.1, key.2, *ordinal),
            Declaration {
                file: file(node),
                symbol,
            },
        );
        *ordinal += 1;
    }
    Ok(result)
}

fn limited<T>(iter: impl IntoIterator<Item = T>, limit: usize) -> Limited<T> {
    let mut items = Vec::new();
    let mut total = 0;
    for item in iter {
        total += 1;
        if items.len() < limit {
            items.push(item);
        }
    }
    Limited {
        total,
        truncated: total > items.len(),
        items,
    }
}

fn difference<K: Ord, T>(
    mut base: BTreeMap<K, T>,
    mut head: BTreeMap<K, T>,
    limit: usize,
) -> Difference<T> {
    head.retain(|key, _| base.remove(key).is_none());
    Difference {
        added: limited(head.into_values(), limit),
        removed: limited(base.into_values(), limit),
    }
}

fn by_hash<T>(
    iter: impl Iterator<Item = T>,
    hash: impl Fn(&T) -> &str,
) -> BTreeMap<String, Vec<T>> {
    let mut result = BTreeMap::<_, Vec<_>>::new();
    for item in iter {
        result.entry(hash(&item).to_owned()).or_default().push(item);
    }
    result
}

fn changes(
    c: &Connection,
    base: &Analysis,
    head: &Analysis,
    limit: usize,
    partial: bool,
) -> Result<Changes> {
    let old: BTreeMap<_, _> = base.nodes.values().map(|n| (n.path.as_str(), n)).collect();
    let new: BTreeMap<_, _> = head.nodes.values().map(|n| (n.path.as_str(), n)).collect();
    let removed = by_hash(
        old.iter()
            .filter(|(path, _)| !new.contains_key(*path))
            .map(|(_, n)| file(n)),
        |f| &f.hash,
    );
    let added = by_hash(
        new.iter()
            .filter(|(path, _)| !old.contains_key(*path))
            .map(|(_, n)| file(n)),
        |f| &f.hash,
    );
    let rename_candidates = limited(
        removed.into_iter().filter_map(|(hash, from)| {
            match (from.as_slice(), added.get(&hash).map(Vec::as_slice)) {
                ([before], Some([after])) => Some(RenameCandidate {
                    before: before.clone(),
                    after: after.clone(),
                    confidence: "possible exact-content move",
                }),
                _ => None,
            }
        }),
        limit,
    );
    let metrics = limited(
        old.iter().filter_map(|(path, a)| {
            let b = new.get(path)?;
            let diff = |a: usize, b: usize| b as i64 - a as i64;
            let delta = |a: Option<usize>, b: Option<usize>| a.zip(b).map(|(a, b)| diff(a, b));
            let coupled = |a, b| if partial { None } else { delta(a, b) };
            let (m, n) = (&a.metrics, &b.metrics);
            let changes = MetricDelta {
                physical: diff(m.physical, n.physical),
                code: delta(m.code, n.code),
                comment: delta(m.comment, n.comment),
                blank: diff(m.blank, n.blank),
                complexity: delta(m.complexity, n.complexity),
                fan_in: coupled(a.fan_in, b.fan_in),
                fan_out: coupled(a.fan_out, b.fan_out),
            };
            (a.hash != b.hash
                || changes.fan_in.is_some_and(|v| v != 0)
                || changes.fan_out.is_some_and(|v| v != 0))
            .then(|| MetricChange {
                before: file(a),
                after: file(b),
                base: m.clone(),
                head: n.clone(),
                delta: changes,
            })
        }),
        limit,
    );
    // Count the complete indexed scope before taking the display limit.
    let mut modules = BTreeMap::<&str, ModuleChange>::new();
    for (path, node) in &old {
        let tally = modules.entry(&node.package).or_default();
        match new.get(path) {
            None => tally.removed += 1,
            Some(other) if node.hash != other.hash => tally.modified += 1,
            Some(_) => {}
        }
    }
    for (path, node) in &new {
        if !old.contains_key(path) {
            modules.entry(&node.package).or_default().added += 1;
        }
    }
    let modules = limited(
        modules.into_iter().filter_map(|(name, mut count)| {
            count.module = name.into();
            (count.added + count.removed + count.modified > 0).then_some(count)
        }),
        limit,
    );
    Ok(Changes {
        modules,
        files: difference(
            old.into_iter().map(|(path, n)| (path, file(n))).collect(),
            new.into_iter().map(|(path, n)| (path, file(n))).collect(),
            limit,
        ),
        symbols: difference(symbols(c, base)?, symbols(c, head)?, limit),
        relationships: difference(edges(base), edges(head), limit),
        cycles: difference(cycles(base, limit), cycles(head, limit), limit),
        metrics,
        rename_candidates,
    })
}
