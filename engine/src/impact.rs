use crate::{analysis::Analysis, resolver::Site, RepoId, Report, SnapshotId, Store};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Limits {
    pub depth: usize,
    pub results: usize,
}

#[derive(Serialize)]
pub struct Impact {
    pub schema: u32,
    pub repo: RepoId,
    pub snapshot: SnapshotId,
    pub revision: Option<String>,
    pub limits: Limits,
    pub target: String,
    pub projection: &'static str,
    pub limitations: &'static str,
    pub coverage: Report,
    pub unresolved: usize,
    pub resolved: usize,
    pub truncated: bool,
    pub consumers: Vec<Consumer>,
}

#[derive(Serialize)]
pub struct Consumer {
    pub path: String,
    pub distance: usize,
    pub evidence: Vec<Step>,
}

#[derive(Serialize)]
pub struct Step {
    pub path: String,
    pub target: String,
    pub hash: String,
    pub site: Site,
}

impl Store {
    pub fn impact(&self, snapshot: SnapshotId, path: &str, limits: Limits) -> Result<Impact> {
        limits.validate()?;
        ensure!(
            !path.is_empty() && path.len() <= 4096,
            "Invalid impact target path"
        );
        let mut connection = self.connect()?;
        let tx = connection.transaction()?;
        let identity = crate::evolution::identity(&tx, snapshot.clone())?;
        self.read_analysis(&tx, snapshot)?
            .impact(path, limits, identity.revision)
    }
}

impl Limits {
    fn validate(self) -> Result<()> {
        ensure!(
            (1..=12).contains(&self.depth) && (1..=200).contains(&self.results),
            "Impact limits are depth 1–12 and results 1–200"
        );
        Ok(())
    }
}

impl Analysis {
    fn impact(&self, path: &str, limits: Limits, revision: Option<String>) -> Result<Impact> {
        let target = self
            .nodes
            .values()
            .find(|node| node.path == path)
            .context("Target file is absent from the selected snapshot")?;
        let mut incoming = BTreeMap::<i64, BTreeMap<&str, &Site>>::new();
        let mut resolved = 0;
        for site in &self.sites {
            if let Some(provider) = site.target.filter(|_| site.status == "resolved") {
                resolved += 1;
                incoming
                    .entry(provider)
                    .or_default()
                    .entry(&self.nodes[&site.source].path)
                    .or_insert(site);
            }
        }
        let mut visited = BTreeSet::from([target.id]);
        let mut queue = VecDeque::from([(target.id, 0)]);
        let mut predecessor = BTreeMap::new();
        let mut consumers = Vec::new();
        let mut frontier = Vec::new();
        let mut truncated = false;
        'search: while let Some((provider, distance)) = queue.pop_front() {
            if distance == limits.depth {
                frontier.push(provider);
                continue;
            }
            for site in incoming
                .get(&provider)
                .into_iter()
                .flat_map(BTreeMap::values)
            {
                if !visited.insert(site.source) {
                    continue;
                }
                if consumers.len() == limits.results {
                    truncated = true;
                    break 'search;
                }
                predecessor.insert(site.source, *site);
                let mut evidence = Vec::new();
                let mut cursor = site.source;
                while cursor != target.id {
                    let step = predecessor[&cursor];
                    let next = step.target.expect("resolved site must have provider");
                    evidence.push(Step {
                        path: self.nodes[&cursor].path.clone(),
                        target: self.nodes[&next].path.clone(),
                        hash: self.nodes[&cursor].hash.clone(),
                        site: step.clone(),
                    });
                    cursor = next;
                }
                consumers.push(Consumer {
                    path: self.nodes[&site.source].path.clone(),
                    distance: distance + 1,
                    evidence,
                });
                queue.push_back((site.source, distance + 1));
            }
        }
        truncated |= frontier.into_iter().any(|id| {
            incoming
                .get(&id)
                .is_some_and(|sites| sites.values().any(|s| !visited.contains(&s.source)))
        });
        Ok(Impact {
            schema: 3,
            repo: self.repo.clone(),
            snapshot: self.snapshot.clone(),
            revision,
            limits,
            target: path.to_owned(),
            projection: "file.resolved-dependencies.v1",
            limitations: self.limitations,
            coverage: self.coverage.clone(),
            unresolved: self.unresolved,
            resolved,
            truncated,
            consumers,
        })
    }
}
