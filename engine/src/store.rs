use crate::{
    github, history::LocalHistory, scan, Config, EntityId, FileId, Hit, RepoId, Report, Snapshot,
    SnapshotId, MAX_FILE,
};
use anyhow::{ensure, Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use std::{
    path::{Path, PathBuf},
    time::Instant,
};

#[derive(Clone, Debug)]
pub struct Store {
    pub root: PathBuf,
    pub repo: RepoId,
    db: PathBuf,
    remote: Option<github::Repository>,
}
enum Origin<'a> {
    Worktree,
    Historical(&'a LocalHistory, &'a str),
    Github(&'a Path, &'a str),
}
impl Origin<'_> {
    fn revision(&self) -> Option<&str> {
        match self {
            Self::Worktree => None,
            Self::Github(_, sha) | Self::Historical(_, sha) => Some(sha),
        }
    }
}
const SCHEMA:&str= "
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, config TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS snapshots(id INTEGER PRIMARY KEY AUTOINCREMENT,created INTEGER DEFAULT(unixepoch()),report TEXT, config TEXT, grammar TEXT);
 CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY AUTOINCREMENT,snapshot INTEGER NOT NULL REFERENCES snapshots ON DELETE CASCADE,path TEXT NOT NULL, hash TEXT NOT NULL,UNIQUE(snapshot,path));
 CREATE TABLE IF NOT EXISTS hits(id INTEGER PRIMARY KEY, file INTEGER NOT NULL REFERENCES files ON DELETE CASCADE, label TEXT NOT NULL, symbol TEXT);
 CREATE INDEX IF NOT EXISTS by_file ON hits(file);
 PRAGMA user_version=1;";

