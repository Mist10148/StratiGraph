use crate::{scan, Config, Report};
use anyhow::{bail, ensure, Context, Result};
use flate2::read::GzDecoder;
use reqwest::{
    blocking::{Client, Response},
    redirect::Policy,
    Url,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    time::Duration,
};

const DOWNLOAD: u64 = 96 * 1024 * 1024;
const EXPANDED: u64 = 512 * 1024 * 1024;

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Repository {
    owner: String,
    name: String,
    branch: String,
}

impl Repository {
    pub fn parse(address: &str, branch: &str) -> Result<Self> {
        let address = address.trim();
        let rest = address
            .strip_prefix("https://github.com/")
            .context("Enter a https://github.com/owner/repository URL")?;
        let (owner, name) = rest
            .trim_end_matches('/')
            .split_once('/')
            .context("Include both owner and repository name")?;
        let name = name.strip_suffix(".git").unwrap_or(name);
        ensure!(
            [owner, name].into_iter().all(|s| !s.is_empty()
                && s.len() <= 100
                && s != "."
                && s != ".."
                && s.bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.'))),
            "Invalid GitHub repository URL"
        );
        ensure!(
            branch.is_empty() || safe_branch(branch),
            "Invalid GitHub branch name"
        );
        Ok(Self {
            owner: owner.to_ascii_lowercase(),
            name: name.to_ascii_lowercase(),
            branch: branch.into(),
        })
    }

    pub fn url(&self) -> String {
        format!("https://github.com/{}/{}", self.owner, self.name)
    }
    pub fn label(&self) -> String {
        format!("{}/{}", self.owner, self.name)
    }
    pub fn branch(&self) -> &str {
        &self.branch
    }
    pub(crate) fn permalink(&self, sha: &str, path: &str, line: Option<usize>) -> Result<Url> {
        ensure!(
            valid_commit(sha) && safe_path(path),
            "Invalid GitHub source location"
        );
        ensure!(
            line.is_none_or(|n| (1..=crate::MAX_FILE + 1).contains(&n)),
            "Invalid line number"
        );
        let mut url = Url::parse(&self.url())?;
        url.path_segments_mut()
            .unwrap()
            .extend(["blob", sha])
            .extend(path.split('/'));
        if let Some(line) = line {
            url.set_fragment(Some(&format!("L{line}")));
        }
        Ok(url)
    }
    pub(crate) fn cache_id(&self) -> String {
        blake3::hash(format!("{}\n{}", self.url(), self.branch).as_bytes())
            .to_hex()
            .to_string()
    }

    fn endpoint(&self, segments: &[&str]) -> Url {
        let mut url = Url::parse("https://api.github.com").unwrap();
        url.path_segments_mut()
            .unwrap()
            .extend(["repos", &self.owner, &self.name])
            .extend(segments);
        url
    }

    pub(crate) fn connect(&self, secret: Option<&str>) -> Result<Download> {
        let client = client()?;
        let branch = if self.branch.is_empty() {
            #[derive(Deserialize)]
            struct Metadata {
                default_branch: String,
            }
            let data: Metadata = limited_json(api(&client, self.endpoint(&[]), secret)?)?;
            data.default_branch
        } else {
            self.branch.clone()
        };
        ensure!(
            safe_branch(&branch),
            "GitHub returned an unsupported branch name"
        );
        let mut segments = vec!["git", "ref", "heads"];
        segments.extend(branch.split('/'));
        #[derive(Deserialize)]
        struct Reference {
            object: Object,
        }
        #[derive(Deserialize)]
        struct Object {
            sha: String,
        }
        let reference: Reference = limited_json(api(&client, self.endpoint(&segments), secret)?)?;
        let sha = reference.object.sha;
        ensure!(valid_commit(&sha), "GitHub returned an invalid commit ID");
        Ok(Download {
            client,
            archive: self.endpoint(&["tarball", &sha]),
            sha,
        })
    }
}

fn safe_branch(name: &str) -> bool {
    name.len() <= 200
        && !name.contains("..")
        && !name.contains("@{")
        && name != "@"
        && name.split('/').all(|part| {
            !part.is_empty()
                && !part.starts_with('.')
                && !part.ends_with('.')
                && !part.ends_with(".lock")
                && !part
                    .chars()
                    .any(|c| c.is_control() || c.is_whitespace() || "~^:?*[\\".contains(c))
        })
}

pub(crate) fn valid_commit(sha: &str) -> bool {
    sha.len() == 40 && sha.bytes().all(|b| b.is_ascii_hexdigit())
}

pub(crate) fn client() -> Result<Client> {
    Ok(Client::builder()
        .user_agent("StratiGraph")
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(35))
        .build()?)
}

