//! Bounded lookup across indexed declarations, paths, and resolved source sites.
use crate::{adapters::REGISTRY, resolver::Site, EntityId, FileId, Hit, SnapshotId, Store};
use anyhow::{ensure, Result};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Default, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum SearchMode {
    #[default]
    Matches,
    Files,
    References,
}

#[derive(Default, Debug, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct SearchFilter {
    pub query: String,
    pub path: String,
    pub kind: String,
    pub language: String,
    pub mode: SearchMode,
    pub page: usize,
}

#[derive(Serialize)]
#[serde(tag = "category", rename_all = "snake_case")]
pub enum SearchRow {
    Path {
        hit: Hit,
    },
    Definition {
        hit: Hit,
    },
    NameMatch {
        hit: Hit,
    },
    Reference {
        path: String,
        target: String,
        site: Site,
    },
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SelectionKey {
    pub path: String,
    pub qualified: Option<String>,
    pub kind: Option<String>,
}

impl Store {
    pub fn workspace_search(
        &self,
        snapshot: SnapshotId,
        f: SearchFilter,
    ) -> Result<Vec<SearchRow>> {
        ensure!(
            f.page <= 22000 && f.query.len() <= 512 && f.path.len() <= 512 && f.kind.len() <= 64,
            "Search filters or page exceed limits"
        );
        ensure!(
            f.language.is_empty() || REGISTRY.iter().any(|a| a.language == f.language),
            "Unsupported search language"
        );
        let extensions: Vec<_> = REGISTRY
            .iter()
            .filter(|a| a.language == f.language)
            .flat_map(|a| a.extensions)
            .collect();
        let c = self.connect()?;
        let tx = c.unchecked_transaction()?;
        ensure!(
            tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM snapshots WHERE id=? AND report IS NOT NULL)",
                [snapshot.0],
                |row| row.get::<_, bool>(0)
            )?,
            "Snapshot expired"
        );
        let scope = "f.snapshot=?1 AND instr(lower(f.path),?2)>0
            AND (?3='[]' OR EXISTS (SELECT 1 FROM json_each(?3)
                WHERE substr(f.path, -length(value)-1)='.'||value))";
        let query = f.query.trim();
        let path = f.path.trim().to_lowercase();
        let extensions = serde_json::to_string(&extensions)?;
        let offset = f.page * 25;
        let mut result = Vec::new();
        if f.mode == SearchMode::References {
            ensure!(
                f.kind.is_empty(),
                "Symbol kind applies to declaration search"
            );
            let sql = format!(
                "SELECT f.path,t.path,s.evidence FROM files f JOIN sites s
                ON s.snapshot=f.snapshot AND s.source=f.id JOIN files t
                ON t.snapshot=s.snapshot AND t.id=s.target WHERE {scope}
                AND instr(lower(json_extract(s.evidence,'$.name')),?4)>0
                ORDER BY f.path,s.id LIMIT 26 OFFSET ?5"
            );
            let mut stmt = tx.prepare(&sql)?;
            let mut rows = stmt.query(params![
                snapshot.0,
                path,
                extensions,
                query.to_lowercase(),
                offset
            ])?;
            while let Some(row) = rows.next()? {
                result.push(SearchRow::Reference {
                    path: row.get(0)?,
                    target: row.get(1)?,
                    site: serde_json::from_str(&row.get::<_, String>(2)?)?,
                });
            }
        } else {
            let sql = format!(
                "SELECT f.id,f.path,h.id,h.symbol FROM files f JOIN hits h ON h.file=f.id
                 WHERE {scope} AND instr(h.label,?4)>0 AND (?5=0 OR h.symbol IS NULL)
                 AND (?6='' OR json_extract(h.symbol,'$.kind')=?6)
                 ORDER BY CASE WHEN json_extract(h.symbol,'$.qualified')=?7
                    OR json_extract(h.symbol,'$.name')=?7 THEN 0 ELSE 1 END,f.path,h.id
                 LIMIT 26 OFFSET ?8"
            );
            let mut stmt = tx.prepare(&sql)?;
            let mut rows = stmt.query(params![
                snapshot.0,
                path,
                extensions,
                query.to_lowercase(),
                f.mode == SearchMode::Files,
                f.kind,
                query,
                offset
            ])?;
            while let Some(row) = rows.next()? {
                let hit = search_hit(row)?;
                result.push(match &hit.symbol {
                    Some(symbol) if symbol.qualified == query || symbol.name == query => {
                        SearchRow::Definition { hit }
                    }
                    Some(_) => SearchRow::NameMatch { hit },
                    None => SearchRow::Path { hit },
                });
            }
        }
        Ok(result)
    }

    /// Resolve a semantic selection into replacement snapshot IDs, never reuse its old spans.
    pub fn workspace_selection(
        &self,
        snapshot: SnapshotId,
        key: SelectionKey,
    ) -> Result<Option<Hit>> {
        ensure!(
            key.path.len() <= 4096
                && key.qualified.as_ref().is_none_or(|q| q.len() <= 4096)
                && key.kind.as_ref().is_none_or(|k| k.len() <= 64)
                && key.kind.is_some() == key.qualified.is_some(),
            "Invalid workspace selection"
        );
        let c = self.connect()?;
        let file: Option<i64> = c
            .query_row(
                "SELECT f.id FROM files f JOIN snapshots s ON s.id=f.snapshot
                WHERE f.snapshot=? AND f.path=? AND s.report IS NOT NULL",
                params![snapshot.0, key.path],
                |row| row.get(0),
            )
            .optional()?;
        let Some(file) = file else { return Ok(None) };
        if let (Some(qualified), Some(kind)) = (key.qualified, key.kind) {
            let mut stmt = c.prepare(
                "SELECT f.id,f.path,h.id,h.symbol FROM hits h JOIN files f
                ON h.file=f.id WHERE f.id=? AND json_extract(h.symbol,'$.qualified')=?
                AND json_extract(h.symbol,'$.kind')=? LIMIT 2",
            )?;
            let mut rows = stmt.query(params![file, qualified, kind])?;
            if let Some(row) = rows.next()? {
                let hit = search_hit(row)?;
                if rows.next()?.is_none() {
                    return Ok(Some(hit));
                }
            }
        }
        Ok(Some(Hit {
            file: FileId(file),
            path: key.path,
            entity: None,
            symbol: None,
        }))
    }
}

