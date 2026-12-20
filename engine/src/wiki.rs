use crate::{resolver::Site, FileId, Hit, SnapshotId, Store};
use anyhow::{ensure, Context, Result};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::collections::BTreeSet;

const PAGE_SIZE: usize = 40;

#[derive(Serialize)]
pub struct Package {
    path: String,
    files: usize,
}

#[derive(Serialize)]
pub struct Wiki {
    revision: Option<String>,
    producer: String,
    report: crate::Report,
    packages: Vec<Package>,
    more_packages: bool,
    files: Vec<Hit>,
    more_files: bool,
    unresolved: usize,
}

#[derive(Clone, Serialize)]
pub struct Link {
    site: Site,
    path: String,
    target_path: Option<String>,
}

#[derive(Serialize)]
pub struct CallPath {
    steps: Vec<Link>,
    stop: &'static str,
}

#[derive(Serialize)]
pub struct FileGuide {
    path: String,
    declarations: Vec<Hit>,
    more_declarations: bool,
    links: Vec<Link>,
    more_links: bool,
    call_paths: Vec<CallPath>,
}

impl Store {
    pub fn wiki(&self, snapshot: SnapshotId, package: Option<&str>, page: usize) -> Result<Wiki> {
        ensure!(
            page <= 1250 && package.is_none_or(|p| p.len() <= 1024),
            "Wiki query exceeds limit"
        );
        let c = self.connect()?;
        let (revision, producer, report): (Option<String>, String, String) = c
            .query_row(
                "SELECT revision,grammar,report FROM snapshots WHERE id=? AND report IS NOT NULL",
                [snapshot.0],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .context("Wiki snapshot expired")?;
        let mut package_query = c.prepare(
            "SELECT CASE WHEN instr(path,'/')=0 THEN '' ELSE substr(path,1,instr(path,'/')-1) END AS directory,
              count(*) FROM files WHERE snapshot=? GROUP BY directory ORDER BY directory LIMIT 81",
        )?;
        let mut packages = package_query
            .query_map([snapshot.0], |r| {
                Ok(Package {
                    path: r.get(0)?,
                    files: r.get(1)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let more_packages = packages.len() > 80;
        packages.truncate(80);
        let mut file_query = c.prepare("SELECT id,path FROM files WHERE snapshot=? AND (
             ?2 IS NULL OR CASE WHEN instr(path,'/')=0 THEN '' ELSE substr(path,1,instr(path,'/')-1) END=?2)
             ORDER BY path LIMIT 41 OFFSET ?3")?;
        let mut files = file_query
            .query_map(params![snapshot.0, package, page * PAGE_SIZE], |r| {
                Ok(Hit {
                    file: FileId(r.get(0)?),
                    path: r.get(1)?,
                    entity: None,
                    symbol: None,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let more_files = files.len() > PAGE_SIZE;
        files.truncate(PAGE_SIZE);
        let unresolved = c.query_row(
            "SELECT count(*) FROM sites WHERE snapshot=? AND target IS NULL",
            [snapshot.0],
            |r| r.get(0),
        )?;
        Ok(Wiki {
            revision,
            producer,
            report: serde_json::from_str(&report)?,
            packages,
            more_packages,
            files,
            more_files,
            unresolved,
        })
    }

    pub fn wiki_file(&self, snapshot: SnapshotId, file: FileId) -> Result<FileGuide> {
        let c = self.connect()?;
        let path: String = c
            .query_row(
                "SELECT path FROM files WHERE snapshot=? AND id=?",
                params![snapshot.0, file.0],
                |r| r.get(0),
            )
            .optional()?
            .context("File is outside the wiki snapshot")?;
        let mut stmt = c.prepare(
            "SELECT id,symbol FROM hits WHERE file=? AND symbol IS NOT NULL ORDER BY id LIMIT 101",
        )?;
        let mut rows = stmt.query([file.0])?;
        let mut declarations = Vec::new();
        while let Some(r) = rows.next()? {
            declarations.push(Hit {
                file: file.clone(),
                path: path.clone(),
                entity: Some(crate::EntityId(r.get(0)?)),
                symbol: Some(serde_json::from_str(&r.get::<_, String>(1)?)?),
            });
        }
        let more_declarations = declarations.len() > 100;
        declarations.truncate(100);
        let mut stmt = c.prepare("SELECT s.evidence, f.path, t.path FROM sites s JOIN files f ON f.id=s.source
           LEFT JOIN files t ON t.id=s.target WHERE s.snapshot=? AND s.source=? ORDER BY s.id LIMIT 101")?;
        let mut rows = stmt.query(params![snapshot.0, file.0])?;
        let mut links = Vec::new();
        while let Some(r) = rows.next()? {
            links.push(Link {
                site: serde_json::from_str(&r.get::<_, String>(0)?)?,
                path: r.get(1)?,
                target_path: r.get(2)?,
            });
        }
        let more_links = links.len() > 100;
        links.truncate(100);
        let mut outgoing = c.prepare(
            "SELECT s.evidence,f.path,t.path FROM sites s JOIN files f ON f.id=s.source
            LEFT JOIN files t ON t.id=s.target WHERE s.snapshot=? AND s.source=? AND s.kind='Calls'
            AND json_extract(s.evidence,'$.owner')=? ORDER BY s.id LIMIT 2",
        )?;
        let call_paths = links
            .iter()
            .filter(|link| link.site.kind == crate::Kind::Calls)
            .take(12)
            .map(|entry| -> Result<CallPath> {
                let mut steps = vec![entry.clone()];
                let mut seen = BTreeSet::from([entry.site.id]);
                let stop = loop {
                    let last = &steps.last().unwrap().site;
                    let ([target], Some(file)) = (last.candidates.as_slice(), last.target) else {
                        break "Unresolved target";
                    };
                    if steps.len() == 4 {
                        break "Depth limit reached";
                    }
                    let mut rows = outgoing.query(params![snapshot.0, file, target.symbol])?;
                    let Some(row) = rows.next()? else {
                        break "No further indexed calls";
                    };
                    let site: Site = serde_json::from_str(&row.get::<_, String>(0)?)?;
                    let next = Link {
                        site,
                        path: row.get(1)?,
                        target_path: row.get(2)?,
                    };
                    if rows.next()?.is_some() {
                        break "Multiple outgoing calls";
                    }
                    if !seen.insert(next.site.id) {
                        break "Cycle reached";
                    }
                    steps.push(next);
                };
                Ok(CallPath { steps, stop })
            })
            .collect::<Result<_>>()?;
        Ok(FileGuide {
            path,
            declarations,
            more_declarations,
            links,
            more_links,
            call_paths,
        })
    }

    /// Build a local, read-only answer from this snapshot alone.
    pub fn wiki_summary(&self, snapshot: SnapshotId, question: &str) -> Result<Vec<Hit>> {
        let hits = self.wiki_search(snapshot.clone(), question)?;
        for hit in &hits {
            let source = self.source(snapshot.clone(), hit.file.clone())?;
            if let Some(symbol) = &hit.symbol {
                let span = &symbol.span;
                ensure!(
                    span.start < span.end && source.get(span.start..span.end).is_some(),
                    "Source evidence is incomplete. Refresh the index."
                );
            }
        }
        validate_evidence(&hits)?;
        Ok(hits)
    }

    pub fn wiki_search(&self, snapshot: SnapshotId, question: &str) -> Result<Vec<Hit>> {
        ensure!(
            !question.trim().is_empty() && question.len() <= 1000,
            "Enter a question up to 1000 bytes"
        );
        let mut terms: Vec<_> = question
            .split(|c: char| !(c.is_alphanumeric() || c == '_'))
            .filter(|s| s.len() >= 3 && s.len() <= 64)
            .filter(|s| {
                ![
                    "what", "where", "does", "how", "the", "this", "which", "with", "can", "are",
                    "show", "about", "find",
                ]
                .contains(&s.to_ascii_lowercase().as_str())
            })
            .collect();
        terms.sort_unstable_by_key(|w| std::cmp::Reverse(w.len()));
        let mut seen = BTreeSet::new();
        let mut hits = Vec::new();
        for term in terms.into_iter().take(8) {
            for hit in self
                .search(snapshot.clone(), term, 0, false)?
                .into_iter()
                .take(4)
            {
                if seen.insert((hit.file.0, hit.entity.as_ref().map(|id| id.0))) {
                    hits.push(hit);
                }
                if hits.len() == 8 {
                    return Ok(hits);
                }
            }
        }
        Ok(hits)
    }
}

fn validate_evidence(hits: &[Hit]) -> Result<()> {
    ensure!(
        hits.len() <= 8 && serde_json::to_vec(hits)?.len() <= 32 * 1024,
        "Evidence exceeds the local summary limit. Narrow the query."
    );
    let mut paths = std::collections::BTreeMap::new();
    let mut ids = BTreeSet::new();
    for hit in hits {
        let prior = paths.insert(hit.file.0, &hit.path);
        ensure!(
            prior.is_none_or(|path| path == &hit.path)
                && hit.entity.is_some() == hit.symbol.is_some()
                && ids.insert((hit.file.0, hit.entity.as_ref().map(|id| id.0))),
            "Conflicting evidence. Refresh the index."
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_guide_follows_resolved_calls_and_refreshes_with_snapshot() -> Result<()> {
        let project = tempfile::tempdir()?;
        let data = tempfile::tempdir()?;
        let source = project.path().join("lib.rs");
        std::fs::write(&source, "pub struct Sample;\npub fn start() { middle(); }\nfn middle() { finish(); }\nfn finish() {}\n")?;
        let store = Store::open(project.path(), data.path())?;
        store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let before = store.snapshot()?.unwrap().id;
        let index = store.wiki(before.clone(), None, 0)?;
        assert_eq!(index.report.symbols, 4);
        let guide = store.wiki_file(before.clone(), index.files[0].file.clone())?;
        let first = guide
            .call_paths
            .iter()
            .find(|p| p.steps[0].site.owner == "start")
            .unwrap();
        assert_eq!(
            first
                .steps
                .iter()
                .map(|s| s.site.name.as_str())
                .collect::<Vec<_>>(),
            ["middle", "finish"]
        );
        assert_eq!(
            store.wiki_search(before.clone(), "Where is Sample declared?")?[0]
                .symbol
                .as_ref()
                .unwrap()
                .name,
            "Sample"
        );
        let summary = || store.wiki_summary(before.clone(), "Sample");
        let mut hits = summary()?;
        assert!(!hits.is_empty());
        assert_eq!(serde_json::to_vec(&hits)?, serde_json::to_vec(&summary()?)?);
        assert!(store
            .wiki_summary(before.clone(), "nonexistent_xyz")?
            .is_empty());
        let mut other = summary()?.remove(0);
        other.path = "different.rs".into();
        hits.push(other);
        assert!(validate_evidence(&hits).is_err());
        std::fs::write(source, "pub fn replacement() {}\n")?;
        assert!(summary().is_err());
        assert!(store
            .source(before.clone(), index.files[0].file.clone())
            .is_err());
        store.refresh(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let after = store.snapshot()?.unwrap().id;
        assert_ne!(before, after);
        assert!(store.wiki(before, None, 0).is_err());
        assert_eq!(store.wiki(after, None, 0)?.report.symbols, 1);
        Ok(())
    }
}
