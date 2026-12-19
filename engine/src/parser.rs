use crate::{Span, Symbol};
use anyhow::{ensure, Result};
use tree_sitter::{Node, Parser};

pub fn parse(text: &str) -> Result<(Vec<Symbol>, bool)> {
    let (symbols, errors, _) = extract(text)?;
    Ok((symbols, errors))
}
pub(crate) fn extract(text: &str) -> Result<(Vec<Symbol>, bool, Facts)> {
    let mut parser = Parser::new();
    parser.set_language(&tree_sitter_rust::LANGUAGE.into())?;
    let tree = parser
        .parse(text, None)
        .ok_or_else(|| anyhow::anyhow!("Parsing interrupted"))?;
    let root = tree.root_node();
    let mut out = vec![];
    visit(root, text, &mut vec![], &mut out, 0)?;
    let mut facts = Facts::default();
    if !root.has_error() {
        facts.fragment = crate::similarity::fragment(root, text.len());
    }
    collect(root, text, "", "", &mut facts)?;
    let mut bytes = text.as_bytes().to_vec();
    for range in facts.comments.drain(..) {
        for c in &mut bytes[range] {
            if *c != b'\n' {
                *c = b' '
            }
        }
    }
    let lines = text.lines().count();
    let blank = text.lines().filter(|l| l.trim().is_empty()).count();
    let code = std::str::from_utf8(&bytes)?
        .lines()
        .filter(|l| !l.trim().is_empty())
        .count();
    let valid = !root.has_error();
    facts.metrics = crate::Metrics {
        physical: lines,
        blank,
        code: valid.then_some(code),
        comment: valid.then_some(lines - blank - code),
        complexity: valid.then_some(1 + facts.decisions),
    };
    Ok((out, root.has_error(), facts))
}

fn visit(
    node: Node<'_>,
    text: &str,
    scope: &mut Vec<String>,
    out: &mut Vec<Symbol>,
    depth: usize,
) -> Result<()> {
    ensure!(
        depth < 128 && out.len() < 20000,
        "Syntax depth or symbol limit reached"
    );
    let kind = match node.kind() {
        "mod_item" => "module",
        "struct_item" => "struct",
        "enum_item" => "enum",
        "trait_item" => "trait",
        "function_item" | "function_signature_item" => {
            if node
                .prev_named_sibling()
                .is_some_and(|n| n.kind() == "attribute_item" && &text[n.byte_range()] == "#[test]")
            {
                "test"
            } else if node
                .parent()
                .and_then(|n| n.parent())
                .is_some_and(|n| matches!(n.kind(), "impl_item" | "trait_item"))
            {
                "method"
            } else {
                "function"
            }
        }
        "impl_item" => "impl",
        _ => "",
    };
    let before = scope.len();
    if !kind.is_empty() {
        let field = if kind == "impl" { "type" } else { "name" };
        if let Some(n) = node.child_by_field_name(field).filter(|n| !n.is_missing()) {
            let name = &text[n.byte_range()];
            ensure!(name.len() <= 512, "Declaration name too long");
            scope.push(name.into());
            if kind != "impl" {
                let start = node.start_byte();
                let end = node.end_byte();
                ensure!(text.get(start..end).is_some(), "Invalid source span");
                let pos = node.start_position();
                let column = text[start - pos.column..start].chars().count() + 1;
                let qualified = scope.join("::");
                ensure!(qualified.len() <= 2048, "Scope too long");
                out.push(Symbol {
                    name: name.into(),
                    qualified,
                    kind: kind.into(),
                    span: Span {
                        start,
                        end,
                        line: pos.row + 1,
                        column,
                    },
                });
            }
        }
    }
    let mut cursor = node.walk();
    for child in node.named_children(&mut cursor) {
        visit(child, text, scope, out, depth + 1)?;
    }
    scope.truncate(before);
    Ok(())
}

