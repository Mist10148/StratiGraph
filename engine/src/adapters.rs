use crate::{
    parser::{self, Facts},
    syntax, Symbol, GRAMMAR,
};
use anyhow::Result;
use std::path::Path;
pub type Extraction = Result<(Vec<Symbol>, bool, Facts)>;
pub struct Adapter {
    pub language: &'static str,
    pub extensions: &'static [&'static str],
    pub grammar: &'static str,
    /// L0 discovery, L1 declarations, L2 syntax, L3 resolution, L4 specialized.
    pub levels: [&'static [&'static str]; 5],
    pub diagnostic: &'static str,
    pub(crate) extract: fn(&str) -> Extraction,
}
pub static REGISTRY: &[Adapter] = &[
    Adapter {
        language: "Rust",
        extensions: &["rs"],
        grammar: GRAMMAR,
        levels: [
            &["UTF-8 source"],
            &[
                "function", "method", "test", "struct", "enum", "module", "trait",
            ],
            &["imports", "call sites", "line counts", "decision counts"],
            &["lexical functions", "direct module imports"],
            &[],
        ],
        diagnostic: "syntax errors, partial results",
        extract: parser::extract,
    },
    syntax_adapter("Python", &["py"], "tree-sitter-python@0.25.0", |s| {
        syntax::extract(s, tree_sitter_python::LANGUAGE.into())
    }),
    syntax_adapter(
        "JavaScript",
        &["js", "mjs", "cjs", "jsx"],
        "tree-sitter-javascript@0.25.0",
        |s| syntax::extract(s, tree_sitter_javascript::LANGUAGE.into()),
    ),
    syntax_adapter(
        "TypeScript",
        &["ts", "mts", "cts"],
        "tree-sitter-typescript@0.23.2",
        |s| syntax::extract(s, tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into()),
    ),
    syntax_adapter("TypeScript", &["tsx"], "tree-sitter-tsx@0.23.2", |s| {
        syntax::extract(s, tree_sitter_typescript::LANGUAGE_TSX.into())
    }),
];
const fn syntax_adapter(
    language: &'static str,
    extensions: &'static [&'static str],
    grammar: &'static str,
    extract: fn(&str) -> Extraction,
) -> Adapter {
    Adapter {
        language,
        extensions,
        grammar,
        levels: [
            &["UTF-8 source"],
            &["class", "function", "method", "import alias"],
            &["imports", "calls"],
            &[],
            &[],
        ],
        diagnostic: "syntax errors, partial results",
        extract,
    }
}
pub fn versions() -> String {
    REGISTRY
        .iter()
        .map(|a| a.grammar)
        .collect::<Vec<_>>()
        .join(", ")
}
pub fn detect(path: &Path) -> Option<&'static Adapter> {
    let ext = path.extension()?.to_str()?;
    REGISTRY.iter().find(|a| a.extensions.contains(&ext))
}
#[test]
fn registry_contract() {
    let mut seen = std::collections::HashSet::new();
    for a in REGISTRY {
        for ext in a.extensions {
            assert!(seen.insert(*ext));
            assert_eq!(
                detect(Path::new(&format!("sample.{ext}")))
                    .unwrap()
                    .language,
                a.language
            );
        }
        assert!(!a.grammar.is_empty() && !a.diagnostic.is_empty());
        let (sample, invalid) = match a.language {
            "Rust" => ("// π\r\nfn sample() {}", "fn {"),
            "Python" => ("#  π\r\ndef sample(): pass", "def ("),
            "JavaScript" | "TypeScript" => ("// π\r\nfunction sample() {}", "function {"),
            _ => panic!("Adapter requires a labeled contract case"),
        };
        let (symbols, bad, _) = (a.extract)(sample).unwrap();
        assert!(!bad);
        assert_eq!(symbols.len(), 1);
        let s = &symbols[0];
        assert_eq!(s.name, "sample");
        assert_eq!(s.span.line, 2);
        assert_eq!(s.span.start, 7);
        assert_eq!(s.span.end, sample.len());
        assert!(a.levels[1].contains(&s.kind.as_str()));
        assert!((a.extract)(invalid).unwrap().1);
    }
    assert!(detect(Path::new("README.md")).is_none());
}