impl Store {
    pub fn open(base: &Path, data: &Path) -> Result<Self> {
        let root = scan::root(base)?;
        ensure!(
            !data.starts_with(&root),
            "Choose a smaller project outside application data"
        );
        std::fs::create_dir_all(data)?;
        let data = dunce::canonicalize(data)?;
        ensure!(
            !data.starts_with(&root),
            "Choose a project folder outside the index directory"
        );
        let repo = RepoId(
            blake3::hash(root.as_os_str().as_encoded_bytes())
                .to_hex()
                .to_string(),
        );
        let db = data.join(format!("{}.sqlite", repo.0));
        let store = Self {
            root,
            repo,
            db,
            remote: None,
        };
        let mut c = store.connect()?;
        let v: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        ensure!(v <= 6, "Index needs a newer version of StratiGraph");
        if v == 0 {
            c.pragma_update(None, "journal_mode", "WAL")?;
            let tx = c.transaction()?;
            tx.execute_batch(SCHEMA)?;
            tx.commit()?;
        }
        if v < 2 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("structure.sql"))?;
            tx.commit()?;
        }
        if v < 3 {
            let tx = c.transaction()?;
            tx.execute_batch("CREATE TABLE IF NOT EXISTS parse_cache(file INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,format INTEGER NOT NULL,payload TEXT NOT NULL); PRAGMA user_version=3;")?;
            tx.commit()?;
        }
        if v < 4 {
            let tx = c.transaction()?;
            tx.execute_batch("CREATE TABLE IF NOT EXISTS similarity(snapshot INTEGER PRIMARY KEY REFERENCES snapshots ON DELETE CASCADE,pairs TEXT NOT NULL); PRAGMA user_version=4;")?;
            tx.commit()?;
        }
        if v < 5 {
            let tx = c.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
            let current: i64 = tx.query_row("PRAGMA user_version", [], |r| r.get(0))?;
            if current < 5 {
                tx.execute_batch("ALTER TABLE snapshots ADD COLUMN revision TEXT;
                    ALTER TABLE snapshots ADD COLUMN definitions TEXT NOT NULL DEFAULT 'rust.metrics.v1';
                    PRAGMA user_version=5;")?;
            }
            tx.commit()?;
        }
        if v < 6 {
            let tx = c.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
            tx.execute_batch(crate::investigations::MIGRATION)?;
            tx.commit()?;
        }
        Ok(store)
    }
    pub fn open_github(remote: github::Repository, cache: &Path, data: &Path) -> Result<Self> {
        let folder = cache.join(remote.cache_id());
        std::fs::create_dir_all(&folder)?;
        let mut store = Self::open(&folder, data)?;
        store.remote = Some(remote);
        Ok(store)
    }
    pub fn remote(&self) -> Option<&github::Repository> {
        self.remote.as_ref()
    }
    pub(crate) fn connect(&self) -> Result<Connection> {
        let c = Connection::open(&self.db)?;
        c.pragma_update(None, "foreign_keys", true)?;
        Ok(c)
    }
    pub fn config(&self) -> Result<Config> {
        let v: Option<String> = self
            .connect()?
            .query_row("SELECT config FROM settings WHERE id=1", [], |r| r.get(0))
            .optional()?;
        Ok(v.map(|s| serde_json::from_str(&s))
            .transpose()?
            .unwrap_or_default())
    }
    pub fn save(&self, cfg: &Config) -> Result<()> {
        cfg.validate()?;
        self.connect()?.execute(
            "INSERT OR REPLACE INTO settings VALUES(1,?)",
            [serde_json::to_string(cfg)?],
        )?;
        Ok(())
    }
    pub fn remove(&self) -> Result<()> {
        let _lock = self
            .remote
            .is_some()
            .then(|| self.lock_github())
            .transpose()?;
        self.connect()?.execute("DELETE FROM snapshots", [])?;
        if self.remote.is_some() {
            self.prune_github(None)?;
        }
        Ok(())
    }
    pub fn snapshot(&self) -> Result<Option<Snapshot>> {
        let c = self.connect()?;
        let mut stmt = c.prepare(
            "SELECT id,created,report,config,grammar FROM snapshots WHERE report IS NOT NULL
             AND (revision IS NOT NULL)=? ORDER BY id DESC LIMIT 1",
        )?;
        let mut rows = stmt.query([self.remote.is_some()])?;
        let Some(r) = rows.next()? else {
            return Ok(None);
        };
        Ok(Some(Snapshot {
            id: SnapshotId(r.get(0)?),
            created: r.get(1)?,
            report: serde_json::from_str(&r.get::<_, String>(2)?)?,
            config: serde_json::from_str(&r.get::<_, String>(3)?)?,
            grammar: r.get(4)?,
        }))
    }
    /// One serial writer. The entire replacement rolls back on any error.
    /// The caller arbitrates cancellation at the final commit boundary.
    pub fn index(
        &self,
        progress: impl FnMut(&Report) -> Result<()>,
        publish: impl FnOnce(rusqlite::Transaction<'_>) -> Result<()>,
    ) -> Result<Report> {
        self.build(false, progress, publish)
    }
    pub fn refresh(
        &self,
        progress: impl FnMut(&Report) -> Result<()>,
        publish: impl FnOnce(rusqlite::Transaction<'_>) -> Result<()>,
    ) -> Result<Report> {
        self.build(true, progress, publish)
    }
    pub(crate) fn build(
        &self,
        reuse: bool,
        progress: impl FnMut(&Report) -> Result<()>,
        publish: impl FnOnce(rusqlite::Transaction<'_>) -> Result<()>,
    ) -> Result<Report> {
        ensure!(
            self.remote.is_none(),
            "Use GitHub refresh for a tracked repository"
        );
        Ok(self
            .build_origin(Origin::Worktree, reuse, progress, publish)?
            .1)
    }
    pub fn index_revision(
        &self,
        revision: &str,
        progress: impl FnMut(&Report) -> Result<()>,
        publish: impl FnOnce(rusqlite::Transaction<'_>) -> Result<()>,
    ) -> Result<(SnapshotId, Report)> {
        ensure!(
            self.remote.is_none(),
            "Local history is unavailable for GitHub tracking"
        );
        let history = LocalHistory::open(&self.root)?.context("No local Git history")?;
        let id = history.resolve(revision)?;
        self.build_origin(Origin::Historical(&history, &id), false, progress, publish)
    }

    fn github_revision(&self) -> Result<Option<String>> {
        Ok(self.connect()?.query_row("SELECT revision FROM snapshots WHERE revision IS NOT NULL AND report IS NOT NULL ORDER BY id DESC LIMIT 1", [], |r| r.get(0)).optional()?)
    }

    pub(crate) fn update_github(
        &self,
        token: Option<&str>,
        force: bool,
        mut progress: impl FnMut(&Report) -> Result<()>,
        publish: impl FnOnce(rusqlite::Transaction<'_>) -> Result<()>,
    ) -> Result<(String, Report)> {
        let _lock = self.lock_github()?;
        let previous = self.github_revision()?;
        self.prune_github(previous.as_deref())?;
        let remote = self
            .remote
            .as_ref()
            .context("No tracked GitHub repository")?;
        progress(&Report::default())?;
        let download = remote.connect(token)?;
        let sha = download.sha.clone();
        let unchanged = previous.as_ref() == Some(&sha);
        if unchanged && !force {
            let snapshot = self.snapshot()?.context("Missing tracked snapshot")?;
            progress(&snapshot.report)?;
            return Ok((sha, snapshot.report));
        }
        let destination = self.root.join(&sha);
        if !unchanged {
            let staging = tempfile::Builder::new()
                .prefix("archive-")
                .tempdir_in(&self.root)?;
            download.fetch(token, staging.path(), &mut progress)?;
            progress(&Report::default())?;
            std::fs::rename(staging.path(), &destination)?;
        }
        let result = self.index_cached_github(&sha, progress, publish);
        let keep = if result.is_ok() {
            Some(sha.as_str())
        } else {
            previous.as_deref()
        };
        // The database is already committed on success; deferred cleanup can run next refresh.
        let _ = self.prune_github(keep);
        Ok((sha, result?))
    }

    fn lock_github(&self) -> Result<std::fs::File> {
        let file = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(self.root.join("refresh.lock"))?;
        file.try_lock()
            .context("Another StratiGraph instance is using this GitHub cache")?;
        Ok(file)
    }

    pub(crate) fn index_cached_github(
        &self,
        sha: &str,
        progress: impl FnMut(&Report) -> Result<()>,
        publish: impl FnOnce(rusqlite::Transaction<'_>) -> Result<()>,
    ) -> Result<Report> {
        ensure!(
            self.remote.is_some() && github::valid_commit(sha),
            "Invalid GitHub cache revision"
        );
        let dest = self.root.join(sha);
        let root = scan::root(&dest)?;
        ensure!(root == dest, "GitHub cache path changed");
        Ok(self
            .build_origin(Origin::Github(&root, sha), false, progress, publish)?
            .1)
    }

    fn prune_github(&self, active: Option<&str>) -> Result<()> {
        for entry in std::fs::read_dir(&self.root)? {
            let entry = entry?;
            let name = entry.file_name();
            if name.to_str().is_some_and(|n| {
                n.starts_with("archive-") || github::valid_commit(n) && Some(n) != active
            }) && entry.file_type()?.is_dir()
                && !scan::link(&entry.metadata()?)
            {
                std::fs::remove_dir_all(entry.path())?;
            }
        }
        Ok(())
    }
    fn build_origin(
        &self,
        origin: Origin<'_>,
        reuse: bool,
        mut progress: impl FnMut(&Report) -> Result<()>,
        publish: impl FnOnce(rusqlite::Transaction<'_>) -> Result<()>,
    ) -> Result<(SnapshotId, Report)> {
        let start = Instant::now();
        let config = self.config()?;
        let mut c = self.connect()?;
        let tx = c.transaction()?;
        tx.execute(
            "INSERT INTO snapshots(config,grammar,revision,definitions) VALUES(?,?,?,?)",
            params![
                serde_json::to_string(&config)?,
                crate::adapters::versions(),
                origin.revision(),
                crate::analysis::METRIC_VERSION
            ],
        )?;
        let id = tx.last_insert_rowid();
        let mut baseline = reuse
            .then(|| crate::refresh::Baseline::load(&tx, &config))
            .transpose()?;
        let mut documents = vec![];
        let mut writer = Writer {
            c: &tx,
            documents: &mut documents,
            baseline: baseline.as_mut(),
            sites: 0,
            id,
            check: &mut progress,
            last: Report::default(),
        };
        let mut report = match origin {
            Origin::Historical(history, revision) => {
                history.scan(revision, &config, &mut writer)?
            }
            Origin::Worktree => scan::scan(&self.root, &config, &mut writer)?,
            Origin::Github(root, _) => github::scan_archive(root, &config, &mut writer)?,
        };
        report.refresh = baseline.map(|b| b.finish());
        progress(&report)?;
        {
            let mut insert = tx.prepare(
                "INSERT INTO sites(snapshot,id,source,target,kind,evidence) VALUES(?,?,?,?,?,?)",
            )?;
            crate::resolver::resolve(&documents, |s| {
                if s.id % 64 == 0 {
                    progress(&report)?
                }
                insert.execute(params![
                    id,
                    s.id,
                    s.source,
                    s.target,
                    format!("{:?}", s.kind),
                    serde_json::to_string(&s)?
                ])?;
                Ok(())
            })?;
        }
        progress(&report)?;
        tx.execute(
            "INSERT INTO structures VALUES(?,?)",
            params![id, crate::resolver::RULE],
        )?;
        let (pairs, limited) = crate::similarity::compare(&documents, || progress(&report))?;
        if limited {
            report.diagnostic("Similarity limited to 128 eligible files and 500 matches".into());
        }
        tx.execute(
            "INSERT INTO similarity VALUES(?,?)",
            params![id, serde_json::to_string(&pairs)?],
        )?;

        report.elapsed_ms = start.elapsed().as_millis() as u64;
        tx.execute(
            "UPDATE snapshots SET report=? WHERE id=?",
            params![serde_json::to_string(&report)?, id],
        )?;
        if matches!(origin, Origin::Worktree | Origin::Github(..)) {
            self.reconcile(&tx, id)?;
            tx.execute(
                "DELETE FROM snapshots WHERE id<>? AND (revision IS NOT NULL)=?",
                params![id, self.remote.is_some()],
            )?;
        } else {
            tx.execute(
                "DELETE FROM snapshots WHERE revision IS NOT NULL AND id NOT IN
                (SELECT id FROM snapshots WHERE revision IS NOT NULL ORDER BY id DESC LIMIT 8)",
                [],
            )?;
        }
        progress(&report)?;
        publish(tx)?;
        Ok((SnapshotId(id), report))
    }
    pub fn search(
        &self,
        snapshot: SnapshotId,
        q: &str,
        page: usize,
        files: bool,
    ) -> Result<Vec<Hit>> {
        ensure!(
            q.len() <= 256 && page <= 22000,
            "Query or page exceeds limit"
        );
        let c = self.connect()?;
        let mut stmt = c.prepare(
            "SELECT f.id, h.id,f.path,h.symbol FROM files f JOIN hits h ON f.id=h.file
 WHERE f.snapshot=? AND instr(h.label,?)>0 AND (?=0 OR h.symbol IS NULL)
 ORDER BY f.path,h.id LIMIT 26 OFFSET ?",
        )?;
        let mut rows = stmt.query(params![
            snapshot.0,
            q.trim().to_lowercase(),
            files,
            page * 25
        ])?;
        let mut hits = vec![];
        while let Some(row) = rows.next()? {
            let symbol: Option<String> = row.get(3)?;
            hits.push(Hit {
                file: FileId(row.get(0)?),
                entity: if symbol.is_some() {
                    Some(EntityId(row.get(1)?))
                } else {
                    None
                },
                path: row.get(2)?,
                symbol: symbol.map(|s| serde_json::from_str(&s)).transpose()?,
            });
        }
        ensure!(
            !hits.is_empty()
                || c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM snapshots WHERE id=?)",
                    [snapshot.0],
                    |r| r.get::<_, bool>(0)
                )?,
            "Snapshot expired"
        );
        Ok(hits)
    }
    pub fn source(&self, snapshot: SnapshotId, file: FileId) -> Result<String> {
        let (path, hash, revision): (String, String, Option<String>) = self
            .connect()?
            .query_row(
                "SELECT path,hash,revision FROM files JOIN snapshots ON snapshots.id=files.snapshot WHERE snapshot=? AND files.id=?",
                params![snapshot.0, file.0],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .context("Snapshot expired. Refresh results.")?;
        ensure!(
            Path::new(&path)
                .components()
                .all(|p| matches!(p, std::path::Component::Normal(_))),
            "Invalid stored path"
        );
        let bytes = match revision {
            Some(revision) if self.remote.is_some() => {
                ensure!(github::valid_commit(&revision), "Invalid GitHub revision");
                let root = self.root.join(revision);
                ensure!(scan::root(&root)? == root, "GitHub cache path changed");
                github::source(&root, &path).context("GitHub source cache unavailable")?
            }
            Some(revision) => LocalHistory::open(&self.root)?
                .context("Local Git history unavailable")?
                .source(&revision, &path, MAX_FILE)
                .context("Historical source unavailable")?,
            None => scan::read(&self.root, &self.root.join(path), MAX_FILE)
                .context("Source unavailable or changed. Rescan this project.")?,
        };
        ensure!(
            blake3::hash(&bytes).to_hex().as_str() == hash,
            "Stale source. Rescan to update the index."
        );
        Ok(String::from_utf8(bytes)?)
    }

    pub fn github_permalink(
        &self,
        snapshot: SnapshotId,
        file: FileId,
        line: Option<usize>,
    ) -> Result<String> {
        let remote = self
            .remote
            .as_ref()
            .context("No GitHub origin for this project")?;
        let (path, sha): (String, String) = self.connect()?.query_row(
            "SELECT f.path,s.revision FROM files f JOIN snapshots s ON s.id=f.snapshot WHERE s.id=? AND f.id=? AND s.report IS NOT NULL",
            params![snapshot.0, file.0], |r| Ok((r.get(0)?,r.get(1)?)),
        ).context("GitHub source snapshot expired")?;
        Ok(remote.permalink(&sha, &path, line)?.into())
    }
}
struct Writer<'a> {
    baseline: Option<&'a mut crate::refresh::Baseline>,
    documents: &'a mut Vec<(i64, scan::Document)>,
    sites: usize,
    c: &'a Connection,
    id: i64,
    check: &'a mut dyn FnMut(&Report) -> Result<()>,
    last: Report,
}
impl scan::Sink for Writer<'_> {
    fn progress(&mut self, r: &Report) -> Result<()> {
        self.last.clone_from(r);
        (self.check)(r)
    }
    fn cached(&mut self, path: &str, hash: &str) -> Result<Option<scan::Document>> {
        match self.baseline.as_mut() {
            Some(b) => b.cached(self.c, path, hash),
            None => Ok(None),
        }
    }
    fn write(&mut self, d: scan::Document) -> Result<()> {
        if let Some(b) = self.baseline.as_mut() {
            b.observe(&d)
        }
        self.c.execute(
            "INSERT INTO files(snapshot,path,hash) VALUES(?,?,?)",
            params![self.id, d.path, d.hash],
        )?;
        let file = self.c.last_insert_rowid();
        let mut insert = self
            .c
            .prepare_cached("INSERT INTO hits(file,label,symbol) VALUES(?,?,?)")?;
        insert.execute(params![file, d.path.to_lowercase(), None::<String>])?;
        for (i, s) in d.symbols.iter().enumerate() {
            if i % 64 == 0 {
                (self.check)(&self.last)?;
            }
            insert.execute(params![
                file,
                s.qualified.to_lowercase(),
                serde_json::to_string(&s)?
            ])?;
        }
        self.sites += d.facts.sites.len();
        ensure!(self.sites <= 250000, "Snapshot reference limit reached");
        self.c.execute(
            "INSERT INTO measurements VALUES(?,?,?,?)",
            params![
                self.id,
                file,
                serde_json::to_string(&d.facts.metrics)?,
                d.errors
            ],
        )?;
        self.c
            .prepare_cached("INSERT INTO parse_cache VALUES(?,?,?)")?
            .execute(params![
                file,
                crate::refresh::FORMAT,
                serde_json::to_string(&d)?
            ])?;
        self.documents.push((file, d));
        Ok(())
    }
}
