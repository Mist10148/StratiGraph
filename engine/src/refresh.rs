use crate::{resolver::RULE, scan::Document, Config, Refresh};
use anyhow::Result;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::BTreeMap;
pub const FORMAT: i64 = 2;

#[derive(Default)]
pub(crate) struct Baseline {
    previous: BTreeMap<String, (i64, String)>,
    additions: BTreeMap<String, usize>,
    report: Refresh,
}
impl Baseline {
    pub fn load(c: &Connection, config: &Config) -> Result<Self> {
        let mut base = Self::default();
        let row=c.query_row("SELECT s.id,config,grammar,version FROM snapshots s LEFT JOIN structures ON s.id=structures.snapshot WHERE report IS NOT NULL AND revision IS NULL",[],|r|Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,Option<String>>(3)?))).optional()?;
        let Some((id, cfg, grammar, resolver)) = row else {
            base.report.fallback = Some("No previous snapshot".into());
            return Ok(base);
        };
        if grammar != crate::adapters::versions() || resolver.as_deref() != Some(RULE) {
            base.report.fallback = Some("Grammar or resolver changed".into())
        } else if cfg != serde_json::to_string(config)? {
            base.report.fallback = Some("Scan settings changed".into())
        }
        let mut q = c.prepare("SELECT path,id,hash FROM files WHERE snapshot=?")?;
        for row in q.query_map([id], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))? {
            let (path, v) = row?;
            base.previous.insert(path, v);
        }
        Ok(base)
    }
    pub fn cached(&mut self, c: &Connection, path: &str, hash: &str) -> Result<Option<Document>> {
        let Some((id, old)) = self.previous.get(path) else {
            return Ok(None);
        };
        if self.report.fallback.is_some() || old != hash {
            return Ok(None);
        }
        let data: Option<String> = c
            .prepare_cached("SELECT payload FROM parse_cache WHERE file=? AND format=?")?
            .query_row(params![id, FORMAT], |r| r.get(0))
            .optional()?;
        let cached = data
            .and_then(|s| serde_json::from_str::<Document>(&s).ok())
            .filter(|d| d.path == path && d.hash == hash);
        if cached.is_some() {
            self.report.reused += 1;
        }
        Ok(cached)
    }
    pub fn observe(&mut self, d: &Document) {
        if let Some((_, old)) = self.previous.remove(&d.path) {
            self.report.modified += usize::from(old != d.hash);
        } else {
            self.report.added += 1;
            *self.additions.entry(d.hash.clone()).or_default() += 1;
        }
    }
    pub fn finish(mut self) -> Refresh {
        self.report.removed = self.previous.len();
        let mut lost = BTreeMap::new();
        for (_, hash) in self.previous.values() {
            *lost.entry(hash).or_insert(0) += 1;
        }
        for (hash, count) in self.additions {
            if count == 1 && lost.get(&hash) == Some(&1) {
                self.report.rename_candidates += 1;
            }
        }
        self.report
    }
}
