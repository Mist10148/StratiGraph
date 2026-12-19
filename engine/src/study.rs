//! Bounded structural cohort experiments.
use crate::{SnapshotId, Store};
use anyhow::{ensure, Result};
use serde::Serialize;
use std::collections::BTreeSet;

const NEIGHBORS: usize = 3;
const CLUSTERS: usize = 3;
const MAX_FILES: usize = 300;
type Vector = [f64; 4];

#[derive(Serialize)]
pub struct Study {
    pub snapshot: SnapshotId,
    pub seed: u64,
    pub coverage_limited: bool,
    pub eligible: usize,
    pub excluded: usize,
    pub anomaly: Vec<FileScore>,
    pub clustering: Option<Clustering>,
}

#[derive(Clone, Serialize)]
pub struct FileScore {
    pub path: String,
    pub physical_lines: f64,
    pub complexity: f64,
    pub fan_in: f64,
    pub fan_out: f64,
    pub robust_deviation: f64,
    pub neighbor_distance: f64,
}

#[derive(Serialize)]
pub struct Clustering {
    pub silhouette: Option<f64>,
    pub seed_pair_agreement: f64,
    pub nearest_neighbor_agreement: f64,
    pub sizes: [usize; CLUSTERS],
    pub members: Vec<Member>,
}

#[derive(Serialize)]
pub struct Member {
    pub path: String,
    pub cluster: usize,
    pub nearest: Vec<String>,
}

impl Store {
    pub fn structural_study(&self, snapshot: SnapshotId, seed: u64) -> Result<Study> {
        let a = self.analyze(snapshot.clone())?;
        let rows: Vec<_> = a
            .nodes
            .values()
            .filter_map(|n| {
                Some((
                    n.path.clone(),
                    [
                        n.metrics.physical as f64,
                        n.metrics.complexity? as f64,
                        n.fan_in? as f64,
                        n.fan_out? as f64,
                    ],
                ))
            })
            .collect();
        let excluded = a.nodes.len() - rows.len();
        let coverage_limited = a.coverage.truncated || a.coverage.failed > 0 || a.unresolved > 0;
        let (anomaly, clustering) = measure(&rows, seed)?;
        Ok(Study {
            snapshot,
            seed,
            coverage_limited,
            eligible: rows.len(),
            excluded,
            anomaly,
            clustering,
        })
    }
}

fn measure(rows: &[(String, Vector)], seed: u64) -> Result<(Vec<FileScore>, Option<Clustering>)> {
    ensure!(
        (4..=MAX_FILES).contains(&rows.len()),
        "A structural study requires 4–300 complete Rust files"
    );
    ensure!((1..u64::MAX).contains(&seed), "Invalid study seed");
    let medians: Vector =
        std::array::from_fn(|i| median(rows.iter().map(|(_, values)| values[i]).collect()));
    let deviations: Vector = std::array::from_fn(|i| {
        median(
            rows.iter()
                .map(|(_, values)| (values[i] - medians[i]).abs())
                .collect(),
        )
    });
    let means: Vector = std::array::from_fn(|i| {
        rows.iter().map(|(_, values)| values[i]).sum::<f64>() / rows.len() as f64
    });
    let scales: Vector = std::array::from_fn(|i| {
        let variance = rows
            .iter()
            .map(|(_, values)| (values[i] - means[i]).powi(2))
            .sum::<f64>()
            / rows.len() as f64;
        if variance > 0.0 {
            variance.sqrt()
        } else {
            1.0
        }
    });
    let vectors: Vec<Vector> = rows
        .iter()
        .map(|(_, values)| std::array::from_fn(|i| (values[i] - means[i]) / scales[i]))
        .collect();
    let distances: Vec<Vec<f64>> = vectors
        .iter()
        .map(|a| vectors.iter().map(|b| distance(a, b)).collect())
        .collect();
    let neighbors: Vec<Vec<usize>> = distances
        .iter()
        .enumerate()
        .map(|(i, row)| {
            let mut indices: Vec<_> = (0..row.len()).filter(|j| *j != i).collect();
            indices.sort_unstable_by(|&a, &b| {
                row[a].total_cmp(&row[b]).then(rows[a].0.cmp(&rows[b].0))
            });
            indices.truncate(NEIGHBORS);
            indices
        })
        .collect();
    let mut anomaly: Vec<_> = rows
        .iter()
        .enumerate()
        .map(|(i, (path, values))| {
            let robust_deviation = (0..4)
                .map(|j| {
                    let scale = if deviations[j] > 0.0 {
                        1.4826 * deviations[j]
                    } else {
                        1.0
                    };
                    (values[j] - medians[j]).abs() / scale
                })
                .fold(0.0, f64::max);
            FileScore {
                path: path.clone(),
                physical_lines: values[0],
                complexity: values[1],
                fan_in: values[2],
                fan_out: values[3],
                robust_deviation,
                neighbor_distance: neighbors[i].iter().map(|&j| distances[i][j]).sum::<f64>()
                    / NEIGHBORS as f64,
            }
        })
        .collect();
    anomaly.sort_by(|a, b| {
        b.neighbor_distance
            .total_cmp(&a.neighbor_distance)
            .then(a.path.cmp(&b.path))
    });
    let clustering = cluster(&vectors, seed)
        .zip(cluster(&vectors, seed + 1))
        .map(|(first, second)| {
            let mut sizes = [0; CLUSTERS];
            let mut agree = 0;
            let mut nearest = 0;
            let mut silhouettes = 0.0;
            for (i, &cluster) in first.iter().enumerate() {
                sizes[cluster] += 1;
                for j in 0..i {
                    agree += usize::from((first[i] == first[j]) == (second[i] == second[j]));
                }
                nearest += neighbors[i]
                    .iter()
                    .filter(|&&j| first[i] == first[j])
                    .count();
                let mut sums = [0.0; CLUSTERS];
                let mut counts = [0; CLUSTERS];
                for (j, &group) in first.iter().enumerate().filter(|(j, _)| *j != i) {
                    counts[group] += 1;
                    sums[group] += distances[i][j];
                }
                if counts[cluster] > 0 {
                    let a = sums[cluster] / counts[cluster] as f64;
                    let b = (0..CLUSTERS)
                        .filter(|&j| j != cluster && counts[j] > 0)
                        .map(|j| sums[j] / counts[j] as f64)
                        .min_by(f64::total_cmp)
                        .unwrap_or(0.0);
                    if a.max(b) > 0.0 {
                        silhouettes += (b - a) / a.max(b);
                    }
                }
            }
            Clustering {
                silhouette: sizes
                    .iter()
                    .all(|&n| n > 0)
                    .then_some(silhouettes / rows.len() as f64),
                seed_pair_agreement: agree as f64 / (rows.len() * (rows.len() - 1) / 2) as f64,
                nearest_neighbor_agreement: nearest as f64 / (NEIGHBORS * rows.len()) as f64,
                sizes,
                members: rows
                    .iter()
                    .enumerate()
                    .map(|(i, (path, _))| Member {
                        path: path.clone(),
                        cluster: first[i] + 1,
                        nearest: neighbors[i].iter().map(|&j| rows[j].0.clone()).collect(),
                    })
                    .collect(),
            }
        });
    Ok((anomaly, clustering))
}

