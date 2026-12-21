use anyhow::Result;
use std::fs;
use strata::Store;
#[test]
fn mixed_repository() -> Result<()> {
    let p = tempfile::tempdir()?;
    let data = tempfile::tempdir()?;
    for (path,text) in [
 ("lib.rs","fn shared(){} fn f(){shared();}"),
 ("main.py","from demo import work as job\nclass Pipeline:\n    def run(self):\n        def local(): pass\n        self.dynamic()\n        shared()\n"),
 ("error.py","def valid(): pass\ndef ("),
 ("client.js","import {work as job} from './api'; export class Client { run(){shared();} } export function load(){import('./other')}"),
 ("entry.ts","import type {Thing as Named} from './types'; export class Box { use(x: Named){shared()} }"),
 ("sample.tsx","export function View(){return <div/>}")
 ]{fs::write(p.path().join(path),text)?}
    let s = Store::open(p.path(), data.path())?;
    let r = s.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    assert_eq!(r.languages.len(), 4);
    assert_eq!(r.languages["Python"].files, 2);
    assert_eq!(r.languages["Python"].syntax_errors, 1);
    assert_eq!(r.languages["TypeScript"].files, 2);
    let a = s.analyze(s.snapshot()?.unwrap().id)?;
    let dashboard = s.metrics(
        a.snapshot.clone(),
        strata::metrics::Filter {
            language: Some("TypeScript".into()),
            ..Default::default()
        },
    )?;
    assert_eq!(dashboard.languages.values().sum::<usize>(), 6);
    assert_eq!(dashboard.languages["TypeScript"], 2);
    assert_eq!(dashboard.totals.files, 2);
    assert_eq!(dashboard.totals.files_with_complexity, 0);
    assert_eq!(
        dashboard
            .rows
            .iter()
            .map(|row| row.path.as_str())
            .collect::<Vec<_>>(),
        ["entry.ts", "sample.tsx"]
    );
    for (path, qualified) in [
        ("main.py", "Pipeline::run::local"),
        ("main.py", "job"),
        ("error.py", "valid"),
        ("client.js", "Client::run"),
        ("client.js", "job"),
        ("client.js", "load"),
        ("entry.ts", "Named"),
        ("entry.ts", "Box::use"),
        ("sample.tsx", "View"),
    ] {
        let hits = s.search(a.snapshot.clone(), qualified, 0, false)?;
        assert!(
            hits.iter()
                .any(|h| h.path == path
                    && h.symbol.as_ref().is_some_and(|x| x.qualified == qualified)),
            "{path} {qualified} {hits:?}"
        )
    }
    for reason in [
        "dynamic attribute or method",
        "dynamic import",
        "type-only import",
    ] {
        assert!(
            a.sites.iter().any(|s| s.reason == reason),
            "{reason} {:?}",
            a.sites
        )
    }
    assert_eq!(a.sites.iter().filter(|s| s.name == "shared").count(), 4);
    assert_eq!(a.sites.iter().filter(|s| s.target.is_some()).count(), 1);
    for site in &a.sites {
        if a.nodes[&site.source].language != "Rust" {
            assert!(site.target.is_none() && site.candidates.is_empty());
            assert_eq!(a.nodes[&site.source].fan_in, None);
        }
    }
    let update = s.refresh(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    assert_eq!(update.refresh.unwrap().reused, 6);
    Ok(())
}