fn search_hit(row: &rusqlite::Row<'_>) -> Result<Hit> {
    let symbol: Option<String> = row.get(3)?;
    Ok(Hit {
        file: FileId(row.get(0)?),
        path: row.get(1)?,
        entity: symbol
            .as_ref()
            .map(|_| row.get(2).map(EntityId))
            .transpose()?,
        symbol: symbol
            .map(|value| serde_json::from_str(&value))
            .transpose()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn separates_definitions_matches_and_resolved_sites_within_scope() -> Result<()> {
        let root = tempfile::tempdir()?;
        let data = tempfile::tempdir()?;
        let src = root.path().join("src");
        std::fs::create_dir(&src)?;
        std::fs::write(
            src.join("lib.rs"),
            "fn open() {}\nfn open_more() {}\nfn start() { open(); open_unknown(); }\n",
        )?;
        std::fs::write(root.path().join("tool.py"), "def open(): pass\n")?;
        let store = Store::open(root.path(), data.path())?;
        store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let snapshot = store.snapshot()?.unwrap().id;
        let filter = || SearchFilter {
            query: "open".into(),
            path: "src/".into(),
            language: "Rust".into(),
            ..Default::default()
        };
        let rows = store.workspace_search(
            snapshot.clone(),
            SearchFilter {
                kind: "function".into(),
                ..filter()
            },
        )?;
        assert!(matches!(
            rows.as_slice(),
            [SearchRow::Definition { .. }, SearchRow::NameMatch { .. }]
        ));
        let rows = store.workspace_search(
            snapshot.clone(),
            SearchFilter {
                mode: SearchMode::References,
                ..filter()
            },
        )?;
        assert!(
            matches!(rows.as_slice(), [SearchRow::Reference { site, .. }] if site.name == "open" && site.span.line == 3)
        );
        assert!(store.workspace_search(SnapshotId(-1), filter()).is_err());
        assert!(store
            .workspace_search(
                snapshot,
                SearchFilter {
                    page: 22001,
                    ..filter()
                }
            )
            .is_err());
        Ok(())
    }

    #[test]
    fn rebuilds_selection_from_new_index_and_falls_back_to_file() -> Result<()> {
        let root = tempfile::tempdir()?;
        let data = tempfile::tempdir()?;
        let file = root.path().join("lib.rs");
        std::fs::write(&file, "fn sample() {}\n")?;
        let store = Store::open(root.path(), data.path())?;
        let key = || SelectionKey {
            path: "lib.rs".into(),
            qualified: Some("sample".into()),
            kind: Some("function".into()),
        };
        store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let before = store.snapshot()?.unwrap().id;
        let old = store.workspace_selection(before.clone(), key())?.unwrap();
        std::fs::write(&file, "// shift\nfn sample() {}\n")?;
        store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let after = store.snapshot()?.unwrap().id;
        let selected = store.workspace_selection(after, key())?.unwrap();
        assert_eq!(selected.symbol.unwrap().span.line, 2);
        assert_ne!(old.file, selected.file);
        assert!(store.workspace_selection(before, key())?.is_none());
        std::fs::write(&file, "fn renamed() {}\n")?;
        store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let after = store.snapshot()?.unwrap().id;
        assert!(store
            .workspace_selection(after, key())?
            .unwrap()
            .symbol
            .is_none());
        Ok(())
    }
}