fn median(mut values: Vec<f64>) -> f64 {
    values.sort_unstable_by(f64::total_cmp);
    let middle = values.len() / 2;
    (values[middle] + values[(values.len() - 1) / 2]) / 2.0
}

fn distance(a: &Vector, b: &Vector) -> f64 {
    a.iter()
        .zip(b)
        .map(|(a, b)| (a - b).powi(2))
        .sum::<f64>()
        .sqrt()
}

fn cluster(rows: &[Vector], mut seed: u64) -> Option<Vec<usize>> {
    let mut candidates = Vec::new();
    let mut seen = BTreeSet::new();
    for row in rows {
        if seen.insert(row.map(f64::to_bits)) {
            candidates.push(*row);
        }
    }
    if candidates.len() < CLUSTERS {
        return None;
    }
    for i in 0..CLUSTERS {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        let next = i + ((seed >> 32) as usize) % (candidates.len() - i);
        candidates.swap(i, next);
    }
    let mut centroids: [Vector; CLUSTERS] = std::array::from_fn(|i| candidates[i]);
    let mut labels = vec![usize::MAX; rows.len()];
    for _ in 0..40 {
        let next: Vec<_> = rows
            .iter()
            .map(|row| {
                (0..CLUSTERS)
                    .min_by(|&a, &b| {
                        distance(row, &centroids[a]).total_cmp(&distance(row, &centroids[b]))
                    })
                    .expect("nonempty centroid set")
            })
            .collect();
        if next == labels {
            break;
        }
        labels = next;
        let mut sums = [[0.0; 4]; CLUSTERS];
        let mut counts = [0; CLUSTERS];
        for (&label, row) in labels.iter().zip(rows) {
            for (sum, value) in sums[label].iter_mut().zip(row) {
                *sum += value;
            }
            counts[label] += 1;
        }
        for i in 0..CLUSTERS {
            if counts[i] > 0 {
                centroids[i] = sums[i].map(|value| value / counts[i] as f64);
            }
        }
    }
    Some(labels)
}

#[test]
fn recognizes_injected_outlier_and_measures_neighborhood_consistency() -> Result<()> {
    let rows = [
        ("small-a", [10.0, 2.0, 0.0, 1.0]),
        ("small-b", [11.0, 2.0, 1.0, 0.0]),
        ("small-c", [12.0, 2.0, 1.0, 1.0]),
        ("medium-a", [88.0, 8.0, 3.0, 4.0]),
        ("medium-b", [90.0, 8.0, 4.0, 5.0]),
        ("medium-c", [92.0, 8.0, 5.0, 6.0]),
        ("injected", [990.0, 95.0, 30.0, 50.0]),
    ]
    .map(|(path, values)| (path.to_owned(), values));
    let (scores, clustering) = measure(&rows, 73)?;
    assert_eq!(scores[0].path, "injected");
    let robust = scores
        .iter()
        .max_by(|a, b| a.robust_deviation.total_cmp(&b.robust_deviation))
        .unwrap();
    assert_eq!(robust.path, "injected");
    let clustered = clustering.unwrap();
    assert_eq!(clustered.sizes.iter().sum::<usize>(), rows.len());
    assert!((0.0..=1.0).contains(&clustered.seed_pair_agreement));
    assert!((0.0..=1.0).contains(&clustered.nearest_neighbor_agreement));
    Ok(())
}
