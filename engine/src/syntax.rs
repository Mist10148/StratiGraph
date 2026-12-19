use crate::{
    adapters::Extraction,
    parser::{Facts, RawSite},
    Kind, Span, Symbol,
};
use anyhow::{ensure, Result};
use tree_sitter::{Language, Node, Parser};
pub fn extract(text: &str, grammar: Language) -> Extraction {
    let mut parser = Parser::new();
    parser.set_language(&grammar)?;
    let tree = parser
        .parse(text, None)
        .ok_or_else(|| anyhow::anyhow!("Parsing interrupted"))?;
    let root = tree.root_node();
    let mut symbols = vec![];
    let mut facts = Facts::default();
    facts.metrics.physical = text.lines().count();
    facts.metrics.blank = text.lines().filter(|l| l.trim().is_empty()).count();
    visit(root, text, &mut vec![], &mut symbols, &mut facts, 0)?;
    Ok((symbols, root.has_error(), facts))
}
fn span(n: Node, text: &str) -> Span {
    let pos = n.start_position();
    let start = n.start_byte();
    Span {
        start,
        end: n.end_byte(),
        line: pos.row + 1,
        column: text[start - pos.column..start].chars().count() + 1,
    }
}
fn visit(
    n: Node,
    text: &str,
    scope: &mut Vec<String>,
    symbols: &mut Vec<Symbol>,
    facts: &mut Facts,
    depth: usize,
) -> Result<()> {
    ensure!(
        depth < 128 && symbols.len() < 20000 && facts.sites.len() < 20000,
        "Syntax or extraction limit reached"
    );
    let before = scope.len();
    let kind = match n.kind() {
        "class_definition" | "class_declaration" | "abstract_class_declaration" => "class",
        "function_definition" | "function_declaration" | "generator_function_declaration" => {
            "function"
        }
        "method_definition" => "method",
        "aliased_import" | "import_specifier" => "import alias",
        _ => "",
    };
    if !kind.is_empty() {
        let field = if kind == "import alias" {
            "alias"
        } else {
            "name"
        };
        if let Some(id) = n.child_by_field_name(field).filter(|id| {
            matches!(
                id.kind(),
                "identifier" | "property_identifier" | "type_identifier"
            ) && !id.is_missing()
        }) {
            let name = &text[id.byte_range()];
            ensure!(name.len() <= 512, "Name too long");
            scope.push(name.into());
            let qualified = scope.join("::");
            ensure!(qualified.len() <= 2048, "Scope too long");
            symbols.push(Symbol {
                name: name.into(),
                kind: kind.into(),
                qualified,
                span: span(n, text),
            });
        }
    }
    // These languages expose syntax only. Never pass a name to Rust lookup.
    let site = match n.kind() {
        "import_statement" | "import_from_statement" => Some((Kind::Imports, n)),
        "call" | "call_expression" => n.child_by_field_name("function").map(|f| (Kind::Calls, f)),
        _ => None,
    };
    if let Some((kind, token)) = site {
        let reason = match token.kind() {
            "attribute" | "member_expression" => "dynamic attribute or method",
            "import" => "dynamic import",
            _ if kind == Kind::Imports && text[token.byte_range()].starts_with("import type ") => {
                "type-only import"
            }
            _ => "syntax only, resolution unavailable",
        };
        let path = if token.kind() == "identifier" && token.byte_range().len() <= 512 {
            text[token.byte_range()].into()
        } else {
            String::new()
        };
        facts.sites.push(RawSite {
            scope: scope.join("::"),
            owner: scope.join("::"),
            kind,
            path,
            alias: String::new(),
            reason: Some(reason.into()),
            span: span(token, text),
        });
    }
    let mut cursor = n.walk();
    for child in n.named_children(&mut cursor) {
        visit(child, text, scope, symbols, facts, depth + 1)?
    }
    scope.truncate(before);
    Ok(())
}
