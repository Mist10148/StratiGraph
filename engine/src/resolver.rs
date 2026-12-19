use crate::{scan::Document, Kind, Span};
use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
pub const RULE: &str = "rust.scope.v1";
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Target {
    pub file: i64,
    pub symbol: String,
    pub span: Span,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Site {
    pub id: i64,
    pub source: i64,
    pub kind: Kind,
    pub scope: String,
    pub owner: String,
    pub name: String,
    pub span: Span,
    pub rule: String,
    pub status: String,
    pub reason: String,
    pub candidates: Vec<Target>,
    pub target: Option<i64>,
}
fn join(a: &str, b: &str) -> String {
    if b.is_empty() {
        return a.into();
    }
    if a.is_empty() {
        b.into()
    } else {
        format!("{a}::{b}")
    }
}
fn key(module: &str, path: &str, import: bool) -> Option<String> {
    if let Some(p) = path.strip_prefix("crate::") {
        return Some(p.into());
    }
    if let Some(p) = path.strip_prefix("self::") {
        return Some(join(module, p));
    }
    if let Some(p) = path.strip_prefix("super::") {
        return (!module.is_empty()).then(|| join(module.rsplit_once("::").map_or("", |x| x.0), p));
    }
    (!import || module.is_empty() && path.contains("::")).then(|| join(module, path))
}
struct Def {
    function: bool,
    target: Target,
    public: bool,
    module: String,
    blocked: bool,
}
type Names = HashMap<String, Vec<Def>>;
// Link direct sibling modules only when exactly one crate root declares them.
pub fn resolve(docs: &[(i64, Document)], mut emit: impl FnMut(Site) -> Result<()>) -> Result<()> {
    let mut roots: HashMap<&str, Vec<&Document>> = HashMap::new();
    let split = |d: &Document| {
        let (dir, file) = d.path.rsplit_once('/').unwrap_or(("", &d.path));
        (
            dir.to_owned(),
            file.strip_suffix(".rs").unwrap_or(file).to_owned(),
        )
    };
    for (_, d) in docs {
        let (dir, name) = d.path.rsplit_once('/').unwrap_or(("", &d.path));
        if matches!(name, "lib.rs" | "main.rs") {
            roots.entry(dir).or_default().push(d)
        }
    }
    let location = |d: &Document| {
        let (dir, name) = split(d);
        if let Some([root]) = roots.get(dir.as_str()).map(Vec::as_slice) {
            if !root.errors
                && (std::ptr::eq(*root, d)
                    || root.facts.modules.iter().filter(|m| **m == name).count() == 1
                        && !root.facts.blocked.contains(&name))
            {
                return (
                    root.path.clone(),
                    if std::ptr::eq(*root, d) {
                        String::new()
                    } else {
                        name
                    },
                    true,
                );
            }
        }
        (d.path.clone(), String::new(), false)
    };
    let mut table: HashMap<String, Names> = HashMap::new();
    for (id, d) in docs {
        let (krate, prefix, _) = location(d);
        let names = table.entry(krate).or_default();
        for s in &d.symbols {
            if !d.path.ends_with(".rs")
                || !matches!(s.kind.as_str(), "function" | "struct" | "enum" | "trait")
            {
                continue;
            }
            let qualified = join(&prefix, &s.qualified);
            let module = qualified.rsplit_once("::").map_or("", |x| x.0).to_owned();
            let blocked = d.errors
                || d.facts.opaque
                || s.qualified
                    .match_indices("::")
                    .map(|(i, _)| &s.qualified[..i])
                    .chain([s.qualified.as_str()])
                    .any(|q| d.facts.blocked.contains(q));
            names.entry(qualified).or_default().push(Def {
                function: s.kind == "function",
                module,
                public: d.facts.visible.contains(&s.span.start),
                blocked,
                target: Target {
                    file: *id,
                    symbol: s.qualified.clone(),
                    span: s.span.clone(),
                },
            });
        }
    }
    let mut id = 0;
    for (source, d) in docs {
        let (krate, prefix, linked) = location(d);
        let names = &table[&krate];
        let mut aliases: HashMap<_, Vec<_>> = HashMap::new();
        let mut wildcards = std::collections::HashSet::new();
        for s in &d.facts.sites {
            if s.kind == Kind::Imports {
                if s.path.is_empty() {
                    wildcards.insert(&s.scope);
                }
                aliases.entry((&s.scope, &s.alias)).or_default().push(s);
            }
        }
        for s in &d.facts.sites {
            id += 1;
            ensure!(id <= 250000, "Snapshot reference limit reached");
            let module = join(&prefix, &s.scope);
            let import = s.kind == Kind::Imports;
            let mut reason = s.reason.as_deref();
            if s.scope
                .match_indices("::")
                .map(|(i, _)| &s.scope[..i])
                .chain([s.scope.as_str(), s.owner.as_str()])
                .any(|q| d.facts.blocked.contains(q))
            {
                reason = Some("conditional or unsupported enclosing scope");
            }
            let mut method = if import {
                "explicit import"
            } else {
                "lexical path"
            };
            let mut defs = vec![];
            let mut lookup = |path: &str, is_import: bool| {
                if !linked
                    && (path.starts_with("crate::")
                        || path.starts_with("super::") && module.is_empty())
                {
                    return false;
                }
                let Some(items) = key(&module, path, is_import).and_then(|k| names.get(&k)) else {
                    return false;
                };
                defs.extend(items.iter().take(9));
                true
            };
            if reason.is_none() {
                let local = lookup(&s.path, import);
                if !import {
                    if let Some(bindings) = aliases.get(&(&s.scope, &s.path)) {
                        method = "import binding";
                        if local || bindings.len() != 1 {
                            reason = Some("ambiguous binding")
                        }
                        for b in bindings.iter().take(8) {
                            if b.reason.is_some() || !lookup(&b.path, true) {
                                reason = Some("unsupported import")
                            }
                        }
                    }
                    if wildcards.contains(&s.scope)
                        || d.facts.shadows.contains(&format!("{}/{}", s.owner, s.path))
                    {
                        reason = Some("possible shadow or wildcard")
                    }
                }
            }
            if d.facts.opaque {
                reason = Some("item macro may affect scope")
            }
            if d.errors {
                reason = Some("syntax errors")
            }
            if reason.is_none() {
                reason = match defs.as_slice() {
                    [] => Some("external or outside supported scope"),
                    [one] if !import && !one.function => Some("not a free function"),
                    [one] if one.blocked => Some("conditional or unsupported declaration"),
                    [one]
                        if !one.public
                            && one.module != module
                            && !one.module.is_empty()
                            && !module.starts_with(&format!("{}::", one.module)) =>
                    {
                        Some("visibility uncertain")
                    }
                    [one]
                        if one.module.rsplit_once("::").is_some_and(|(parent, _)| {
                            module != parent && !module.starts_with(&format!("{parent}::"))
                        }) =>
                    {
                        Some("nested module visibility uncertain")
                    }
                    [_] => None,
                    _ => Some("ambiguous declarations"),
                }
            }
            let target = if reason.is_none() {
                Some(defs[0].target.file)
            } else {
                None
            };
            emit(Site {
                id,
                source: *source,
                scope: s.scope.clone(),
                owner: s.owner.clone(),
                kind: s.kind,
                name: s.path.clone(),
                span: s.span.clone(),
                rule: if d.path.ends_with(".rs") {
                    RULE
                } else {
                    "syntax.only.v1"
                }
                .into(),
                status: if target.is_some() {
                    "resolved"
                } else {
                    "unresolved"
                }
                .into(),
                reason: reason.unwrap_or(method).into(),
                candidates: defs.into_iter().take(8).map(|d| d.target.clone()).collect(),
                target,
            })?;
        }
    }
    Ok(())
}
