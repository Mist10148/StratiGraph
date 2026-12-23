use crate::{analysis::Analysis, Kind};
use anyhow::{ensure, Result};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

const GRAPH_PAGE_SIZE: usize = 25;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GraphBrowse {
    Files,
    Links,
}

#[derive(Debug, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Filter {
    pub overview: bool,
    pub center: Option<i64>,
    pub depth: usize,
    pub nodes: usize,
    pub edges: usize,
    pub direction: String,
    pub kind: Option<Kind>,
    pub path: String,
    pub package: String,
    pub page: usize,
    pub graph_browse: Option<GraphBrowse>,
    pub rule: String,
    pub severity: String,
    pub status: String,
    pub scope: String,
    pub sort: String,
    pub include_hidden: bool,
    pub finding: String,
    pub offset: usize,
}
impl Analysis {
    pub fn view(&self, f: Filter) -> Result<Value> {
        ensure!(
            f.page <= 25000
                && f.offset <= 250000
                && [
                    &f.path,
                    &f.package,
                    &f.direction,
                    &f.rule,
                    &f.severity,
                    &f.status,
                    &f.scope,
                    &f.sort,
                    &f.finding
                ]
                .iter()
                .all(|s| s.len() <= 512),
            "Filter exceeds limits"
        );
        let mut result = json!({"snapshot":self.snapshot,"definitions":self.definitions,"projection":self.projection,"limitations":self.limitations,"unresolved":self.unresolved,"similarity_available":self.similarity_available,"cycles":self.findings.iter().filter(|r|r.rule=="imports.cycle.v1").count(),"total":self.sites.len(),"files":self.nodes.len()});
        ensure!(
            f.graph_browse.is_none() || f.overview,
            "Browse pages require a repository graph"
        );
        if f.depth == 0 && !f.overview {
            let query = f.scope.to_lowercase();
            let mut rows: Vec<_> = self
                .findings
                .iter()
                .filter(|r| {
                    (f.rule.is_empty() || f.rule == r.rule)
                        && (f.status.is_empty() || f.status == r.status)
                        && (f.severity.is_empty() || f.severity == r.severity)
                        && (f.include_hidden || r.suppression.is_none())
                        && (query.is_empty()
                            || r.summary.to_lowercase().contains(&query)
                            || r.members
                                .iter()
                                .any(|id| self.nodes[id].path.to_lowercase().contains(&query)))
                })
                .collect();
            match f.sort.as_str() {
                "scope" => rows.sort_by_key(|r| &r.scope),
                "severity" => rows.sort_by_key(|r| r.severity),
                _ => {}
            }
            result["count"] = json!(rows.len());
            let page:Vec<_>=rows.into_iter().skip(f.page*10).take(10).map(|r|{
 let offset=if r.id==f.finding{f.offset}else{0};
 let evidence:Vec<_>=r.evidence.iter().skip(offset).take(10).map(|id|{
 let s=&self.sites[*id as usize-1];
 json!({"site":s,"path":self.nodes[&s.source].path,"target":s.target.map(|v|&self.nodes[&v].path)})
 }).collect();
 let locations:Vec<_>=r.similarity.iter().flat_map(|pair|[pair.left,pair.right].into_iter().zip(&pair.spans)).map(|(file,span)|json!({"source":file,"span":span,"path":self.nodes[&file].path})).collect();
 json!({"locations":locations,"id":r.id,"scope":r.scope,"rule":r.rule,"summary":r.summary,"severity":r.severity,"status":r.status,"recommendation":r.recommendation,"suppression":r.suppression,"length":r.evidence.len(),"evidence":evidence})
 }).collect();
            result["findings"] = json!(page);
            return Ok(result);
        }
        ensure!(
            (f.graph_browse.is_some()
                || f.depth <= 5 && (1..=80).contains(&f.nodes) && (1..=150).contains(&f.edges))
                && matches!(f.direction.as_str(), "both" | "in" | "out"),
            "Invalid graph limits"
        );
        let query = f.path.to_lowercase();
        let matches = |id: &i64| {
            let n = &self.nodes[id];
            (f.package.is_empty() || f.package == n.package)
                && n.path.to_lowercase().contains(&query)
        };
        if f.overview {
            ensure!(
                f.center.is_none() && f.direction == "both",
                "Repository graph cannot have a center or direction filter"
            );
            self.overview(&f, matches, &mut result);
            return Ok(result);
        }
        let center = match f.center {
            Some(id) => {
                ensure!(self.nodes.contains_key(&id), "File expired");
                Some(id)
            }
            None => self
                .sites
                .iter()
                .filter(|s| s.target.is_some() && f.kind.is_none_or(|k| s.kind == k))
                .map(|s| {
                    if f.direction == "in" {
                        s.target.unwrap()
                    } else {
                        s.source
                    }
                })
                .find(matches)
                .or_else(|| self.nodes.keys().find(|id| matches(id)).copied()),
        };
        let mut queue = VecDeque::new();
        let mut ids = BTreeSet::new();
        let mut edges = BTreeMap::new();
        let mut truncated = false;
        if let Some(id) = center {
            ids.insert(id);
            queue.push_back((id, 0));
        }
        let mut adj = BTreeMap::<_, Vec<_>>::new();
        for s in &self.sites {
            if f.kind.is_some_and(|k| k != s.kind) {
                continue;
            }
            if let Some(t) = s.target {
                if f.direction != "in" {
                    adj.entry(s.source).or_default().push((t, s));
                }
                if f.direction != "out" {
                    adj.entry(t).or_default().push((s.source, s));
                }
            }
        }
        while let Some((v, d)) = queue.pop_front() {
            for &(w, s) in adj.get(&v).into_iter().flatten() {
                if edges.contains_key(&s.id) || !matches(&w) {
                    continue;
                }
                if d >= f.depth
                    || edges.len() >= f.edges
                    || ids.len() >= f.nodes && !ids.contains(&w)
                {
                    truncated = true;
                    continue;
                }
                edges.insert(s.id, s);
                if ids.insert(w) {
                    queue.push_back((w, d + 1))
                }
            }
        }
        let packages_truncated = self.graph_packages(&mut result);
        result["center"] = json!(center);
        result["nodes"] = json!(ids.iter().map(|id| &self.nodes[id]).collect::<Vec<_>>());
        result["edges"] = json!(edges.values().collect::<Vec<_>>());
        result["truncated"] = json!(truncated || packages_truncated);
        Ok(result)
    }