fn api(client: &Client, url: Url, secret: Option<&str>) -> Result<Response> {
    let mut get = client
        .get(url)
        .header("Accept", "application/vnd.github+json");
    if let Some(secret) = secret {
        get = get.bearer_auth(secret);
    }
    let result = get
        .send()
        .map_err(|_| anyhow::anyhow!("GitHub request failed or timed out"))?;
    let status = result.status();
    if status.is_success() || status.is_redirection() {
        return Ok(result);
    }
    match status.as_u16() {
        401 => bail!("GitHub credentials expired or were rejected"),
        403 | 429 => bail!(
            "GitHub denied access or rate limited requests. Check token approval and retry later."
        ),
        404 => bail!(
            "GitHub repository or branch unavailable. Check the URL, branch, and read access."
        ),
        _ => bail!("GitHub returned HTTP {}", status.as_u16()),
    }
}

pub(crate) fn limited_json<T: serde::de::DeserializeOwned>(response: Response) -> Result<T> {
    let mut bytes = Vec::new();
    response
        .take(256 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| anyhow::anyhow!("Could not read service response"))?;
    ensure!(
        bytes.len() <= 256 * 1024,
        "Service response exceeds the limit"
    );
    Ok(serde_json::from_slice(&bytes).context("Invalid service response")?)
}

pub(crate) struct Download {
    client: Client,
    archive: Url,
    pub(crate) sha: String,
}

impl Download {
    pub(crate) fn fetch(
        &self,
        secret: Option<&str>,
        root: &Path,
        progress: &mut impl FnMut(&Report) -> Result<()>,
    ) -> Result<()> {
        let redirect = api(&self.client, self.archive.clone(), secret)?;
        ensure!(
            redirect.status().is_redirection(),
            "GitHub did not return an archive location"
        );
        let url = Url::parse(
            redirect
                .headers()
                .get("location")
                .context("GitHub omitted the archive location")?
                .to_str()?,
        )
        .map_err(|_| anyhow::anyhow!("Invalid GitHub archive location"))?;
        ensure!(
            url.scheme() == "https"
                && url.host_str() == Some("codeload.github.com")
                && url.port().is_none()
                && url.username().is_empty()
                && url.password().is_none(),
            "Unexpected GitHub archive destination"
        );
        drop(redirect);
        progress(&Report::default())?;
        let response = self
            .client
            .get(url)
            .send()
            .map_err(|_| anyhow::anyhow!("GitHub archive download failed or timed out"))?;
        ensure!(response.status().is_success(), "GitHub archive unavailable");
        ensure!(
            response.content_length().is_none_or(|n| n <= DOWNLOAD),
            "GitHub archive exceeds the download limit"
        );
        let compressed = response.take(DOWNLOAD + 1);
        let mut expanded = GzDecoder::new(compressed).take(EXPANDED + 1);
        unpack(&mut expanded, root, progress)?;
        io::copy(&mut expanded, &mut io::sink())
            .map_err(|_| anyhow::anyhow!("Incomplete GitHub archive"))?;
        ensure!(
            expanded.limit() > 0 && expanded.into_inner().into_inner().limit() > 0,
            "GitHub archive exceeds the read limit"
        );
        Ok(())
    }
}

