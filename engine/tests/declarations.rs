mod common;
use common::*;
#[test]
fn declarations() {
    let folder = tempfile::tempdir().unwrap();
    fixture(folder.path());
    let before = fingerprints(folder.path());
    let (symbols, error) = strata::parse(SAMPLE).unwrap();
    assert!(!error);
    let expected = [
        ("a", "module", "mod a { pub fn parse() {} }"),
        ("a::parse", "function", "pub fn parse() {}"),
        ("b", "module", "mod b { fn parse() {} }"),
        ("b::parse", "function", "fn parse() {}"),
        ("Boxed", "struct", "struct Boxed;"),
        ("Mode", "enum", "enum Mode { One }"),
        ("Read", "trait", "trait Read { fn read(); }"),
        ("Read::read", "method", "fn read();"),
        ("Boxed::run", "method", "fn run(\r\n &self) {}"),
        ("works", "test", "fn works() {}"),
    ];
    assert_eq!(symbols.len(), expected.len());
    for (s, (name, kind, source)) in symbols.iter().zip(expected) {
        assert_eq!(
            (&*s.qualified, &*s.kind, &SAMPLE[s.span.start..s.span.end]),
            (name, kind, source)
        );
    }
    assert_eq!(symbols[0].span.start, 7);
    let (partial, error) = strata::parse("fn valid() {}\nfn broken(").unwrap();
    assert!(error && partial[0].name == "valid");
    assert_eq!(before, fingerprints(folder.path()));
}