    fn graph_packages(&self, result: &mut Value) -> bool {
        let packages: BTreeSet<_> = self.nodes.values().map(|n| &n.package).collect();
        result["packages"] = json!(packages.iter().take(100).collect::<Vec<_>>());
        packages.len() > 100
    }

    fn overview(&self, f: &Filter, matches: impl Fn(&i64) -> bool, result: &mut Value) {
        let mut files: Vec<_> = self.nodes.keys().copied().filter(matches).collect();
        if let Some(browse) = &f.graph_browse {
            let offset = f.page * GRAPH_PAGE_SIZE;
            result["page_size"] = json!(GRAPH_PAGE_SIZE);
            match browse {
                GraphBrowse::Files => {
                    files.sort_unstable_by_key(|id| &self.nodes[id].path);
                    result["count"] = json!(files.len());
                    result["file_page"] = json!(files
                        .iter()
                        .skip(offset)
                        .take(GRAPH_PAGE_SIZE)
                        .map(|id| &self.nodes[id])
                        .collect::<Vec<_>>());
                }
                GraphBrowse::Links => {
                    let ids: BTreeSet<_> = files.into_iter().collect();
                    let mut count = 0;
                    let mut rows = Vec::new();
                    for site in &self.sites {
                        let Some(target) = site.target else {
                            continue;
                        };
                        if f.kind.is_some_and(|kind| kind != site.kind)
                            || !ids.contains(&site.source)
                            || !ids.contains(&target)
                        {
                            continue;
                        }
                        if (offset..offset + GRAPH_PAGE_SIZE).contains(&count) {
                            rows.push(json!({
                                "site": site,
                                "source": self.nodes[&site.source].path,
                                "target": self.nodes[&target].path
                            }));
                        }
                        count += 1;
                    }
                    result["count"] = json!(count);
                    result["link_page"] = json!(rows);
                }
            }
            return;
        }
        files.sort_unstable_by_key(|id| &self.nodes[id].path);
        let mut neighbors: BTreeMap<_, Vec<_>> = files.iter().map(|&id| (id, Vec::new())).collect();
        let links: Vec<_> = self
            .sites
            .iter()
            .filter_map(|site| {
                let target = site.target?;
                (f.kind.is_none_or(|kind| kind == site.kind)
                    && neighbors.contains_key(&site.source)
                    && neighbors.contains_key(&target))
                .then_some((site, target))
            })
            .collect();
        let ids: BTreeSet<_> = if files.len() <= f.nodes {
            files.iter().copied().collect()
        } else {
            for &(site, target) in &links {
                if site.source != target {
                    neighbors.get_mut(&site.source).unwrap().push(target);
                    neighbors.get_mut(&target).unwrap().push(site.source);
                }
            }
            sample_components(&files, &neighbors, f.nodes)
        };
        // A repeated reference must not crowd out a different dependency.
        let mut pairs = BTreeSet::new();
        let mut edges = Vec::new();
        let mut repeats = Vec::new();
        for &(site, target) in &links {
            if ids.contains(&site.source) && ids.contains(&target) {
                if pairs.insert((site.source, target)) {
                    edges.push(site);
                    if edges.len() == f.edges {
                        break;
                    }
                } else if repeats.len() < f.edges {
                    repeats.push(site);
                }
            }
        }
        edges.extend(repeats.into_iter().take(f.edges - edges.len()));
        let packages_truncated = self.graph_packages(result);
        result["center"] = Value::Null;
        result["filtered_files"] = json!(files.len());
        result["filtered_links"] = json!(links.len());
        result["nodes"] = json!(files
            .iter()
            .filter(|id| ids.contains(id))
            .map(|id| &self.nodes[id])
            .collect::<Vec<_>>());
        result["edges"] = json!(edges);
        result["truncated"] =
            json!(ids.len() < files.len() || edges.len() < links.len() || packages_truncated);
    }
}

