use anyhow::Result;
use std::fs;
use strata::Store;
#[test]
fn normalized_oracle() -> Result<()> {
    let root = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    let src="fn sum(input: &[i32])->i32 { let mut result=0; for x in input { if *x > 0 { result += x; } else { result -= 1; } } result }";
    for (name,text) in [("a.rs",src.into()),("b.rs",src.into()),("c.rs",src.replace("result","count")),("d.rs","use std::fmt;\n".repeat(30)),("e.rs","fn x() {}".into()),("f.rs","struct Data { a:usize,b:usize,c:usize } enum Color{Red,Green,Blue} impl Data {fn show(&self)->Color {match self.a {0=>Color::Red,1=>Color::Green,_=>Color::Blue}}}".into())]{
 fs::write(root.path().join(name),text)?;
 }
    let s = Store::open(root.path(), data.path())?;
    s.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    let a = s.analyze(s.snapshot()?.unwrap().id)?;
    assert!(a.similarity_available);
    let pairs: Vec<_> = a
        .findings
        .iter()
        .filter_map(|f| f.similarity.as_ref())
        .collect();
    assert_eq!(pairs.len(), 3);
    for p in pairs {
        assert!(p.right <= 3);
        assert_eq!(p.intersection, p.union);
        assert_eq!(p.score, 1.);
        for (id, span) in [p.left, p.right].into_iter().zip(&p.spans) {
            let text = s.source(a.snapshot.clone(), strata::FileId(id))?;
            assert_eq!(&text[span.start..span.end], text)
        }
    }
    Ok(())
}
