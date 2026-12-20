use crate::{parser::Facts, Config, Report, Symbol};
use anyhow::{ensure, Context, Result};
use ignore::gitignore::{Gitignore, GitignoreBuilder};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

pub fn root(path: &Path) -> Result<PathBuf> {
    let p = dunce::canonicalize(path).context("Folder unavailable")?;
    ensure!(
        p.is_dir() && p.to_str().is_some(),
        "Select a valid Unicode folder"
    );
    fs::read_dir(&p).context("Folder is not readable")?;
    Ok(p)
}
pub(crate) fn link(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    m.is_symlink()
}
fn check(base: &Path, path: &Path) -> Result<()> {
    let mut here = base.to_owned();
    for part in path.strip_prefix(base)?.components() {
        ensure!(
            matches!(part, std::path::Component::Normal(_)),
            "Unsafe path"
        );
        here.push(part);
        ensure!(!link(&fs::symlink_metadata(&here)?), "Link skipped");
    }
    let canonical = dunce::canonicalize(path)?;
    if canonical != path {
        // Windows retains the verbatim prefix for a long descendant even
        // when the short root has none. Compare both in verbatim form.
        #[cfg(windows)]
        {
            let root = fs::canonicalize(base)?;
            ensure!(dunce::simplified(&root) == base, "Root changed");
            let expected = root.join(here.strip_prefix(base)?);
            ensure!(canonical == expected, "Path changed");
        }
        #[cfg(not(windows))]
        anyhow::bail!("Path changed");
    }
    Ok(())
}
pub(crate) fn read(base: &Path, path: &Path, limit: usize) -> Result<Vec<u8>> {
    check(base, path)?;
    let file = fs::File::open(path)?;
    let meta = file.metadata()?;
    ensure!(
        meta.is_file() && meta.len() <= limit as u64,
        "Unsupported size"
    );
    check(base, path)?;
    let identity = same_file::Handle::from_file(file.try_clone()?)?;
    ensure!(
        identity == same_file::Handle::from_path(path)?,
        "File changed"
    );
    let mut bytes = Vec::new();
    (&file).take(limit as u64 + 1).read_to_end(&mut bytes)?;
    ensure!(
        bytes.len() as u64 == meta.len() && file.metadata()?.modified()? == meta.modified()?,
        "File changed"
    );
    Ok(bytes)
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Document {
    pub path: String,
    pub hash: String,
    pub symbols: Vec<Symbol>,
    pub facts: Facts,
    pub errors: bool,
}
pub trait Sink {
    fn cached(&mut self, _path: &str, _hash: &str) -> Result<Option<Document>> {
        Ok(None)
    }

    fn progress(&mut self, report: &Report) -> Result<()>;
    fn write(&mut self, doc: Document) -> Result<()>;
}
struct Walk<'a> {
    base: &'a Path,
    config: &'a Config,
    sink: &'a mut dyn Sink,
    report: Report,
    rules: Vec<Gitignore>,
    candidates: usize,
    used: usize,
}
impl Walk<'_> {
    fn visit(&mut self, dir: &Path) -> Result<()> {
        check(self.base, dir)?;
        let mut builder = GitignoreBuilder::new(dir);
        for name in [".gitignore", ".ignore"] {
            let path = dir.join(name);
            if path.try_exists()? {
                let bytes =
                    read(self.base, &path, 262144).context("Cannot safely load ignore file")?;
                for line in std::str::from_utf8(&bytes)?.lines() {
                    builder.add_line(None, line)?;
                }
            }
        }
        self.rules.push(builder.build()?);
        let mut entries = Vec::new();
        for entry in fs::read_dir(dir)? {
            if entries.len() % 128 == 0 {
                self.sink.progress(&self.report)?;
            }
            ensure!(entries.len() < 100000, "Directory entry limit exceeded");
            entries.push(entry?);
        }
        entries.sort_by_key(|e| e.file_name());
        for entry in entries {
            self.sink.progress(&self.report)?;
            if self.report.truncated {
                break;
            }
            let p = entry.path();
            let r = &mut self.report;
            r.discovered += 1;
            if r.discovered > 200000 {
                r.truncated = true;
                r.skip("entry limit");
                break;
            }
            let Ok(m) = fs::symlink_metadata(&p) else {
                r.skip("unreadable");
                continue;
            };
            if link(&m) {
                r.skip("link");
                continue;
            }
            let Some(name) = p.file_name().and_then(|n| n.to_str()) else {
                r.skip("invalid path");
                continue;
            };
            if excluded(self.config, name)
                || self
                    .rules
                    .iter()
                    .rev()
                    .map(|g| g.matched(&p, m.is_dir()))
                    .find(|v| !v.is_none())
                    .is_some_and(|v| v.is_ignore())
            {
                r.skip("ignored");
                continue;
            }
            if m.is_dir() {
                if self.rules.len() >= 48 {
                    r.skip("depth limit");
                    continue;
                }
                r.discovered -= 1;
                if fs::read_dir(&p).is_err() {
                    r.discovered += 1;
                    r.skip("unreadable");
                    continue;
                }
                self.visit(&p)?;
                continue;
            }
            let Some(adapter) = crate::adapters::detect(&p).filter(|_| m.is_file()) else {
                r.skip("unsupported");
                continue;
            };
            if self.candidates == self.config.files {
                r.truncated = true;
                r.skip("file count limit");
                break;
            }
            self.candidates += 1;
            if m.len() > self.config.bytes as u64 {
                r.skip("oversized");
                continue;
            }
            if m.len() as usize > self.config.total - self.used {
                r.skip("byte budget");
                continue;
            }
            let path = p
                .strip_prefix(self.base)?
                .to_string_lossy()
                .replace('\\', "/");
            let Ok(bytes) = read(
                self.base,
                &p,
                self.config.bytes.min(self.config.total - self.used),
            ) else {
                r.skip("unreadable or changed");
                continue;
            };
            self.used += bytes.len();
            ingest(self.sink, r, adapter, path, &bytes)?;
        }
        self.rules.pop();
        Ok(())
    }
}
pub(crate) fn excluded(config: &Config, name: &str) -> bool {
    [
        ".git",
        ".svn",
        ".hg",
        "target",
        "node_modules",
        "dist",
        "build",
    ]
    .iter()
    .any(|s| s.eq_ignore_ascii_case(name))
        || config.exclude.iter().any(|s| s.eq_ignore_ascii_case(name))
}

