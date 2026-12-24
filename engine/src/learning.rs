//! CPU-only evaluation of the co-change ranking task.
use crate::{
    dataset::{Dataset, Event, Features, Pair, SplitManifest, SCHEMA},
    Config,
};
use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, time::Instant};

const WIDTH: usize = 11;
const CUTS: [usize; 3] = [1, 3, 5];
const MAX_ROWS: usize = 500_000;
const GRID: [(f64, usize); 4] = [(0.01, 8), (0.03, 8), (0.01, 24), (0.03, 24)];
pub(crate) const LIMITATIONS: &str = "Historical Rust snapshots only. Scores rank review candidates, not probabilities. Missing imports and limited history can alter the order.";
const TASK: &str = "next-first-parent-commit-co-change";
const PROBE: [f64; WIDTH] = [120.0, 4.0, 2.0, 0.0, 25.0, 3.0, 2.0, 0.0, 0.0, 1.0, 0.0];
const FEATURE_ORDER: [&str; WIDTH] = [
    "physical_lines",
    "complexity",
    "fan_in",
    "reverse_import_distance",
    "prior_churn",
    "prior_changes",
    "prior_pair_support",
    "complexity_missing",
    "fan_in_missing",
    "distance_missing",
    "churn_missing",
];

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Progress {
    Preparing,
    Training {
        trial: usize,
        epoch: usize,
        epochs: usize,
    },
    Validation {
        trial: usize,
    },
    HeldOut,
}

