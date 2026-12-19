use anyhow::Result;
use strata::{
    resolver::resolve,
    scan::{self, Document, Sink},
    Config, Report,
};
#[derive(Default)]
struct Input(Vec<(i64, Document)>);
impl Sink for Input {
    fn progress(&mut self, _: &Report) -> Result<()> {
        Ok(())
    }
    fn write(&mut self, d: Document) -> Result<()> {
        self.0.push((self.0.len() as i64 + 1, d));
        Ok(())
    }
}
#[test]
fn labeled_sites() -> Result<()> {
    let dir = tempfile::tempdir()?;
    for (file,text) in [
 ("a.rs","use crate::b::go as run; fn local() {} fn use_it(){run(); local(); other(); x.go(); make!();} fn shadow(local: fn()){ local(); }"),
 ("b.rs","pub fn go(){} fn other(){}"),
 ("lib.rs","mod a; mod b; fn dup(){} fn dup(){} fn check(){dup(); external::run();} mod nested{fn go(){} fn local(){go();}}")
 ]{std::fs::write(dir.path().join(file),text)?}
    let mut input = Input::default();
    scan::scan(&scan::root(dir.path())?, &Config::default(), &mut input)?;
    let mut sites = vec![];
    resolve(&input.0, |s| {
        sites.push(s);
        Ok(())
    })?;
    let expected = [
        Some((2, "go")),
        Some((2, "go")),
        Some((1, "local")),
        None,
        None,
        None,
        None,
        None,
        None,
        Some((3, "nested::go")),
    ];
    assert_eq!(sites.len(), expected.len());
    for (s, want) in sites.iter().zip(expected) {
        assert_eq!(
            s.target.map(|file| (file, s.candidates[0].symbol.as_str())),
            want,
            "{s:?}"
        );
        assert!(!s.reason.is_empty());
    }
    assert_eq!(sites[7].candidates.len(), 2);
    Ok(())
}

#[test]
fn unsupported_bindings_are_never_promoted() -> Result<()> {
    let dir = tempfile::tempdir()?;
    for (name,src) in [
 ("lib.rs","mod a; mod b; #[cfg(test)] fn conditional(){} fn f(){conditional(); a::private(); a::nested::public();}"),
 ("a.rs","fn private(){} mod nested {pub fn public(){}}"),
 ("b.rs","make_items!(); fn f(){generated();}"),
 ("other.rs","fn call(){} fn nested(){fn call(){} call();}"),
 ]{std::fs::write(dir.path().join(name),src)?}
    let mut input = Input::default();
    scan::scan(&scan::root(dir.path())?, &Config::default(), &mut input)?;
    let mut count = 0;
    resolve(&input.0, |s| {
        count += 1;
        assert!(s.target.is_none(), "{s:?}");
        Ok(())
    })?;
    assert_eq!(count, 6);
    Ok(())
}

#[test]
fn grouped_imports_are_scoped() -> Result<()> {
    let dir = tempfile::tempdir()?;
    std::fs::write(dir.path().join("lib.rs"),"mod a; use crate::{a::{run as go, Data}}; fn f(){go(); Data();} mod inner{use external::*;}")?;
    std::fs::write(dir.path().join("a.rs"), "pub fn run(){} pub struct Data;")?;
    let mut input = Input::default();
    scan::scan(&scan::root(dir.path())?, &Config::default(), &mut input)?;
    let mut sites = vec![];
    resolve(&input.0, |s| {
        sites.push(s);
        Ok(())
    })?;
    assert_eq!(
        sites.iter().map(|s| s.target).collect::<Vec<_>>(),
        [Some(1), Some(1), Some(1), None, None]
    );
    assert_eq!(sites[0].name, "crate::a::run");
    assert_eq!(sites[2].candidates[0].symbol, "run");
    Ok(())
}
