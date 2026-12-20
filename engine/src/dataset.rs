//! Offline co-change examples built from first-parent Git events.
use crate::{graph::Graph, history::LocalHistory, scan, Config, Report};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    path::Path,
};

pub const SCHEMA: &str = "co_change.pair.v1";
pub(crate) const LOOKBACK: usize = 20;
pub(crate) const CANDIDATES: usize = 500;
const MAX_ROWS: usize = 250_000;
const MAX_DEPTH: usize = 12;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Source {
    pub url: String,
    pub lineage: String,
    pub license: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Dataset {
    pub schema: String,
    pub source: Source,
    pub anchor_revision: String,
    pub window: usize,
    pub shallow: bool,
    pub config: Config,
    pub adapters: String,
    pub resolver: String,
    pub history_policy: String,
    pub exclusions: BTreeMap<String, usize>,
    pub timeline: Vec<CommitBoundary>,
    pub events: Vec<Event>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CommitBoundary {
    pub id: String,
    pub parent: Option<String>,
    pub excluded: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SplitManifest {
    pub policy: String,
    pub dataset_hash: String,
    pub train: Fold,
    pub validation: Fold,
    pub test: Fold,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fold {
    pub events: Vec<String>,
    pub hash: String,
    pub positive: usize,
    pub negative: usize,
}

#[derive(Debug, Serialize)]
pub struct TransferManifest {
    pub policy: &'static str,
    pub train: Vec<TransferFold>,
    pub validation: Vec<TransferFold>,
    pub test: Vec<TransferFold>,
}

#[derive(Debug, Serialize)]
pub struct TransferFold {
    pub lineage: String,
    pub dataset_hash: String,
    pub fold: Fold,
}

/// Reserve complete lineages for transfer validation and testing. Repeated
/// lineages stay together. A commit appearing in two inputs is rejected so
/// mirrors or mislabeled forks cannot silently inflate the experiment.
pub fn transfer_split(
    datasets: &[Dataset],
    validation: &str,
    test: &str,
) -> Result<TransferManifest> {
    ensure!(
        validation != test,
        "Transfer validation and test lineages overlap"
    );
    let mut manifest = TransferManifest {
        policy: "repository-lineage.transfer.v1",
        train: Vec::new(),
        validation: Vec::new(),
        test: Vec::new(),
    };
    let mut commits = BTreeSet::new();
    for dataset in datasets {
        dataset.validate()?;
        ensure!(
            !dataset.events.is_empty(),
            "Transfer input has no eligible events"
        );
        ensure!(
            dataset
                .timeline
                .iter()
                .all(|entry| commits.insert(&entry.id)),
            "Transfer inputs share Git history"
        );
        let lineage = dataset.source.lineage.clone();
        let group = if lineage == validation {
            &mut manifest.validation
        } else if lineage == test {
            &mut manifest.test
        } else {
            &mut manifest.train
        };
        group.push(TransferFold {
            lineage,
            dataset_hash: digest(dataset)?,
            fold: fold(&dataset.events)?,
        });
    }
    for group in [
        &mut manifest.train,
        &mut manifest.validation,
        &mut manifest.test,
    ] {
        ensure!(
            !group.is_empty(),
            "Transfer needs training, validation and test lineages"
        );
        group.sort_by(|a, b| {
            a.lineage
                .cmp(&b.lineage)
                .then(a.dataset_hash.cmp(&b.dataset_hash))
        });
    }
    Ok(manifest)
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Event {
    pub commit: String,
    pub position: usize,
    pub timestamp: i64,
    pub parent: String,
    pub features_through: String,
    pub feature_position: usize,
    pub history_commits: Vec<String>,
    pub coverage: Report,
    pub rows: Vec<Pair>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pair {
    pub anchor: String,
    pub candidate: String,
    pub features: Features,
    pub changed_together: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Features {
    pub physical_lines: usize,
    pub complexity: Option<usize>,
    pub fan_in: Option<usize>,
    pub reverse_import_distance: Option<usize>,
    pub prior_churn: Option<usize>,
    pub prior_changes: usize,
    pub prior_pair_support: usize,
}

pub fn build(
    root: &Path,
    revision: &str,
    commits: usize,
    source: Source,
    mut progress: impl FnMut() -> Result<()>,
) -> Result<Dataset> {
    ensure!(
        (5..=100).contains(&commits),
        "Dataset window must be 5–100 commits"
    );
    validate_source(&source)?;
    let git = LocalHistory::open(root)?.context("Dataset requires local Git history")?;
    let window = git.feature_window(revision, commits)?;
    let config = Config::default();
    let mut dataset = Dataset {
        schema: SCHEMA.into(),
        source,
        anchor_revision: window.anchor,
        window: commits,
        shallow: window.shallow,
        config,
        adapters: crate::adapters::versions(),
        resolver: crate::resolver::RULE.into(),
        history_policy: window.policy.into(),
        exclusions: BTreeMap::new(),
        timeline: window
            .commits
            .iter()
            .rev()
            .map(|c| CommitBoundary {
                id: c.id.clone(),
                parent: c.parent.clone(),
                excluded: c.excluded.map(str::to_owned),
            })
            .collect(),
        events: Vec::new(),
    };
    let mut row_count = 0;
    // Increasing position is first-parent ancestry order. Commit clocks can
    // disagree with that order and are retained as provenance.
    for (position, revision) in window.commits.iter().rev().enumerate() {
        progress()?;
        if let Some(reason) = revision.excluded {
            count(&mut dataset.exclusions, reason);
            continue;
        }
        let Some(parent) = &revision.parent else {
            count(&mut dataset.exclusions, "no parent");
            continue;
        };
        let history: Vec<_> = window
            .commits
            .iter()
            .rev()
            .take(position)
            .rev()
            .take(LOOKBACK)
            .filter(|commit| commit.excluded.is_none())
            .collect();
        if history.is_empty() {
            count(&mut dataset.exclusions, "no eligible prior history");
            continue;
        }
        let mut collector = Collector {
            documents: Vec::new(),
            progress: &mut progress,
        };
        let coverage = git.scan(parent, &dataset.config, &mut collector)?;
        if coverage.truncated {
            count(&mut dataset.exclusions, "truncated parent snapshot");
            continue;
        }
        let documents = collector.documents;
        let mut sites = Vec::new();
        crate::resolver::resolve(&documents, |site| {
            ensure!(
                sites.len() < 250_000,
                "Dataset structural site limit reached"
            );
            if sites.len() % 64 == 0 {
                progress()?;
            }
            sites.push(site);
            Ok(())
        })?;
        let rust: Vec<_> = documents
            .iter()
            .filter(|(_, d)| {
                crate::adapters::detect(Path::new(&d.path))
                    .is_some_and(|adapter| adapter.language == "Rust")
            })
            .collect();
        if rust.len() > CANDIDATES + 1 {
            count(
                &mut dataset.exclusions,
                "candidate universe exceeds 500 files per anchor",
            );
            continue;
        }
        let changed: BTreeSet<_> = revision
            .changes
            .iter()
            .flat_map(|c| {
                // A recognized move touches the old name in the parent universe.
                [Some(c.path.as_str()), c.previous_path.as_deref()]
                    .into_iter()
                    .flatten()
            })
            .collect();
        let graph = Graph::imports(documents.iter().map(|(id, _)| *id), &sites);
        let prior = PastChanges::new(history.iter().copied());
        let mut rows = Vec::new();
        for (id, anchor) in rust
            .iter()
            .copied()
            .filter(|(_, d)| changed.contains(d.path.as_str()))
        {
            let distance = distances(&graph, *id);
            for (other_id, candidate) in rust.iter().copied().filter(|(other, _)| other != id) {
                let (prior_churn, prior_changes, prior_pair_support) =
                    prior.measure(&anchor.path, &candidate.path);
                ensure!(row_count < MAX_ROWS, "Dataset row limit reached");
                rows.push(Pair {
                    anchor: anchor.path.clone(),
                    candidate: candidate.path.clone(),
                    changed_together: changed.contains(candidate.path.as_str()),
                    features: Features {
                        physical_lines: candidate.facts.metrics.physical,
                        complexity: candidate.facts.metrics.complexity,
                        fan_in: (!candidate.errors).then(|| graph.incoming[other_id].len()),
                        reverse_import_distance: distance.get(other_id).copied(),
                        prior_churn,
                        prior_changes,
                        prior_pair_support,
                    },
                });
                row_count += 1;
            }
            progress()?;
        }
        if rows.is_empty() {
            count(&mut dataset.exclusions, "no eligible anchor and candidate");
            continue;
        }
        dataset.events.push(Event {
            commit: revision.id.clone(),
            position,
            timestamp: revision.timestamp,
            parent: parent.clone(),
            features_through: parent.clone(),
            feature_position: position - 1,
            history_commits: history.iter().map(|c| c.id.clone()).collect(),
            coverage,
            rows,
        });
    }
    dataset.validate()?;
    Ok(dataset)
}

impl Dataset {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            self.schema == SCHEMA && self.history_policy == "git.first-parent.v1",
            "Unsupported dataset schema"
        );
        validate_source(&self.source)?;
        ensure!(
            revision_id(&self.anchor_revision) && (5..=100).contains(&self.window),
            "Invalid dataset window"
        );
        self.config.validate()?;
        ensure!(
            !self.timeline.is_empty()
                && self.timeline.len() <= self.window
                && self
                    .timeline
                    .last()
                    .is_some_and(|commit| commit.id == self.anchor_revision),
            "Invalid commit boundary list"
        );
        let mut seen = BTreeSet::new();
        for (position, commit) in self.timeline.iter().enumerate() {
            ensure!(
                revision_id(&commit.id)
                    && seen.insert(&commit.id)
                    && commit.parent.as_ref().is_none_or(|id| revision_id(id)),
                "Invalid or duplicate timeline commit"
            );
            if position > 0 {
                ensure!(
                    commit.parent.as_ref() == Some(&self.timeline[position - 1].id),
                    "Timeline is not in first-parent order"
                );
            }
        }
        let mut previous = None;
        let mut rows = 0;
        for event in &self.events {
            ensure!(
                event.position < self.timeline.len()
                    && previous.is_none_or(|position| position < event.position),
                "Dataset event order overlaps or exceeds the window"
            );
            ensure!(
                revision_id(&event.commit)
                    && revision_id(&event.parent)
                    && event.features_through == event.parent
                    && event.commit != event.parent
                    && event.feature_position.checked_add(1) == Some(event.position),
                "Future or invalid feature cutoff"
            );
            let commit = &self.timeline[event.position];
            ensure!(
                commit.id == event.commit
                    && commit.parent.as_ref() == Some(&event.parent)
                    && commit.excluded.is_none(),
                "Event is outside eligible first-parent history"
            );
            let expected_history: Vec<_> = self.timeline[..event.position]
                .iter()
                .rev()
                .take(LOOKBACK)
                .filter(|commit| commit.excluded.is_none())
                .map(|commit| &commit.id)
                .collect();
            ensure!(
                !expected_history.is_empty() && event.history_commits.iter().eq(expected_history),
                "Future or invalid feature history"
            );
            previous = Some(event.position);
            rows += event.rows.len();
            ensure!(
                !event.rows.is_empty() && rows <= MAX_ROWS,
                "Unexpected dataset row count"
            );
            let mut pairs = BTreeSet::new();
            for pair in &event.rows {
                ensure!(
                    pair.anchor != pair.candidate
                        && !pair.anchor.is_empty()
                        && !pair.candidate.is_empty()
                        && pairs.insert((&pair.anchor, &pair.candidate)),
                    "Invalid or duplicate candidate pair"
                );
                ensure!(
                    pair.features.prior_pair_support <= pair.features.prior_changes
                        && pair.features.prior_changes <= event.history_commits.len()
                        && pair
                            .features
                            .reverse_import_distance
                            .is_none_or(|d| (1..=MAX_DEPTH).contains(&d)),
                    "Invalid pair feature"
                );
            }
        }
        Ok(())
    }

    pub fn temporal_split(&self) -> Result<SplitManifest> {
        self.validate()?;
        let len = self.events.len();
        ensure!(
            len >= 5,
            "At least five eligible events are needed for a temporal split"
        );
        let train = len * 3 / 5;
        let validation = len * 4 / 5;
        Ok(SplitManifest {
            policy: "first-parent.temporal.60-20-20.v1".into(),
            dataset_hash: digest(self)?,
            train: fold(&self.events[..train])?,
            validation: fold(&self.events[train..validation])?,
            test: fold(&self.events[validation..])?,
        })
    }

    pub fn verify_split(&self, split: &SplitManifest) -> Result<()> {
        ensure!(
            &self.temporal_split()? == split,
            "Split overlaps, is out of order, or does not match its dataset"
        );
        Ok(())
    }
}

pub(crate) fn fold(events: &[Event]) -> Result<Fold> {
    let (mut positive, mut negative) = (0, 0);
    for pair in events.iter().flat_map(|e| &e.rows) {
        if pair.changed_together {
            positive += 1;
        } else {
            negative += 1;
        }
    }
    Ok(Fold {
        events: events.iter().map(|e| e.commit.clone()).collect(),
        hash: digest(&events)?,
        positive,
        negative,
    })
}

pub(crate) fn digest(value: &impl Serialize) -> Result<String> {
    Ok(blake3::hash(&serde_json::to_vec(value)?)
        .to_hex()
        .to_string())
}

fn validate_source(source: &Source) -> Result<()> {
    ensure!(
        source.url.starts_with("https://")
            && source.url.len() <= 512
            && (1..=128).contains(&source.lineage.len())
            && (1..=128).contains(&source.license.len()),
        "Provide an HTTPS source URL, lineage and license"
    );
    Ok(())
}

fn revision_id(id: &str) -> bool {
    id.len() == 40 && id.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn count(counts: &mut BTreeMap<String, usize>, reason: &str) {
    *counts.entry(reason.into()).or_default() += 1;
}

pub(crate) fn distances(graph: &Graph, anchor: i64) -> BTreeMap<i64, usize> {
    let mut result = BTreeMap::from([(anchor, 0)]);
    let mut queue = VecDeque::from([(anchor, 0)]);
    while let Some((node, depth)) = queue.pop_front() {
        if depth == MAX_DEPTH {
            continue;
        }
        for id in &graph.incoming[&node] {
            if let std::collections::btree_map::Entry::Vacant(slot) = result.entry(*id) {
                slot.insert(depth + 1);
                queue.push_back((*id, depth + 1));
            }
        }
    }
    result.remove(&anchor);
    result
}

pub(crate) struct PastChanges<'a>(Vec<BTreeMap<&'a str, &'a crate::history::Change>>);

impl<'a> PastChanges<'a> {
    pub(crate) fn new(commits: impl Iterator<Item = &'a crate::history::Revision>) -> Self {
        Self(
            commits
                .map(|commit| {
                    commit
                        .changes
                        .iter()
                        .map(|c| (c.path.as_str(), c))
                        .collect()
                })
                .collect(),
        )
    }

    pub(crate) fn measure(&self, anchor: &str, candidate: &str) -> (Option<usize>, usize, usize) {
        let (mut churn, mut count, mut support) = (Some(0), 0, 0);
        for commit in &self.0 {
            if let Some(change) = commit.get(candidate) {
                count += 1;
                support += usize::from(commit.contains_key(anchor));
                churn = churn
                    .zip(change.additions.zip(change.deletions))
                    .map(|(churn, (a, d))| churn + a + d);
            }
        }
        (churn, count, support)
    }

    pub(crate) fn len(&self) -> usize {
        self.0.len()
    }
}

struct Collector<'a> {
    documents: Vec<(i64, scan::Document)>,
    progress: &'a mut dyn FnMut() -> Result<()>,
}

impl scan::Sink for Collector<'_> {
    fn progress(&mut self, _: &Report) -> Result<()> {
        (self.progress)()
    }

    fn write(&mut self, document: scan::Document) -> Result<()> {
        self.documents
            .push((self.documents.len() as i64 + 1, document));
        Ok(())
    }
}

/// Combine events only after checking full lineages and producer compatibility.
/// Input order within a fold is significant for seeded shuffling.
pub fn transfer_events(
    datasets: &[Dataset],
    validation: &str,
    test: &str,
) -> Result<(Vec<Event>, SplitManifest)> {
    let manifest = transfer_split(datasets, validation, test)?;
    let first = &datasets[0];
    let mut groups: [Vec<Event>; 3] = Default::default();
    let mut total = 0;
    for data in datasets {
        ensure!(
            first.adapters == data.adapters
                && first.resolver == data.resolver
                && first.history_policy == data.history_policy
                && digest(&first.config)? == digest(&data.config)?,
            "Transfer datasets use different producers or settings"
        );
        total += data
            .events
            .iter()
            .map(|event| event.rows.len())
            .sum::<usize>();
        ensure!(total <= 500_000, "Transfer exceeds the combined row limit");
        let group = if data.source.lineage == validation {
            1
        } else if data.source.lineage == test {
            2
        } else {
            0
        };
        groups[group].extend_from_slice(&data.events);
    }
    let split = SplitManifest {
        policy: manifest.policy.into(),
        dataset_hash: digest(&manifest)?,
        train: fold(&groups[0])?,
        validation: fold(&groups[1])?,
        test: fold(&groups[2])?,
    };
    Ok((groups.into_iter().flatten().collect(), split))
}

#[derive(serde::Deserialize)]
pub struct DatasetFile {
    pub dataset: Dataset,
    split: Option<SplitManifest>,
}

pub fn load_dataset(path: impl AsRef<Path>) -> Result<DatasetFile> {
    use std::{fs::File, io::Read};
    const MAX_BYTES: u64 = 128 * 1024 * 1024;
    let file = File::open(path).context("Dataset file unavailable")?;
    let metadata = file.metadata()?;
    ensure!(
        metadata.is_file() && metadata.len() <= MAX_BYTES,
        "Unsupported dataset file size"
    );
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    ensure!(
        bytes.len() as u64 <= MAX_BYTES,
        "Dataset file grew beyond limit"
    );
    let input: DatasetFile = serde_json::from_slice(&bytes)?;
    input.dataset.validate()?;
    if let Some(split) = &input.split {
        input.dataset.verify_split(split)?;
    }
    Ok(input)
}
