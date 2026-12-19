use crate::{Span, Symbol};
use anyhow::{ensure, Result};
use tree_sitter::{Node, Parser};

pub fn parse(text: &str) -> Result<(Vec<Symbol>, bool)> {
    let mut parser = Parser::new();
    parser.set_language(&tree_sitter_rust::LANGUAGE.into())?;
    let tree = parser
        .parse(text, None)
        .ok_or_else(|| anyhow::anyhow!("Parsing interrupted"))?;
    let root = tree.root_node();
    let mut out = vec![];
    visit(root, text, &mut vec![], &mut out, 0)?;
    Ok((out, root.has_error()))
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
