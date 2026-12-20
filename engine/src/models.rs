//! Registry for explicitly imported, non-executable local model artifacts.
use crate::{
    dataset::{distances, Features, PastChanges, CANDIDATES, LOOKBACK},
    evolution::identity,
    graph::Graph,
    history::LocalHistory,
    learning::PortableArtifact,
    FileId, SnapshotId, Store,
};
use anyhow::{ensure, Context, Result};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

#[derive(Clone)]
pub struct Registry {
    database: PathBuf,
}

#[derive(Serialize)]
pub struct ModelCard {
    pub id: String,
    pub task: String,
    pub feature_schema: String,
    pub feature_order: Vec<String>,
    pub limitations: &'static str,
    pub split_policy: Option<String>,
    pub dataset_hash: String,
    pub split_hashes: [String; 3],
    pub seed: u64,
    pub held_out_mrr: f64,
    pub frequency_mrr: f64,
    pub active: bool,
}

#[derive(Serialize)]
pub struct Ranking {
    pub revision: String,
    pub snapshot: SnapshotId,
    pub anchor: String,
    pub model: Option<ModelCard>,
    pub eligible_candidates: usize,
    pub eligible_history_commits: usize,
    pub truncated: bool,
    pub candidates: Vec<RankedFile>,
}

#[derive(Serialize)]
pub struct RankedFile {
    pub file: FileId,
    pub path: String,
    pub score: f64,
    pub features: Features,
}

