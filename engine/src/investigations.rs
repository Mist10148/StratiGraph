//! Local user notes with snapshot-bound citations and separate user-authored links.
use crate::{EntityId, FileId, SnapshotId, Span, Store, Symbol};
use anyhow::{ensure, Context, Result};
use rusqlite::{params, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub(crate) const MIGRATION: &str = "
    CREATE TABLE IF NOT EXISTS notes(
        id INTEGER PRIMARY KEY AUTOINCREMENT, version INTEGER NOT NULL,
        snapshot INTEGER NOT NULL, title TEXT NOT NULL, question TEXT NOT NULL,
        findings TEXT NOT NULL, open_questions TEXT NOT NULL, evidence TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS note_links(
        source INTEGER NOT NULL REFERENCES notes ON DELETE CASCADE,
        target INTEGER NOT NULL REFERENCES notes ON DELETE CASCADE,
        PRIMARY KEY(source,target), CHECK(source<>target)
    );
    PRAGMA user_version=6;";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Attachment {
    pub file: FileId,
    pub entity: Option<EntityId>,
    pub site: Option<i64>,
}

#[derive(Serialize, Deserialize, PartialEq)]
pub struct Citation {
    pub file: FileId,
    pub path: String,
    pub label: String,
    pub span: Option<Span>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Draft {
    pub id: Option<i64>,
    pub version: Option<i64>,
    pub snapshot: SnapshotId,
    pub title: String,
    pub question: String,
    pub findings: String,
    pub open_questions: String,
    pub links: Vec<i64>,
    pub attach: Option<Attachment>,
}

#[derive(Serialize)]
pub struct Note {
    pub id: i64,
    pub version: i64,
    pub snapshot: SnapshotId,
    pub title: String,
    pub question: String,
    pub findings: String,
    pub open_questions: String,
    pub links: Vec<i64>,
    pub evidence: Vec<Citation>,
}

#[derive(Serialize)]
pub struct Recap {
    pub snapshot: SnapshotId,
    pub findings: String,
    pub open_questions: String,
    pub sources: Vec<RecapSource>,
}

#[derive(Serialize)]
pub struct RecapSource {
    pub citation: Citation,
    pub verified: bool,
}

impl Store {
    pub fn investigations(&self) -> Result<Vec<Note>> {
        let c = self.connect()?;
        let tx = c.unchecked_transaction()?;
        let mut links = BTreeMap::<i64, Vec<i64>>::new();
        let mut q = tx.prepare("SELECT source,target FROM note_links ORDER BY source,target")?;
        for row in q.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (source, target) = row?;
            links.entry(source).or_default().push(target);
        }
        let mut q = tx.prepare(
            "SELECT id,version,snapshot,title,question,findings,open_questions,evidence
             FROM notes ORDER BY id DESC LIMIT 100",
        )?;
        let mut notes = Vec::new();
        let mut rows = q.query([])?;
        while let Some(row) = rows.next()? {
            let id = row.get(0)?;
            notes.push(Note {
                id,
                version: row.get(1)?,
                snapshot: SnapshotId(row.get(2)?),
                title: row.get(3)?,
                question: row.get(4)?,
                findings: row.get(5)?,
                open_questions: row.get(6)?,
                links: links.remove(&id).unwrap_or_default(),
                evidence: serde_json::from_str(&row.get::<_, String>(7)?)?,
            });
        }
        Ok(notes)
    }

    /// Check citations against their pinned source without inferring support for user-authored claims.
    pub fn investigation_recap(&self, id: i64, version: i64) -> Result<Recap> {
        let (snapshot, findings, open_questions, evidence): (i64, String, String, String) = self
            .connect()?
            .query_row(
                "SELECT snapshot,findings,open_questions,evidence FROM notes WHERE id=? AND version=?",
                params![id, version],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .context("Investigation was changed or removed. Reopen it to review.")?;
        let snapshot = SnapshotId(snapshot);
        let evidence: Vec<Citation> = serde_json::from_str(&evidence)?;
        ensure!(
            evidence.len() <= 24,
            "Investigation citation limit exceeded"
        );
        let mut sources = Vec::with_capacity(evidence.len());
        for citation in evidence {
            let verified = self
                .source(snapshot.clone(), citation.file.clone())
                .is_ok_and(|text| {
                    citation.span.as_ref().is_none_or(|span| {
                        span.start < span.end && text.get(span.start..span.end).is_some()
                    })
                });
            sources.push(RecapSource { citation, verified });
        }
        Ok(Recap {
            snapshot,
            findings,
            open_questions,
            sources,
        })
    }

    pub fn save_investigation(&self, d: Draft) -> Result<i64> {
        ensure!(
            !d.title.trim().is_empty()
                && d.title.len() <= 240
                && [&d.question, &d.findings, &d.open_questions]
                    .iter()
                    .all(|s| s.len() <= 8192)
                && d.links.len() <= 24
                && d.id.is_some() == d.version.is_some(),
            "Investigation fields exceed limits or the title is missing"
        );
        let mut c = self.connect()?;
        let tx = c.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut evidence: Vec<Citation> = if let Some(id) = d.id {
            let encoded: String = tx
                .query_row(
                    "SELECT evidence FROM notes WHERE id=? AND version=? AND snapshot=?",
                    params![id, d.version, d.snapshot.0],
                    |row| row.get(0),
                )
                .context("Investigation was changed or removed. Reopen it to edit.")?;
            serde_json::from_str(&encoded)?
        } else {
            ensure!(
                tx.query_row("SELECT count(*) FROM notes", [], |r| r.get::<_, usize>(0))? < 100,
                "Repository investigation limit reached"
            );
            ensure!(
                tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM snapshots WHERE id=? AND report IS NOT NULL)",
                    [d.snapshot.0],
                    |r| r.get::<_, bool>(0)
                )?,
                "Choose an indexed snapshot before saving an investigation"
            );
            Vec::new()
        };
        if let Some(attachment) = d.attach {
            let citation = citation(&tx, &d.snapshot, attachment)?;
            if !evidence.contains(&citation) {
                ensure!(evidence.len() < 24, "Investigation citation limit reached");
                evidence.push(citation);
            }
        }
        let evidence = serde_json::to_string(&evidence)?;
        let id = if let Some(id) = d.id {
            tx.execute(
                "UPDATE notes SET version=version+1,title=?1,question=?2,findings=?3,open_questions=?4,evidence=?5 WHERE id=?6",
                params![d.title.trim(), d.question, d.findings, d.open_questions, evidence, id],
            )?;
            tx.execute("DELETE FROM note_links WHERE source=?", [id])?;
            id
        } else {
            tx.execute(
                "INSERT INTO notes(version,snapshot,title,question,findings,open_questions,evidence) VALUES(1,?,?,?,?,?,?)",
                params![d.snapshot.0, d.title.trim(), d.question, d.findings, d.open_questions, evidence],
            )?;
            tx.last_insert_rowid()
        };
        for target in d.links.into_iter().collect::<BTreeSet<_>>() {
            ensure!(target != id, "An investigation cannot link to itself");
            tx.execute(
                "INSERT INTO note_links(source,target) VALUES(?,?)",
                params![id, target],
            )
            .context("Linked investigation is unavailable in this repository")?;
        }
        tx.commit()?;
        Ok(id)
    }

    pub fn delete_investigation(&self, id: i64, version: i64) -> Result<()> {
        ensure!(
            self.connect()?.execute(
                "DELETE FROM notes WHERE id=? AND version=?",
                params![id, version]
            )? == 1,
            "Investigation was changed or removed. Reopen it to edit."
        );
        Ok(())
    }
}