// The archive never supplies filesystem paths. Files use numeric cache names;
// the manifest is the only map back to the original repository paths.
fn unpack(
    reader: impl Read,
    root: &Path,
    progress: &mut impl FnMut(&Report) -> Result<()>,
) -> Result<()> {
    let mut archive = tar::Archive::new(reader);
    let mut entries = Vec::new();
    let mut seen = HashSet::new();
    let mut report = Report::default();
    let mut bytes = 0;
    for item in archive.entries()? {
        progress(&report)?;
        let mut item = item.map_err(|_| anyhow::anyhow!("Invalid GitHub archive entry"))?;
        report.discovered += 1;
        ensure!(
            report.discovered <= 200_000,
            "GitHub archive contains too many entries"
        );
        if item.header().entry_type().is_dir() {
            continue;
        }
        let path = item.path_bytes();
        let relative = std::str::from_utf8(&path)
            .ok()
            .and_then(|p| p.split_once('/').map(|(_, p)| p));
        let Some(relative) = relative.filter(|p| safe_path(p)) else {
            report.skip("invalid path");
            continue;
        };
        if !item.header().entry_type().is_file() {
            report.skip("link or special entry");
            continue;
        }
        if crate::adapters::detect(Path::new(relative)).is_none() {
            report.skip("unsupported");
            continue;
        }
        if item.size() > crate::MAX_FILE as u64 {
            report.skip("oversized");
            continue;
        }
        ensure!(
            seen.insert(relative.to_owned()),
            "Duplicate path in GitHub archive"
        );
        bytes += item.size();
        ensure!(
            entries.len() < 50_000 && bytes <= Config::default().total as u64,
            "GitHub source cache exceeds its limit"
        );
        entries.push(relative.to_owned());
        let output = blob(root, entries.last().unwrap());
        let length = io::copy(&mut item, &mut fs::File::create(output)?)
            .map_err(|_| anyhow::anyhow!("Could not cache GitHub source"))?;
        ensure!(length == item.size(), "Incomplete GitHub file");
    }
    entries.sort_unstable();
    fs::write(
        root.join("manifest.json"),
        serde_json::to_vec(&(entries, report))?,
    )?;
    Ok(())
}

fn safe_path(path: &str) -> bool {
    path.len() <= 1024
        && !path.contains('\\')
        && !path.contains(':')
        && !path.chars().any(char::is_control)
        && path
            .split('/')
            .all(|p| !p.is_empty() && p != "." && p != "..")
}
fn blob(root: &Path, path: &str) -> PathBuf {
    root.join(blake3::hash(path.as_bytes()).to_hex().as_str())
}

pub(crate) fn source(root: &Path, path: &str) -> Result<Vec<u8>> {
    ensure!(safe_path(path), "Invalid GitHub source path");
    scan::read(root, &blob(root, path), crate::MAX_FILE)
}