#[derive(Serialize)]
#[serde(untagged)]
pub enum Prediction {
    Available(Box<Ranking>),
    Unavailable { reason: &'static str },
}

#[derive(Deserialize)]
struct Report {
    artifact: PortableArtifact,
}

impl Registry {
    pub fn open(directory: &Path) -> Result<Self> {
        fs::create_dir_all(directory)?;
        let registry = Self {
            database: directory.join("models.sqlite"),
        };
        registry.connect()?.execute_batch(
            "CREATE TABLE IF NOT EXISTS models (
                id TEXT PRIMARY KEY,
                artifact TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0, 1))
             );
             CREATE UNIQUE INDEX IF NOT EXISTS one_active_model ON models(active) WHERE active=1;",
        )?;
        Ok(registry)
    }

    fn connect(&self) -> Result<Connection> {
        Ok(Connection::open(&self.database)?)
    }

    pub fn list(&self) -> Result<Vec<ModelCard>> {
        let c = self.connect()?;
        let mut q = c.prepare("SELECT id,artifact,active FROM models ORDER BY active DESC,id")?;
        let rows = q.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, bool>(2)?,
            ))
        })?;
        rows.map(|row| {
            let (id, json, active) = row?;
            let artifact = stored(&id, &json)?;
            card(&artifact, active)
        })
        .collect()
    }

    pub fn import(&self, artifact: &PortableArtifact) -> Result<ModelCard> {
        let new_card = card(artifact, false)?;
        let mut c = self.connect()?;
        let transaction = c.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let known: Option<bool> = transaction
            .query_row(
                "SELECT active FROM models WHERE id=?",
                [&artifact.checksum],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(active) = known {
            transaction.execute(
                "UPDATE models SET artifact=? WHERE id=?",
                params![serde_json::to_string(artifact)?, artifact.checksum],
            )?;
            transaction.commit()?;
            return Ok(ModelCard { active, ..new_card });
        }
        let size: usize = transaction.query_row("SELECT count(*) FROM models", [], |r| r.get(0))?;
        ensure!(size < 32, "Local model registry is full");
        transaction.execute(
            "INSERT INTO models(id,artifact) VALUES(?,?)",
            params![artifact.checksum, serde_json::to_string(artifact)?],
        )?;
        transaction.commit()?;
        Ok(new_card)
    }

    /// Never overwrite a file, including a report imported earlier.
    pub fn export(&self, id: &str, path: &Path) -> Result<()> {
        use std::io::Write;
        let json: String = self
            .connect()?
            .query_row("SELECT artifact FROM models WHERE id=?", [id], |r| r.get(0))
            .context("Local model is unavailable")?;
        let artifact = stored(id, &json)?;
        artifact.decode()?;
        let bytes = serde_json::to_vec(&serde_json::json!({"artifact":artifact}))?;
        let parent = path.parent().context("Missing output folder")?;
        ensure!(
            path.file_name()
                .is_some_and(|n| !n.to_string_lossy().contains(':')),
            "Invalid output name"
        );
        let mut temp = tempfile::NamedTempFile::new_in(parent)?;
        temp.write_all(&bytes)?;
        temp.as_file().sync_all()?;
        temp.persist_noclobber(path)
            .map_err(|_| anyhow::anyhow!("Choose a new writable file"))?;
        Ok(())
    }

    pub fn select(&self, id: Option<&str>) -> Result<()> {
        let mut c = self.connect()?;
        let tx = c.transaction_with_behavior(TransactionBehavior::Immediate)?;
        if let Some(id) = id {
            let artifact: String = tx
                .query_row("SELECT artifact FROM models WHERE id=?", [id], |r| r.get(0))
                .context("Local model is unavailable")?;
            stored(id, &artifact)?.decode()?;
            tx.execute("UPDATE models SET active=0 WHERE active=1", [])?;
            tx.execute("UPDATE models SET active=1 WHERE id=?", [id])?;
        } else {
            tx.execute("UPDATE models SET active=0 WHERE active=1", [])?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn remove(&self, id: &str) -> Result<()> {
        ensure!(
            self.connect()?
                .execute("DELETE FROM models WHERE id=?", [id])?
                == 1,
            "Local model is unavailable"
        );
        Ok(())
    }

    fn active(&self) -> Result<Option<PortableArtifact>> {
        let c = self.connect()?;
        let row: Option<(String, String)> = c
            .query_row("SELECT id,artifact FROM models WHERE active=1", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?;
        row.map(|(id, json)| stored(&id, &json)).transpose()
    }

    pub fn rank(
        &self,
        store: &Store,
        snapshot: SnapshotId,
        anchor: &str,
        limit: usize,
    ) -> Result<Prediction> {
        ensure!(
            (1..=100).contains(&limit) && anchor.len() <= 4096,
            "Invalid prediction scope or limit"
        );
        let unavailable = |reason| Ok(Prediction::Unavailable { reason });
        if store.remote().is_some() {
            return unavailable(
                "GitHub archives lack commit history. Index a revision in a local Git folder",
            );
        }
        let artifact = self.active()?;
        let model = artifact
            .as_ref()
            .map(PortableArtifact::decode)
            .transpose()?;
        let mut c = store.connect()?;
        let tx = c.transaction()?;
        let meta = identity(&tx, snapshot.clone())?;
        let Some(revision) = meta.revision else {
            return unavailable(
                "Select a historical snapshot to pin source and history to the same commit",
            );
        };
        if let Some(model) = &model {
            if meta.adapters != model.adapters
                || meta.resolver != model.resolver
                || serde_json::to_string(&meta.config)? != serde_json::to_string(&model.config)?
            {
                return unavailable(
                    "Snapshot producer versions or scan settings differ from model training",
                );
            }
        }
        if meta.coverage.truncated {
            return unavailable("Snapshot indexing was truncated");
        }
        let analysis = store.read_analysis(&tx, snapshot.clone())?;
        drop(tx);
        let eligible: Vec<_> = analysis
            .nodes
            .values()
            .filter(|n| n.language == "Rust")
            .collect();
        let Some(provider) = eligible.iter().find(|node| node.path == anchor) else {
            return unavailable("The anchor must be an indexed Rust file");
        };
        if !(2..=CANDIDATES + 1).contains(&eligible.len()) {
            return unavailable(
                "Prediction needs one to 500 eligible Rust candidates beside the anchor",
            );
        }
        let git = LocalHistory::open(&store.root)?.context("Local Git history is unavailable")?;
        let history = git.feature_window(&revision, LOOKBACK)?;
        let prior = PastChanges::new(history.commits.iter().filter(|c| c.excluded.is_none()));
        if prior.len() == 0 {
            return unavailable("No eligible prior commits at the selected cutoff");
        }
        let graph = Graph::imports(analysis.nodes.keys().copied(), &analysis.sites);
        let distance = distances(&graph, provider.id);
        let mut candidates: Vec<_> = eligible
            .into_iter()
            .filter(|node| node.path != anchor)
            .map(|node| {
                let (prior_churn, prior_changes, prior_pair_support) =
                    prior.measure(anchor, &node.path);
                let features = Features {
                    physical_lines: node.metrics.physical,
                    complexity: node.metrics.complexity,
                    fan_in: node.fan_in,
                    reverse_import_distance: distance.get(&node.id).copied(),
                    prior_churn,
                    prior_changes,
                    prior_pair_support,
                };
                RankedFile {
                    file: FileId(node.id),
                    path: node.path.clone(),
                    score: model
                        .as_ref()
                        .map_or(prior_changes as f64, |model| model.score(&features)),
                    features,
                }
            })
            .collect();
        let eligible_candidates = candidates.len();
        candidates.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.path.cmp(&b.path)));
        candidates.truncate(limit);
        Ok(Prediction::Available(Box::new(Ranking {
            revision,
            snapshot,
            anchor: anchor.into(),
            model: artifact.as_ref().map(|a| card(a, true)).transpose()?,
            eligible_candidates,
            eligible_history_commits: prior.len(),
            truncated: candidates.len() < eligible_candidates,
            candidates,
        })))
    }
}

pub fn read_report(path: &Path) -> Result<PortableArtifact> {
    const MAX_REPORT: u64 = 128 * 1024;
    let mut bytes = Vec::new();
    let file = fs::File::open(path).context("Experiment report unavailable")?;
    let metadata = file.metadata()?;
    ensure!(
        metadata.is_file() && metadata.len() <= MAX_REPORT,
        "Unsupported experiment report size"
    );
    file.take(MAX_REPORT + 1).read_to_end(&mut bytes)?;
    ensure!(
        bytes.len() as u64 <= MAX_REPORT,
        "Experiment report exceeds size limit"
    );
    let report: Report = serde_json::from_slice(&bytes)?;
    report.artifact.decode()?;
    Ok(report.artifact)
}

fn stored(id: &str, json: &str) -> Result<PortableArtifact> {
    ensure!(json.len() <= 128 * 1024, "Stored model exceeds size limit");
    let artifact: PortableArtifact = serde_json::from_str(json)?;
    ensure!(artifact.checksum == id, "Stored model identity mismatch");
    Ok(artifact)
}

fn card(artifact: &PortableArtifact, active: bool) -> Result<ModelCard> {
    let model = artifact.decode()?;
    Ok(ModelCard {
        id: artifact.checksum.clone(),
        task: model.task,
        feature_schema: model.feature_schema,
        feature_order: model.features,
        limitations: crate::learning::LIMITATIONS,
        split_policy: model.manifest.map(|m| m.policy),
        dataset_hash: model.dataset_hash,
        split_hashes: model.split_hashes,
        seed: model.seed,
        held_out_mrr: model.held_out_mrr,
        frequency_mrr: model.frequency_mrr,
        active,
    })
}