#[derive(Serialize)]
pub struct Experiment {
    pub task: &'static str,
    pub feature_schema: &'static str,
    pub seed: u64,
    pub dataset_hash: String,
    pub split: SplitManifest,
    pub candidate: Candidate,
    pub validation: Vec<Trial>,
    pub held_out: Vec<Evaluation>,
    pub training_rows: usize,
    pub training_ms: u128,
    adapters: String,
    resolver: String,
    config: Config,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Candidate {
    pub means: [f64; WIDTH],
    pub scales: [f64; WIDTH],
    pub weights: [f64; WIDTH],
    pub bias: f64,
    pub rate: f64,
    pub epochs: usize,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct PortableArtifact {
    pub version: u32,
    pub checksum: String,
    pub payload: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Payload {
    pub(crate) task: String,
    pub(crate) feature_schema: String,
    pub(crate) features: Vec<String>,
    pub(crate) dataset_hash: String,
    pub(crate) split_hashes: [String; 3],
    // V1 reports carried only the fingerprints. Preserve old registry entries.
    pub(crate) manifest: Option<SplitManifest>,
    limitations: Option<String>,
    pub(crate) seed: u64,
    candidate: Candidate,
    pub(crate) held_out_mrr: f64,
    pub(crate) frequency_mrr: f64,
    probe_score: f64,
    pub(crate) adapters: String,
    pub(crate) resolver: String,
    pub(crate) config: Config,
}

impl Payload {
    pub(crate) fn score(&self, row: &Features) -> f64 {
        encoded_score(&self.candidate, features(row))
    }
}

impl Experiment {
    pub fn portable(&self) -> Result<PortableArtifact> {
        let payload = serde_json::to_string(&Payload {
            task: TASK.into(),
            feature_schema: SCHEMA.into(),
            features: FEATURE_ORDER.iter().map(|s| (*s).to_owned()).collect(),
            dataset_hash: self.dataset_hash.clone(),
            manifest: Some(self.split.clone()),
            limitations: Some(LIMITATIONS.into()),
            split_hashes: [
                self.split.train.hash.clone(),
                self.split.validation.hash.clone(),
                self.split.test.hash.clone(),
            ],
            seed: self.seed,
            candidate: self.candidate.clone(),
            adapters: self.adapters.clone(),
            resolver: self.resolver.clone(),
            config: self.config.clone(),
            probe_score: encoded_score(&self.candidate, PROBE),
            held_out_mrr: self
                .held_out
                .iter()
                .find(|r| r.method == "logistic")
                .expect("candidate evaluated")
                .mean_reciprocal_rank,
            frequency_mrr: self
                .held_out
                .iter()
                .find(|r| r.method == "prior_frequency")
                .expect("baseline evaluated")
                .mean_reciprocal_rank,
        })?;
        Ok(PortableArtifact {
            version: 2,
            checksum: blake3::hash(payload.as_bytes()).to_hex().to_string(),
            payload,
        })
    }
}

impl PortableArtifact {
    pub(crate) fn decode(&self) -> Result<Payload> {
        ensure!(
            matches!(self.version, 1 | 2) && self.payload.len() <= 64 * 1024,
            "Unsupported model format or size"
        );
        ensure!(
            blake3::hash(self.payload.as_bytes()).to_hex().as_str() == self.checksum,
            "Model checksum mismatch"
        );
        let payload: Payload = serde_json::from_str(&self.payload)?;
        payload.config.validate()?;
        match (
            self.version,
            &payload.manifest,
            payload.limitations.as_deref(),
        ) {
            (1, None, None) => {}
            (2, Some(manifest), Some(LIMITATIONS)) => {
                ensure!(
                    matches!(
                        manifest.policy.as_str(),
                        "first-parent.temporal.60-20-20.v1" | "repository-lineage.transfer.v1"
                    ) && manifest.dataset_hash == payload.dataset_hash,
                    "Invalid split manifest"
                );
                let mut seen = std::collections::BTreeSet::new();
                for (fold, hash) in [&manifest.train, &manifest.validation, &manifest.test]
                    .into_iter()
                    .zip(&payload.split_hashes)
                {
                    ensure!(
                        &fold.hash == hash
                            && fold.positive > 0
                            && fold
                                .positive
                                .checked_add(fold.negative)
                                .is_some_and(|n| n <= MAX_ROWS)
                            && !fold.events.is_empty()
                            && fold.events.iter().all(|id| id.len() == 40
                                && id
                                    .bytes()
                                    .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
                                && seen.insert(id)),
                        "Invalid or overlapping training events"
                    );
                }
            }
            _ => anyhow::bail!("Artifact version and training metadata disagree"),
        }
        ensure!(
            payload.task == TASK
                && payload.feature_schema == SCHEMA
                && payload.features == FEATURE_ORDER
                && payload.adapters == crate::adapters::versions()
                && payload.resolver == crate::resolver::RULE,
            "Incompatible model task or feature schema"
        );
        let candidate = &payload.candidate;
        ensure!(
            payload.seed != 0
                && GRID.contains(&(candidate.rate, candidate.epochs))
                && [payload.held_out_mrr, payload.frequency_mrr]
                    .iter()
                    .all(|v| (0.0..=1.0).contains(v))
                && candidate.bias.abs() <= 1e6
                && candidate.weights.iter().all(|v| v.abs() <= 1e6)
                && candidate.means.iter().all(|v| v.abs() <= 1e20)
                && candidate.scales.iter().all(|v| *v > 0.0 && *v <= 1e20),
            "Invalid model parameters or evaluation metadata"
        );
        ensure!(
            std::iter::once(&payload.dataset_hash)
                .chain(&payload.split_hashes)
                .all(|h| h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit())),
            "Invalid model training provenance"
        );
        ensure!(
            (encoded_score(candidate, PROBE) - payload.probe_score).abs() <= 1e-12,
            "Reloaded model does not reproduce its reference score"
        );
        Ok(payload)
    }

    pub fn replay(&self, dataset: &Dataset) -> Result<Evaluation> {
        let model = self.decode()?;
        self.check_replay(model, &dataset.events, dataset.temporal_split()?)
    }

    pub fn replay_transfer(
        &self,
        datasets: &[Dataset],
        validation: &str,
        test: &str,
    ) -> Result<Evaluation> {
        let (events, split) = crate::dataset::transfer_events(datasets, validation, test)?;
        self.check_replay(self.decode()?, &events, split)
    }

    fn check_replay(
        &self,
        model: Payload,
        events: &[Event],
        split: SplitManifest,
    ) -> Result<Evaluation> {
        ensure!(
            model.manifest.as_ref().is_none_or(|saved| saved == &split)
                && model.dataset_hash == split.dataset_hash
                && model.split_hashes == [split.train.hash, split.validation.hash, split.test.hash],
            "Dataset or split does not match model provenance"
        );
        let test = &events[split.train.events.len() + split.validation.events.len()..];
        let evaluated = score(
            test,
            "logistic",
            |p| predict(&model.candidate, p),
            &mut || Ok(()),
        )?;
        ensure!(
            (evaluated.mean_reciprocal_rank - model.held_out_mrr).abs() <= 1e-12,
            "Reloaded ranking differs from recorded evaluation"
        );
        Ok(evaluated)
    }
}

#[derive(Serialize)]
pub struct Trial {
    pub rate: f64,
    pub epochs: usize,
    pub validation_mrr: f64,
}

#[derive(Serialize)]
pub struct Evaluation {
    pub method: &'static str,
    pub events: usize,
    pub anchors: usize,
    pub anchors_with_positives: usize,
    pub positives: usize,
    pub negatives: usize,
    pub mean_reciprocal_rank: f64,
    pub pooled_average_precision: Option<f64>,
    pub event_mrr_sample_variance: Option<f64>,
    pub cutoffs: [Cutoff; 3],
    pub ranking_ms: f64,
}

#[derive(Serialize)]
pub struct Cutoff {
    pub k: usize,
    pub precision: f64,
    pub recall: Option<f64>,
}

pub fn temporal(
    dataset: &Dataset,
    seed: u64,
    mut progress: impl FnMut(Progress) -> Result<()>,
) -> Result<Experiment> {
    progress(Progress::Preparing)?;
    let split = dataset.temporal_split()?;
    fit(dataset, &dataset.events, split, seed, progress)
}

pub fn transfer(
    datasets: &[Dataset],
    validation: &str,
    test: &str,
    seed: u64,
    mut progress: impl FnMut(Progress) -> Result<()>,
) -> Result<Experiment> {
    progress(Progress::Preparing)?;
    let (events, split) = crate::dataset::transfer_events(datasets, validation, test)?;
    fit(&datasets[0], &events, split, seed, progress)
}

fn fit(
    dataset: &Dataset,
    events: &[Event],
    split: SplitManifest,
    seed: u64,
    mut progress: impl FnMut(Progress) -> Result<()>,
) -> Result<Experiment> {
    let (train, rest) = events.split_at(split.train.events.len());
    let (validation, test) = rest.split_at(split.validation.events.len());
    ensure!(seed != 0, "Use a nonzero experiment seed");
    let rows: Vec<_> = train.iter().flat_map(|e| &e.rows).collect();
    ensure!(
        !rows.is_empty() && rows.len() <= MAX_ROWS,
        "Unsupported training row count"
    );
    let training_rows = rows.len();
    let positives = rows.iter().filter(|p| p.changed_together).count();
    ensure!(
        positives > 0 && positives < training_rows,
        "Training requires positive and negative pairs"
    );
    ensure!(
        validation
            .iter()
            .any(|e| e.rows.iter().any(|r| r.changed_together)),
        "Validation has no positive pairs"
    );
    ensure!(
        test.iter()
            .any(|e| e.rows.iter().any(|r| r.changed_together)),
        "Held-out events have no positive pairs"
    );
    let positive_weight = training_rows as f64 / (2.0 * positives as f64);
    let negative_weight = training_rows as f64 / (2.0 * (training_rows - positives) as f64);
    let clock = Instant::now();
    let encoded: Vec<_> = rows
        .iter()
        .map(|pair| (features(&pair.features), pair.changed_together))
        .collect();
    let (means, scales) = fit_preprocessing(&encoded);
    let training: Vec<_> = encoded
        .into_iter()
        .map(|(x, y)| (normalize(x, &means, &scales), y))
        .collect();
    let mut best = None::<(f64, Candidate)>;
    let mut trials = Vec::new();
    for (trial, (rate, epochs)) in GRID.into_iter().enumerate() {
        let trial = trial + 1;
        let mut model = Candidate {
            means,
            scales,
            weights: [0.0; WIDTH],
            bias: 0.0,
            rate,
            epochs,
        };
        let mut order: Vec<_> = (0..training_rows).collect();
        let mut random = seed;
        for epoch in 1..=epochs {
            let stage = Progress::Training {
                trial,
                epoch,
                epochs,
            };
            progress(stage)?;
            for i in (1..order.len()).rev() {
                // Reproducible shuffling of training rows.
                random ^= random << 13;
                random ^= random >> 7;
                random ^= random << 17;
                order.swap(i, (random % (i as u64 + 1)) as usize);
            }
            for (i, index) in order.iter().enumerate() {
                if i % 1024 == 0 {
                    progress(stage)?;
                }
                let (x, target) = training[*index];
                let weight = if target {
                    positive_weight
                } else {
                    negative_weight
                };
                let error = (sigmoid(linear(&model, &x)) - f64::from(target)) * weight;
                for (w, value) in model.weights.iter_mut().zip(x) {
                    *w -= rate * (error * value + 0.001 * *w);
                }
                model.bias -= rate * error;
            }
        }
        let measurement = score(validation, "logistic", |p| predict(&model, p), &mut || {
            progress(Progress::Validation { trial })
        })?;
        let mrr = measurement.mean_reciprocal_rank;
        trials.push(Trial {
            rate,
            epochs,
            validation_mrr: mrr,
        });
        if best.as_ref().is_none_or(|(best, _)| mrr > *best) {
            best = Some((mrr, model));
        }
    }
    let training_ms = clock.elapsed().as_millis();
    let candidate = best.expect("nonempty validation grid").1;
    let mut check_test = || progress(Progress::HeldOut);
    let held_out = vec![
        score(
            test,
            "prior_frequency",
            |p| p.features.prior_changes as f64,
            &mut check_test,
        )?,
        score(
            test,
            "prior_pair_support",
            |p| p.features.prior_pair_support as f64,
            &mut check_test,
        )?,
        score(
            test,
            "reverse_import_distance",
            |p| {
                p.features
                    .reverse_import_distance
                    .map_or(f64::NEG_INFINITY, |d| -(d as f64))
            },
            &mut check_test,
        )?,
        score(
            test,
            "logistic",
            |p| predict(&candidate, p),
            &mut check_test,
        )?,
    ];
    Ok(Experiment {
        task: TASK,
        feature_schema: SCHEMA,
        seed,
        dataset_hash: split.dataset_hash.clone(),
        split,
        candidate,
        validation: trials,
        held_out,
        training_rows,
        training_ms,
        adapters: dataset.adapters.clone(),
        resolver: dataset.resolver.clone(),
        config: dataset.config.clone(),
    })
}

fn features(f: &Features) -> [f64; WIDTH] {
    [
        f.physical_lines as f64,
        f.complexity.unwrap_or_default() as f64,
        f.fan_in.unwrap_or_default() as f64,
        f.reverse_import_distance.unwrap_or_default() as f64,
        f.prior_churn.unwrap_or_default() as f64,
        f.prior_changes as f64,
        f.prior_pair_support as f64,
        f64::from(f.complexity.is_none()),
        f64::from(f.fan_in.is_none()),
        f64::from(f.reverse_import_distance.is_none()),
        f64::from(f.prior_churn.is_none()),
    ]
}

fn fit_preprocessing(rows: &[([f64; WIDTH], bool)]) -> ([f64; WIDTH], [f64; WIDTH]) {
    let length = rows.len() as f64;
    let mut means = [0.0; WIDTH];
    let mut scales = [0.0; WIDTH];
    for (values, _) in rows {
        for (mean, value) in means.iter_mut().zip(values) {
            *mean += value / length;
        }
    }
    for (values, _) in rows {
        for ((scale, value), mean) in scales.iter_mut().zip(values).zip(means) {
            *scale += (value - mean).powi(2) / length;
        }
    }
    for scale in &mut scales {
        *scale = if *scale > 1e-24 { scale.sqrt() } else { 1.0 };
    }
    (means, scales)
}

fn normalize(mut x: [f64; WIDTH], means: &[f64; WIDTH], scales: &[f64; WIDTH]) -> [f64; WIDTH] {
    for ((value, mean), scale) in x.iter_mut().zip(means).zip(scales) {
        *value = ((*value - mean) / scale).clamp(-12.0, 12.0);
    }
    x
}

fn linear(model: &Candidate, values: &[f64; WIDTH]) -> f64 {
    model.bias
        + model
            .weights
            .iter()
            .zip(values)
            .map(|(w, x)| w * x)
            .sum::<f64>()
}

fn sigmoid(value: f64) -> f64 {
    1.0 / (1.0 + (-value.clamp(-40.0, 40.0)).exp())
}

fn predict(model: &Candidate, pair: &Pair) -> f64 {
    encoded_score(model, features(&pair.features))
}

fn encoded_score(model: &Candidate, row: [f64; WIDTH]) -> f64 {
    linear(model, &normalize(row, &model.means, &model.scales))
}

fn score(
    events: &[Event],
    method: &'static str,
    rank: impl Fn(&Pair) -> f64,
    progress: &mut dyn FnMut() -> Result<()>,
) -> Result<Evaluation> {
    let clock = Instant::now();
    let mut anchors = 0usize;
    let mut anchors_with_positives = 0usize;
    let mut positives = 0usize;
    let mut negatives = 0usize;
    let mut rr = 0.0;
    let mut precision = [0.0; 3];
    let mut recall = [0.0; 3];
    let mut event_scores = Vec::new();
    let mut pooled = Vec::new();
    for event in events {
        progress()?;
        let mut groups = BTreeMap::<_, Vec<_>>::new();
        for pair in &event.rows {
            let value = rank(pair);
            pooled.push((value, pair.changed_together));
            groups
                .entry(pair.anchor.as_str())
                .or_default()
                .push((value, pair));
        }
        let group_count = groups.len();
        let mut event_rr = 0.0;
        for mut pairs in groups.into_values() {
            pairs.sort_unstable_by(|(a, left), (b, right)| {
                b.total_cmp(a).then(left.candidate.cmp(&right.candidate))
            });
            let relevant = pairs.iter().filter(|(_, p)| p.changed_together).count();
            let first = pairs.iter().position(|(_, p)| p.changed_together);
            let reciprocal = first.map_or(0.0, |i| 1.0 / (i + 1) as f64);
            rr += reciprocal;
            event_rr += reciprocal;
            anchors += 1;
            anchors_with_positives += usize::from(relevant > 0);
            positives += relevant;
            negatives += pairs.len() - relevant;
            for (i, k) in CUTS.iter().copied().enumerate() {
                let hits = pairs
                    .iter()
                    .take(k)
                    .filter(|(_, p)| p.changed_together)
                    .count();
                precision[i] += hits as f64 / k.min(pairs.len()) as f64;
                if relevant > 0 {
                    recall[i] += hits as f64 / relevant as f64;
                }
            }
        }
        event_scores.push(event_rr / group_count as f64);
    }
    ensure!(anchors > 0, "No eligible ranking anchors");
    let average = event_scores.iter().sum::<f64>() / event_scores.len() as f64;
    let variance = (event_scores.len() > 1).then(|| {
        event_scores
            .iter()
            .map(|v| (v - average).powi(2))
            .sum::<f64>()
            / (event_scores.len() - 1) as f64
    });
    let ranking_ms = clock.elapsed().as_secs_f64() * 1000.0;
    Ok(Evaluation {
        method,
        events: events.len(),
        anchors,
        anchors_with_positives,
        positives,
        negatives,
        mean_reciprocal_rank: rr / anchors as f64,
        event_mrr_sample_variance: variance,
        cutoffs: std::array::from_fn(|i| Cutoff {
            k: CUTS[i],
            precision: precision[i] / anchors as f64,
            recall: (anchors_with_positives > 0)
                .then_some(recall[i] / anchors_with_positives as f64),
        }),
        ranking_ms,
        pooled_average_precision: average_precision(&mut pooled),
    })
}

#[cfg(feature = "neural")]
pub mod neural;

/// Non-interpolated PR area over all pairs. Apply each threshold to
/// its entire tie group so path order cannot inflate precision.
fn average_precision(rows: &mut [(f64, bool)]) -> Option<f64> {
    rows.sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
    let (mut seen, mut positives) = (0, 0);
    let mut area = 0.;
    for group in rows.chunk_by(|a, b| a.0 == b.0) {
        let added = group.iter().filter(|row| row.1).count();
        seen += group.len();
        positives += added;
        area += added as f64 * positives as f64 / seen as f64;
    }
    (positives > 0).then_some(area / positives as f64)
}

#[test]
fn pr_thresholds_include_ties_and_abstain_without_positives() {
    let mut rows = [(1., false), (2., true), (1., true), (0., false)];
    assert_eq!(average_precision(&mut rows), Some((1. + 2. / 3.) / 2.));
    assert_eq!(average_precision(&mut [(0., false)]), None);
}