pub(crate) fn scan_archive(
    root: &Path,
    config: &Config,
    sink: &mut dyn scan::Sink,
) -> Result<Report> {
    let (files, mut report): (Vec<String>, Report) = serde_json::from_slice(&scan::read(
        root,
        &root.join("manifest.json"),
        60 * 1024 * 1024,
    )?)?;
    let mut bytes = 0;
    for (index, path) in files.into_iter().enumerate() {
        sink.progress(&report)?;
        if index >= config.files {
            report.truncated = true;
            report.skip("file count limit");
            break;
        }
        if path.split('/').any(|name| scan::excluded(config, name)) {
            report.skip("ignored");
            continue;
        }
        let adapter =
            crate::adapters::detect(Path::new(&path)).context("Invalid cached source type")?;
        let raw = source(root, &path)?;
        if raw.len() > config.bytes {
            report.skip("oversized");
            continue;
        }
        if raw.len() > config.total - bytes {
            report.skip("byte budget");
            continue;
        }
        bytes += raw.len();
        scan::ingest(sink, &mut report, adapter, path, &raw)?;
    }
    report.diagnostic(
        "GitHub commit archive: tracked files only, subject to GitHub archive settings".into(),
    );
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origins_and_archive_paths_are_bounded() -> Result<()> {
        let repo = Repository::parse("https://github.com/Owner/Repo.git", "feature/test")?;
        assert_eq!(repo.url(), "https://github.com/owner/repo");
        for url in [
            "https://github.com.evil.example/a/b",
            "https://github.com/a/../b",
            "https://github.com/a/b?extra",
        ] {
            assert!(Repository::parse(url, "").is_err());
        }
        assert!(Repository::parse(&repo.url(), "refs/../main").is_err());
        for path in [
            "../file.rs",
            "dir\\file.rs",
            "a:stream.rs",
            "/absolute.rs",
            "dir//file.rs",
        ] {
            assert!(!safe_path(path));
        }
        let sha = "f".repeat(40);
        assert_eq!(
            repo.permalink(&sha, "src/foo #.rs", Some(2))?.as_str(),
            format!("https://github.com/owner/repo/blob/{sha}/src/foo%20%23.rs#L2")
        );
        Ok(())
    }

    #[test]
    fn archive_uses_owned_cache_and_snapshot_source_survives_restart() -> Result<()> {
        let data = tempfile::tempdir()?;
        let cache = data.path().join("cache");
        let indexes = data.path().join("indexes");
        let target = Repository::parse("https://github.com/example/project", "main")?;
        let store = crate::Store::open_github(target.clone(), &cache, &indexes)?;
        let bytes = b"pub fn cached() {}\n";
        let mut archive = tar::Builder::new(Vec::new());
        let mut header = tar::Header::new_gnu();
        header.set_size(bytes.len() as u64);
        header.set_mode(0o644);
        archive.append_data(&mut header, "project-1/src/lib.rs", bytes.as_slice())?;
        let mut link = tar::Header::new_gnu();
        link.set_size(0);
        link.set_entry_type(tar::EntryType::Symlink);
        archive.append_link(&mut link, "project-1/src/linked.rs", "../../outside.rs")?;
        let sha = "a".repeat(40);
        let root = store.root.join(&sha);
        fs::create_dir(&root)?;
        unpack(archive.into_inner()?.as_slice(), &root, &mut |_| Ok(()))?;
        let report = store.index_cached_github(&sha, |_| Ok(()), |tx| Ok(tx.commit()?))?;
        assert_eq!(report.indexed, 1);
        assert_eq!(report.skipped.get("link or special entry"), Some(&1));
        let store = crate::Store::open_github(target, &cache, &indexes)?;
        let snapshot = store.snapshot()?.unwrap().id;
        let hit = store
            .search(snapshot.clone(), "cached", 0, false)?
            .pop()
            .unwrap();
        assert_eq!(
            store.source(snapshot.clone(), hit.file)?,
            std::str::from_utf8(bytes)?
        );
        assert!(store.wiki_file(snapshot, crate::FileId(-1)).is_err());
        Ok(())
    }

    #[test]
    #[ignore = "makes read-only requests to a public GitHub repository"]
    fn public_github_end_to_end() -> Result<()> {
        let data = tempfile::tempdir()?;
        let repo = Repository::parse("https://github.com/rust-lang/log", "")?;
        let store = crate::Store::open_github(
            repo,
            &data.path().join("cache"),
            &data.path().join("index"),
        )?;
        let (_, report) = store.update_github(None, false, |_| Ok(()), |tx| Ok(tx.commit()?))?;
        assert!(report.indexed > 0);
        let snapshot = store.snapshot()?.unwrap().id;
        let hit = store.search(snapshot.clone(), "", 0, true)?.remove(0);
        assert!(!store.source(snapshot.clone(), hit.file.clone())?.is_empty());
        assert!(store
            .github_permalink(snapshot, hit.file, Some(1))?
            .ends_with("#L1"));
        Ok(())
    }
}
