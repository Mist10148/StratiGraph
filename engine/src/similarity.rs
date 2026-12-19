use crate::{scan::Document, Span};
use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use tree_sitter::Node;
#[derive(Debug, Serialize, Deserialize)]
pub struct Fragment {
    tokens: Vec<u16>,
    span: Span,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Pair {
    pub left: i64,
    pub right: i64,
    pub spans: [Span; 2],
    pub intersection: usize,
    pub union: usize,
    pub score: f64,
    pub threshold: f64,
}
pub const RULE: &str = "rust.shingles.v1";
fn leaves(n: Node, out: &mut Vec<u16>) {
    if out.len() > 4096
        || matches!(
            n.kind(),
            "line_comment"
                | "block_comment"
                | "use_declaration"
                | "attribute_item"
                | "inner_attribute_item"
        )
    {
        return;
    }
    if n.child_count() == 0 {
        out.push(n.kind_id());
        return;
    }
    let mut c = n.walk();
    for child in n.children(&mut c) {
        leaves(child, out)
    }
}
pub fn fragment(root: Node, len: usize) -> Option<Fragment> {
    let mut tokens = vec![];
    leaves(root, &mut tokens);
    (45..=4096).contains(&tokens.len()).then_some(Fragment {
        tokens,
        span: Span {
            start: 0,
            end: len,
            line: 1,
            column: 1,
        },
    })
}
// The inverted index only nominates pairs. Compare the complete sets, without hashing.
type Shingle = [u16; 5];
pub fn compare(
    docs: &[(i64, Document)],
    mut check: impl FnMut() -> Result<()>,
) -> Result<(Vec<Pair>, bool)> {
    let mut prior: Vec<(i64, &Span, BTreeSet<Shingle>)> = vec![];
    let mut index: BTreeMap<Shingle, Vec<usize>> = BTreeMap::new();
    let mut pairs = vec![];
    for (file, d) in docs {
        let Some(fragment) = &d.facts.fragment else {
            continue;
        };
        check()?;
        let set: BTreeSet<Shingle> = fragment
            .tokens
            .windows(5)
            .map(|w| w.try_into().unwrap())
            .collect();
        if set.len() < 24 {
            continue;
        }
        if prior.len() >= 128 {
            return Ok((pairs, true));
        }
        let candidates: BTreeSet<_> = set
            .iter()
            .filter_map(|k| index.get(k))
            .flatten()
            .copied()
            .collect();
        for i in candidates {
            check()?;
            let (left, span, other) = &prior[i];
            if other.len().min(set.len()) * 5 < other.len().max(set.len()) * 4 {
                continue;
            }
            let intersection = other.intersection(&set).count();
            let union = other.len() + set.len() - intersection;
            if intersection * 5 >= union * 4 {
                if pairs.len() == 500 {
                    return Ok((pairs, true));
                }
                pairs.push(Pair {
                    left: *left,
                    right: *file,
                    spans: [(*span).clone(), fragment.span.clone()],
                    intersection,
                    union,
                    score: intersection as f64 / union as f64,
                    threshold: 0.8,
                });
            }
        }
        for k in &set {
            index.entry(*k).or_default().push(prior.len())
        }
        prior.push((*file, &fragment.span, set));
    }
    Ok((pairs, false))
}