pub(crate) fn ingest(
    sink: &mut dyn Sink,
    r: &mut Report,
    adapter: &crate::adapters::Adapter,
    path: String,
    bytes: &[u8],
) -> Result<()> {
    if bytes.contains(&0) {
        r.skip("binary");
        return Ok(());
    }
    let Ok(text) = std::str::from_utf8(bytes) else {
        r.skip("invalid UTF-8");
        return Ok(());
    };
    let hash = blake3::hash(bytes).to_hex().to_string();
    sink.progress(r)?;
    let parsed = match sink.cached(&path, &hash)? {
        Some(doc) => Ok(doc),
        None => (adapter.extract)(text).map(|(symbols, errors, facts)| Document {
            path: path.clone(),
            hash,
            symbols,
            errors,
            facts,
        }),
    };
    match parsed {
        Ok(doc) => {
            let coverage = r.languages.entry(adapter.language.into()).or_default();
            coverage.files += 1;
            coverage.symbols += doc.symbols.len();
            coverage.syntax_errors += usize::from(doc.errors);
            coverage.unsupported_sites += doc
                .facts
                .sites
                .iter()
                .filter(|s| s.reason.is_some())
                .count();
            if doc.errors {
                r.diagnostic(format!("{path} · {}", adapter.diagnostic))
            }
            r.symbols += doc.symbols.len();
            ensure!(r.symbols <= 500000, "Symbol limit exceeded");
            sink.progress(r)?;
            sink.write(doc)?;
            r.indexed += 1;
        }
        Err(e) => {
            r.languages
                .entry(adapter.language.into())
                .or_default()
                .failed += 1;
            r.failed += 1;
            r.diagnostic(format!("{path} · {e}"))
        }
    }
    Ok(())
}

pub fn scan(base: &Path, config: &Config, sink: &mut dyn Sink) -> Result<Report> {
    config.validate()?;
    let mut walk = Walk {
        base,
        config,
        sink,
        report: Report::default(),
        rules: vec![],
        candidates: 0,
        used: 0,
    };
    walk.visit(base)?;
    Ok(walk.report)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[derive(Default)]
    struct Collector(Vec<Document>);
    impl Sink for Collector {
        fn progress(&mut self, _: &Report) -> Result<()> {
            Ok(())
        }
        fn write(&mut self, d: Document) -> Result<()> {
            self.0.push(d);
            Ok(())
        }
    }
    #[test]
    fn boundaries() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let p = root(temp.path())?;
        let config = Config {
            bytes: 9,
            files: 2,
            total: 18,
            ..Default::default()
        };
        for f in ["a.rs", "b.rs"] {
            fs::write(p.join(f), "fn a() {}")?
        }
        let run = |c: &Config| scan(&p, c, &mut Collector::default());
        assert_eq!(run(&config)?.indexed, 2);
        assert_eq!(
            run(&Config {
                total: 17,
                ..config.clone()
            })?
            .skipped["byte budget"],
            1
        );
        fs::write(p.join("c.rs"), "fn c() {} ")?;
        assert!(run(&config)?.truncated);
        fs::write(p.join("d.rs"), [0])?;
        fs::write(p.join("e.rs"), [255])?;
        fs::write(p.join("f.rs"), "")?;
        fs::write(p.join(".gitignore"), "f.rs")?;
        let r = run(&Config {
            files: 20,
            total: 100,
            ..config
        })?;
        for key in [
            "oversized",
            "binary",
            "invalid UTF-8",
            "ignored",
            "unsupported",
        ] {
            assert_eq!(r.skipped[key], 1)
        }
        assert_eq!(
            r.discovered,
            r.indexed + r.failed + r.skipped.values().sum::<usize>()
        );
        assert!(read(&p, &p.join("../a.rs"), 10).is_err());
        assert!(read(&p, &p.join("missing.rs"), 10).is_err());
        Ok(())
    }
}
