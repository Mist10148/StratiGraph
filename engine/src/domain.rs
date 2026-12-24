use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};
pub const MAX_FILE: usize = 2 * 1024 * 1024;
pub const GRAMMAR: &str = "tree-sitter-rust@0.24.2";

macro_rules! id {
 ($($name:ident),*) => {$(
 #[derive(Debug,Clone,Serialize,Deserialize,PartialEq,Eq)]
 pub struct $name(pub i64);
 )*};
}
id!(JobId, SnapshotId, FileId, EntityId);
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoId(pub String);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    pub bytes: usize,
    pub files: usize,
    pub total: usize,
    pub exclude: Vec<String>,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            bytes: MAX_FILE,
            files: 50000,
            total: 256 * 1024 * 1024,
            exclude: vec![],
        }
    }
}
impl Config {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            (1..=MAX_FILE).contains(&self.bytes),
            "File limit must be 1–2097152 bytes"
        );
        ensure!((1..=50000).contains(&self.files), "Choose 1–50000 files");
        ensure!(
            (1..=268435456).contains(&self.total),
            "Choose 1–268435456 total bytes"
        );
        ensure!(
            self.exclude.len() <= 100
                && self.exclude.iter().all(|s| !s.is_empty()
                    && s.len() <= 256
                    && !s.contains(['/', '\\'])
                    && s != "."
                    && s != ".."),
            "Use up to 100 individual folder or file names"
        );
        Ok(())
    }
}
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct Report {
    #[serde(default)]
    pub languages: std::collections::BTreeMap<String, LanguageCoverage>,
    pub discovered: usize,
    pub indexed: usize,
    pub symbols: usize,
    pub failed: usize,
    pub skipped: std::collections::BTreeMap<String, usize>,
    pub diagnostics: Vec<String>,
    pub elapsed_ms: u64,
    pub truncated: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refresh: Option<Refresh>,
}
impl Report {
    pub fn skip(&mut self, reason: &str) {
        *self.skipped.entry(reason.into()).or_default() += 1;
    }
    pub fn diagnostic(&mut self, message: String) {
        if self.diagnostics.len() < 50 {
            self.diagnostics.push(message)
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Span {
    pub start: usize,
    pub end: usize,
    pub line: usize,
    pub column: usize,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Symbol {
    pub name: String,
    pub qualified: String,
    pub kind: String,
    pub span: Span,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Hit {
    pub file: FileId,
    pub entity: Option<EntityId>,
    pub path: String,
    pub symbol: Option<Symbol>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Snapshot {
    pub id: SnapshotId,
    pub created: i64,
    pub report: Report,
    pub config: Config,
    pub grammar: String,
}

#[derive(Debug, Copy, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum Kind {
    Imports,
    Calls,
    Macro,
}

#[derive(Default, Clone, Debug, Serialize, Deserialize)]
pub struct Metrics {
    pub physical: usize,
    pub code: Option<usize>,
    pub comment: Option<usize>,
    pub blank: usize,
    pub complexity: Option<usize>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct Refresh {
    pub reused: usize,
    pub added: usize,
    pub modified: usize,
    pub removed: usize,
    pub rename_candidates: usize,
    pub fallback: Option<String>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct LanguageCoverage {
    pub files: usize,
    pub symbols: usize,
    pub syntax_errors: usize,
    pub unsupported_sites: usize,
    pub failed: usize,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn contract() {
        let cfg = Config::default();
        cfg.validate().unwrap();
        assert!(Config { files: 0, ..cfg }.validate().is_err());
        let json = r#"{"file":1,"entity":2,"path":"src/a.rs","symbol":{"name":"a","qualified":"m::a","kind":"function","span":{"start":0,"end":8,"line":1,"column":1}}}"#;
        let hit: Hit = serde_json::from_str(json).unwrap();
        assert_eq!(serde_json::to_string(&hit).unwrap(), json);
    }
}