fn sample_components(
    files: &[i64],
    neighbors: &BTreeMap<i64, Vec<i64>>,
    limit: usize,
) -> BTreeSet<i64> {
    let mut seen = BTreeSet::new();
    let mut components = VecDeque::new();
    // Visit linked components before isolated files so a small limit still shows dependencies.
    for &root in files.iter().filter(|id| !neighbors[id].is_empty()) {
        if !seen.insert(root) {
            continue;
        }
        let mut queue = VecDeque::from([root]);
        let mut sample = Vec::new();
        while let Some(id) = queue.pop_front() {
            if sample.len() < limit {
                sample.push(id);
            }
            queue.extend(neighbors[&id].iter().copied().filter(|id| seen.insert(*id)));
        }
        components.push_back(sample.into_iter());
    }
    let mut ids = BTreeSet::new();
    for component in &mut components {
        ids.extend(component.take((limit - ids.len()).min(2)));
    }
    // Give isolates space before filling the rest of the map with linked files.
    let mut isolated = files.iter().copied().filter(|id| !seen.contains(id));
    ids.extend(
        isolated
            .by_ref()
            .take((limit - ids.len()).min((limit / 4).max(1))),
    );
    while ids.len() < limit {
        let Some(mut component) = components.pop_front() else {
            ids.extend(isolated.take(limit - ids.len()));
            break;
        };
        if let Some(id) = component.next() {
            ids.insert(id);
            components.push_back(component);
        }
    }
    ids
}
