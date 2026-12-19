use crate::{analysis::Analysis, Kind};
use anyhow::{ensure, Result};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
#[derive(Debug, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Filter {
    pub center: Option<i64>,
    pub depth: usize,
    pub nodes: usize,
    pub edges: usize,
    pub direction: String,
    pub kind: Option<Kind>,
    pub path: String,
    pub package: String,
    pub page: usize,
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
        if f.depth == 0 {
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
            f.depth <= 5
                && (1..=80).contains(&f.nodes)
                && (1..=150).contains(&f.edges)
                && matches!(f.direction.as_str(), "both" | "in" | "out"),
            "Invalid graph limits"
        );
        let query = f.path.to_lowercase();
        let matches = |id: &i64| {
            let n = &self.nodes[id];
            (f.package.is_empty() || f.package == n.package)
                && n.path.to_lowercase().contains(&query)
        };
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
        let packages: BTreeSet<_> = self.nodes.values().map(|n| &n.package).collect();
        result["packages"] = json!(packages.iter().take(100).collect::<Vec<_>>());
        result["center"] = json!(center);
        result["nodes"] = json!(ids.iter().map(|id| &self.nodes[id]).collect::<Vec<_>>());
        result["edges"] = json!(edges.values().collect::<Vec<_>>());
        result["truncated"] = json!(truncated || packages.len() > 100);
        Ok(result)
    }
}