fn citation(c: &rusqlite::Connection, snapshot: &SnapshotId, a: Attachment) -> Result<Citation> {
    let path: String = c.query_row(
        "SELECT f.path FROM files f JOIN snapshots s ON s.id=f.snapshot WHERE s.id=? AND f.id=? AND s.report IS NOT NULL",
        params![snapshot.0, a.file.0], |r| r.get(0)
    ).context("Citation file is unavailable in the pinned snapshot")?;
    let (label, span) = match (a.entity, a.site) {
        (Some(id), None) => {
            let symbol: String = c
                .query_row(
                    "SELECT symbol FROM hits WHERE file=? AND id=? AND symbol IS NOT NULL",
                    params![a.file.0, id.0],
                    |r| r.get(0),
                )
                .context("Declaration is outside the cited file")?;
            let symbol: Symbol = serde_json::from_str(&symbol)?;
            (symbol.qualified, Some(symbol.span))
        }
        (None, Some(id)) => {
            let site: String = c
                .query_row(
                    "SELECT evidence FROM sites WHERE snapshot=? AND source=? AND id=?",
                    params![snapshot.0, a.file.0, id],
                    |r| r.get(0),
                )
                .context("Reference is outside the cited snapshot and file")?;
            let site: crate::resolver::Site = serde_json::from_str(&site)?;
            (site.name, Some(site.span))
        }
        (None, None) => (path.clone(), None),
        _ => anyhow::bail!("Select one declaration or reference per citation"),
    };
    Ok(Citation {
        file: a.file,
        path,
        label,
        span,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notes_and_links_survive_restart_and_keep_expired_citations() -> Result<()> {
        let root = tempfile::tempdir()?;
        let other = tempfile::tempdir()?;
        let data = tempfile::tempdir()?;
        let source = root.path().join("lib.rs");
        std::fs::write(&source, "fn seed() {}\n")?;
        let store = Store::open(root.path(), data.path())?;
        store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let snapshot = store.snapshot()?.unwrap().id;
        let file = store.search(snapshot.clone(), "", 0, true)?.remove(0).file;
        let draft = |title: &str| Draft {
            id: None,
            version: None,
            snapshot: snapshot.clone(),
            title: title.into(),
            question: "Where does it start?".into(),
            findings: "At seed".into(),
            open_questions: "Callers?".into(),
            links: vec![],
            attach: None,
        };
        let first = store.save_investigation(Draft {
            attach: Some(Attachment {
                file: file.clone(),
                entity: None,
                site: None,
            }),
            ..draft("First")
        })?;
        let second = store.save_investigation(Draft {
            links: vec![first],
            ..draft("Second")
        })?;
        assert!(store
            .save_investigation(Draft {
                links: vec![500],
                ..draft("Invalid")
            })
            .is_err());
        assert!(store
            .save_investigation(Draft {
                attach: Some(Attachment {
                    file: file.clone(),
                    entity: Some(EntityId(-1)),
                    site: None
                }),
                ..draft("Wrong entity")
            })
            .is_err());
        drop(store);
        let store = Store::open(root.path(), data.path())?;
        let notes = store.investigations()?;
        assert_eq!(notes.len(), 2);
        assert_eq!(notes[0].links, [first]);
        assert_eq!(notes[1].evidence[0].path, "lib.rs");
        assert_eq!(notes[1].snapshot, snapshot);
        assert!(Store::open(other.path(), data.path())?
            .investigations()?
            .is_empty());
        let recap = store.investigation_recap(first, 1)?;
        assert_eq!(recap.snapshot, snapshot);
        assert_eq!(recap.findings, "At seed");
        assert_eq!(recap.open_questions, "Callers?");
        assert!(recap.sources[0].verified);
        assert!(store.investigation_recap(second, 1)?.sources.is_empty());
        assert!(store.investigation_recap(first, 2).is_err());
        assert!(Store::open(other.path(), data.path())?
            .investigation_recap(first, 1)
            .is_err());
        std::fs::write(source, "fn changed() {}\n")?;
        assert!(!store.investigation_recap(first, 1)?.sources[0].verified);
        assert!(store
            .source(snapshot.clone(), file.clone())
            .unwrap_err()
            .to_string()
            .contains("Stale"));
        store.refresh(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        assert!(store.source(snapshot.clone(), file).is_err());
        let recap = store.investigation_recap(first, 1)?;
        assert_eq!(recap.snapshot, snapshot);
        assert!(!recap.sources[0].verified);
        assert!(store
            .save_investigation(Draft {
                id: Some(first),
                version: Some(1),
                ..draft("Edited after refresh")
            })
            .is_ok());
        assert!(store.delete_investigation(first, 1).is_err());
        store.delete_investigation(first, 2)?;
        let remaining = store.investigations()?;
        assert_eq!(remaining[0].id, second);
        assert!(remaining[0].links.is_empty());
        Ok(())
    }
}
