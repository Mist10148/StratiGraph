//! Bounded metric rankings and retained revision measurements.
use crate::{evolution::identity, FileId, Metrics, SnapshotId, Store};
use anyhow::{ensure, Result};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, path::Path};

#[derive(Default, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Sort {
    #[default]
    Physical,
    Complexity,
}

#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Filter {
    pub scope: String,
    pub language: Option<String>,
    pub file: Option<String>,
    pub sort: Sort,
    pub page: usize,
}

#[derive(Serialize)]
pub struct Row {
    pub file: FileId,
    pub path: String,
    pub metrics: Metrics,
}

#[derive(Default, Serialize)]
pub struct Totals {
    pub files: usize,
    pub physical: usize,
    pub complexity: usize,
    pub files_with_complexity: usize,
}

#[derive(Serialize)]
pub struct Point {
    pub snapshot: SnapshotId,
    pub revision: String,
    pub totals: Option<Totals>,
    pub evidence: Option<Row>,
    pub status: &'static str,
}

#[derive(Serialize)]
pub struct Dashboard {
    pub snapshot: SnapshotId,
    pub definitions: String,
    pub coverage: crate::Report,
    pub totals: Totals,
    pub languages: BTreeMap<&'static str, usize>,
    pub rows: Vec<Row>,
    pub chart: Vec<Row>,
    pub trend: Vec<Point>,
    pub page_size: usize,
}

impl Store {
    pub fn metrics(&self, snapshot: SnapshotId, filter: Filter) -> Result<Dashboard> {
        ensure!(
            filter.page <= 2000
                && filter.scope.len() <= 512
                && filter.file.as_ref().is_none_or(|p| p.len() <= 4096),
            "Metrics filter exceeds limits"
        );
        let c = self.connect()?;
        let tx = c.unchecked_transaction()?;
        let active = identity(&tx, snapshot.clone())?;
        ensure!(
            active.definitions == crate::analysis::METRIC_VERSION,
            "Metrics producer is incompatible"
        );
        ensure!(
            filter.language.as_ref().is_none_or(|name| {
                name == "Unknown" || crate::adapters::REGISTRY.iter().any(|a| a.language == name)
            }),
            "Unknown metrics language"
        );
        let scope = filter.scope.trim().trim_end_matches('/');
        let mut rows = measurements(&tx, &snapshot, scope, None)?;
        let mut languages = BTreeMap::new();
        for row in &rows {
            *languages.entry(row_language(row)).or_insert(0) += 1;
        }
        let matches_language = |row: &Row| {
            filter
                .language
                .as_ref()
                .is_none_or(|name| name == row_language(row))
        };
        rows.retain(matches_language);
        let totals = tally(&rows);
        rows.sort_unstable_by(|a, b| {
            let rank = |row: &Row| match filter.sort {
                Sort::Physical => Some(row.metrics.physical),
                Sort::Complexity => row.metrics.complexity,
            };
            rank(b).cmp(&rank(a)).then(a.path.cmp(&b.path))
        });
        let chart = rows
            .iter()
            .filter(|row| row.metrics.physical > 0)
            .take(24)
            .map(|row| Row {
                file: row.file.clone(),
                path: row.path.clone(),
                metrics: row.metrics.clone(),
            })
            .collect();
        let rows = rows.into_iter().skip(filter.page * 25).take(25).collect();
        let mut trend = Vec::new();
        let mut q = tx.prepare(
            "SELECT id FROM (SELECT id FROM snapshots WHERE revision IS NOT NULL AND report IS NOT NULL
                ORDER BY id DESC LIMIT 8) ORDER BY id",
        )?;
        let config = serde_json::to_vec(&active.config)?;
        for id in q.query_map([], |row| Ok(SnapshotId(row.get(0)?)))? {
            let id = id?;
            let side = identity(&tx, id.clone())?;
            let compatible = side.definitions == active.definitions
                && side.adapters == active.adapters
                && side.resolver == active.resolver
                && serde_json::to_vec(&side.config)? == config;
            let (totals, evidence, status) = if compatible {
                let mut rows = measurements(&tx, &id, scope, filter.file.as_deref())?;
                rows.retain(matches_language);
                if rows.is_empty() {
                    (None, None, "No indexed evidence for this scope")
                } else {
                    let total = tally(&rows);
                    let partial = crate::evolution::partial(&side.coverage);
                    let evidence = filter.file.as_ref().and_then(|_| rows.into_iter().next());
                    (
                        Some(total),
                        evidence,
                        if partial {
                            "Limited index coverage"
                        } else {
                            "Indexed coverage"
                        },
                    )
                }
            } else {
                (None, None, "Incompatible producer or scan settings")
            };
            trend.push(Point {
                snapshot: id,
                revision: side.revision.expect("selected revision"),
                totals,
                evidence,
                status,
            });
        }
        Ok(Dashboard {
            snapshot,
            definitions: active.definitions,
            coverage: active.coverage,
            totals,
            languages,
            rows,
            chart,
            trend,
            page_size: 25,
        })
    }
}

fn row_language(row: &Row) -> &'static str {
    crate::adapters::detect(Path::new(&row.path)).map_or("Unknown", |adapter| adapter.language)
}

fn measurements(
    c: &Connection,
    snapshot: &SnapshotId,
    scope: &str,
    file: Option<&str>,
) -> Result<Vec<Row>> {
    let mut q = c.prepare(
        "SELECT f.id,f.path,m.metrics FROM files f JOIN measurements m ON m.file=f.id AND m.snapshot=f.snapshot
         WHERE f.snapshot=?1 AND (?2='' OR f.path=?2 OR instr(f.path,?2||'/')=1)
           AND (?3 IS NULL OR f.path=?3) ORDER BY f.path",
    )?;
    let mut rows = q.query(params![snapshot.0, scope, file])?;
    let mut values = Vec::new();
    while let Some(row) = rows.next()? {
        values.push(Row {
            file: FileId(row.get(0)?),
            path: row.get(1)?,
            metrics: serde_json::from_str(&row.get::<_, String>(2)?)?,
        });
    }
    Ok(values)
}

fn tally(rows: &[Row]) -> Totals {
    let mut total = Totals {
        files: rows.len(),
        ..Default::default()
    };
    for row in rows {
        total.physical += row.metrics.physical;
        if let Some(value) = row.metrics.complexity {
            total.complexity += value;
            total.files_with_complexity += 1;
        }
    }
    total
}