use crate::Kind;
#[derive(Default, Debug, serde::Serialize, serde::Deserialize)]
pub struct Facts {
    pub metrics: crate::Metrics,
    pub fragment: Option<crate::similarity::Fragment>,
    comments: Vec<std::ops::Range<usize>>,
    decisions: usize,
    pub sites: Vec<RawSite>,
    pub modules: Vec<String>,
    pub opaque: bool,
    pub visible: std::collections::HashSet<usize>,
    pub blocked: std::collections::HashSet<String>,
    pub shadows: std::collections::HashSet<String>,
}
#[derive(Debug, serde::Serialize, serde::Deserialize)]
pub struct RawSite {
    pub scope: String,
    pub owner: String,
    pub path: String,
    pub alias: String,
    pub kind: Kind,
    pub span: Span,
    pub reason: Option<String>,
}
fn attributed(n: Node) -> bool {
    let mut prev = n.prev_named_sibling();
    while let Some(p) = prev {
        match p.kind() {
            "attribute_item" => return true,
            "line_comment" | "block_comment" => prev = p.prev_named_sibling(),
            _ => break,
        }
    }
    false
}
fn use_leaves<'a>(
    n: Node<'a>,
    text: &str,
    prefix: String,
    out: &mut Vec<(Node<'a>, String)>,
) -> Result<()> {
    ensure!(
        out.len() < 20000 && prefix.len() <= 512,
        "Import limit reached"
    );
    match n.kind() {
        "scoped_use_list" => {
            if let (Some(path), Some(list)) =
                (n.child_by_field_name("path"), n.child_by_field_name("list"))
            {
                use_leaves(
                    list,
                    text,
                    format!("{prefix}{}::", &text[path.byte_range()]),
                    out,
                )?;
            } else {
                out.push((n, prefix))
            }
        }
        "use_list" => {
            let mut c = n.walk();
            for child in n.named_children(&mut c) {
                use_leaves(child, text, prefix.clone(), out)?
            }
        }
        "line_comment" | "block_comment" => {}
        _ => out.push((n, prefix)),
    }
    Ok(())
}
fn collect(n: Node, text: &str, scope: &str, owner: &str, f: &mut Facts) -> Result<()> {
    let field = |key: &str| n.child_by_field_name(key);
    let value = |node: Node| &text[node.byte_range()];
    let name = field("name").map(value).unwrap_or("");
    let full = if scope.is_empty() {
        name.into()
    } else {
        format!("{scope}::{name}")
    };
    let mut here = scope;
    let mut caller = owner;
    match n.kind() {
        "line_comment" | "block_comment" => {
            f.comments.push(n.byte_range());
            return Ok(());
        }
        "if_expression" | "while_expression" | "for_expression" | "match_arm" => f.decisions += 1,
        _ => {}
    }
    match n.kind() {
        "macro_invocation"
            if n.parent()
                .is_some_and(|p| matches!(p.kind(), "source_file" | "declaration_list")) =>
        {
            f.opaque = true;
        }
        "mod_item" => {
            if attributed(n) || !owner.is_empty() {
                f.blocked.insert(full.clone());
            }
            if field("body").is_none() {
                f.modules.push(full.clone())
            }
            here = &full;
        }
        "struct_item" | "enum_item" | "trait_item" => {
            if value(n).starts_with("pub ") || value(n).starts_with("pub(crate) ") {
                f.visible.insert(n.start_byte());
            }
            if attributed(n) || !owner.is_empty() {
                f.blocked.insert(full.clone());
            }
        }
        "function_item" => {
            if value(n).starts_with("pub ") || value(n).starts_with("pub(crate) ") {
                f.visible.insert(n.start_byte());
            }
            if attributed(n) || !owner.is_empty() {
                f.blocked.insert(full.clone());
            }
            caller = &full;
        }
        "parameter" | "let_declaration" | "closure_parameters" | "for_expression"
        | "let_condition" | "match_pattern" => {
            for part in value(field("pattern").unwrap_or(n))
                .split(|c: char| !c.is_alphanumeric() && c != '_')
                .filter(|x| !x.is_empty())
            {
                ensure!(f.shadows.len() < 50000, "Binding limit reached");
                f.shadows.insert(format!("{owner}/{part}"));
            }
        }
        "use_declaration" | "call_expression" | "macro_invocation" => {
            ensure!(f.sites.len() < 20000, "Reference limit reached");
            let (kind, key) = match n.kind() {
                "use_declaration" => (Kind::Imports, "argument"),
                "macro_invocation" => (Kind::Macro, "macro"),
                _ => (Kind::Calls, "function"),
            };
            let mut leaves = vec![];
            if let Some(site) = field(key) {
                if kind == Kind::Imports {
                    use_leaves(site, text, String::new(), &mut leaves)?
                } else {
                    leaves.push((site, String::new()))
                }
            }
            for (site, prefix) in leaves {
                ensure!(f.sites.len() < 20000, "Reference limit reached");
                let path = site
                    .child_by_field_name("path")
                    .filter(|_| site.kind() == "use_as_clause")
                    .unwrap_or(site);
                let simple = matches!(
                    site.kind(),
                    "identifier" | "scoped_identifier" | "use_as_clause"
                ) && path.end_byte() - path.start_byte() <= 512
                    && value(path).split("::").all(|p| {
                        !p.is_empty() && p.chars().all(|c| c.is_alphanumeric() || c == '_')
                    });
                let label = if simple
                    && prefix
                        .chars()
                        .all(|c| c.is_alphanumeric() || matches!(c, '_' | ':'))
                {
                    format!("{prefix}{}", value(path))
                } else {
                    String::new()
                };
                let alias = site
                    .child_by_field_name("alias")
                    .map(value)
                    .unwrap_or(label.rsplit("::").next().unwrap_or(""));
                let reason = if kind == Kind::Macro {
                    Some("macro expansion unavailable")
                } else if label.is_empty() {
                    Some("dynamic dispatch or unsupported syntax")
                } else if attributed(n) || kind == Kind::Imports && !owner.is_empty() {
                    Some("conditional or block-local binding")
                } else {
                    None
                };
                let pos = site.start_position();
                let start = site.start_byte();
                f.sites.push(RawSite {
                    scope: scope.into(),
                    owner: owner.into(),
                    kind,
                    alias: alias.chars().take(512).collect(),
                    path: label,
                    reason: reason.map(String::from),
                    span: Span {
                        start,
                        end: site.end_byte(),
                        line: pos.row + 1,
                        column: text[start - pos.column..start].chars().count() + 1,
                    },
                });
            }
            if kind != Kind::Calls {
                return Ok(());
            }
        }
        _ => {}
    }
    let mut cursor = n.walk();
    for child in n.named_children(&mut cursor) {
        collect(child, text, here, caller, f)?;
    }
    Ok(())
}
#[test]
fn scoped_sites() {
    let text = "mod m { use crate::p::run as go; fn f(x:X){ /* π */ go(); x.go(); make!(); }}";
    let (_, bad, f) = extract(text).unwrap();
    assert!(!bad);
    assert_eq!(f.sites.len(), 4);
    let s = &f.sites[1];
    assert_eq!((&*s.scope, &*s.owner, &*s.path), ("m", "m::f", "go"));
    assert_eq!(&text[s.span.start..s.span.end], "go");
    assert_eq!(f.sites[0].alias, "go");
    assert!(f.sites[2..].iter().all(|s| s.reason.is_some()));
}

#[test]
fn line_and_branch_oracle() {
    let text="// π\r\n\r\n/* a\nb */ fn x(){ // code\n if true {} while false {} for a in b {}\n match x {1=>(),_=>()}\n}";
    let m = extract(text).unwrap().2.metrics;
    assert_eq!(
        (m.physical, m.code, m.comment, m.blank, m.complexity),
        (7, Some(4), Some(2), 1, Some(6))
    );
    assert_eq!(extract("fn {").unwrap().2.metrics.complexity, None);
    assert_eq!(extract("").unwrap().2.metrics.physical, 0);
}
