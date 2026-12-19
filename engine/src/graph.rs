use crate::{resolver::Site, Kind};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
#[derive(Default)]
pub struct Graph {
    pub outgoing: BTreeMap<i64, BTreeMap<i64, i64>>,
    pub incoming: BTreeMap<i64, BTreeSet<i64>>,
}
pub struct Cycle {
    pub members: Vec<i64>,
    pub evidence: Vec<i64>,
}
impl Graph {
    pub fn imports(nodes: impl Iterator<Item = i64>, sites: &[Site]) -> Self {
        let mut graph = Self::default();
        for id in nodes {
            graph.outgoing.entry(id).or_default();
            graph.incoming.entry(id).or_default();
        }
        for s in sites {
            if let (Kind::Imports, Some(to)) = (s.kind, s.target) {
                graph
                    .outgoing
                    .entry(s.source)
                    .or_default()
                    .entry(to)
                    .or_insert(s.id);
                graph.incoming.entry(to).or_default().insert(s.source);
            }
        }
        graph
    }
    // Iterative Kosaraju avoids consuming the worker stack on long chains.
    pub fn cycles(&self) -> Vec<Cycle> {
        let mut order = vec![];
        let mut seen = BTreeSet::new();
        for &root in self.outgoing.keys() {
            let mut stack = vec![(root, false)];
            while let Some((v, exit)) = stack.pop() {
                if exit {
                    order.push(v)
                } else if seen.insert(v) {
                    stack.push((v, true));
                    stack.extend(self.outgoing[&v].keys().map(|&w| (w, false)));
                }
            }
        }
        let mut cycles = vec![];
        while let Some(root) = order.pop() {
            if !seen.remove(&root) {
                continue;
            }
            let mut stack = vec![root];
            let mut members = vec![];
            while let Some(v) = stack.pop() {
                members.push(v);
                for &w in &self.incoming[&v] {
                    if seen.remove(&w) {
                        stack.push(w)
                    }
                }
            }
            if members.len() > 1 || self.outgoing[&root].contains_key(&root) {
                members.sort_unstable();
                let evidence = self.witness(&members);
                cycles.push(Cycle { members, evidence });
            }
        }
        cycles
    }
    fn witness(&self, members: &[i64]) -> Vec<i64> {
        let start = members[0];
        let mut queue = VecDeque::from([start]);
        let mut prev = BTreeMap::new();
        while let Some(v) = queue.pop_front() {
            for (&w, &id) in &self.outgoing[&v] {
                if w == start {
                    if v == start && members.len() > 1 {
                        continue;
                    }
                    let mut path = vec![id];
                    let mut cursor = v;
                    while cursor != start {
                        let (parent, edge) = prev[&cursor];
                        path.push(edge);
                        cursor = parent
                    }
                    path.reverse();
                    return path;
                }
                if members.binary_search(&w).is_ok() && !prev.contains_key(&w) {
                    prev.insert(w, (v, id));
                    queue.push_back(w)
                }
            }
        }
        unreachable!("SCC must contain a return path")
    }
}
#[test]
fn dependency_oracle() {
    use crate::Span;
    let mut sites = vec![];
    for (a, b) in [(1, 2), (2, 1), (3, 1), (3, 1), (4, 4), (5, 3)] {
        sites.push(Site {
            id: sites.len() as i64 + 1,
            source: a,
            target: Some(b),
            kind: if a == 5 { Kind::Calls } else { Kind::Imports },
            scope: String::new(),
            owner: String::new(),
            name: String::new(),
            rule: String::new(),
            status: "resolved".into(),
            reason: String::new(),
            candidates: vec![],
            span: Span {
                line: 1,
                column: 1,
                start: 0,
                end: 1,
            },
        });
    }
    for kind in ["Contains", "CoChangedWith"] {
        assert!(serde_json::from_value::<Kind>(serde_json::json!(kind)).is_err())
    }
    let g = Graph::imports(1..=5, &sites);
    assert_eq!(g.incoming[&1], BTreeSet::from([2, 3]));
    assert_eq!(g.outgoing[&3].len(), 1);
    assert!(g.outgoing[&5].is_empty());
    let mut cycles = g.cycles();
    cycles.sort_by_key(|c| c.members[0]);
    assert_eq!(cycles.len(), 2);
    assert_eq!(cycles[0].members, [1, 2]);
    assert_eq!(cycles[0].evidence, [1, 2]);
    assert_eq!(cycles[1].evidence, [5]);
}
