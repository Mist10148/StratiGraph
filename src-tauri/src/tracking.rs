use super::Desktop;
use anyhow::{ensure, Context, Result};
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use strata::{github::Repository, Store};
use tauri::Manager;

#[derive(Deserialize, Serialize)]
struct Saved {
    url: String,
    branch: String,
}

pub(super) struct Tracking {
    data: PathBuf,
}

impl Tracking {
    pub(super) fn new(data: PathBuf) -> Self {
        Self { data }
    }
    pub(super) fn open(&self, target: Repository, indexes: &Path) -> Result<Store> {
        Store::open_github(target, &self.data.join("repositories"), indexes)
    }
    pub(super) fn restore(&self, indexes: &Path) -> Result<Option<Store>> {
        match fs::read(self.data.join("selected.json")) {
            Ok(bytes) => {
                ensure!(bytes.len() <= 4096, "Invalid saved GitHub selection");
                let saved: Saved = serde_json::from_slice(&bytes)?;
                Ok(Some(self.open(
                    Repository::parse(&saved.url, &saved.branch)?,
                    indexes,
                )?))
            }
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }
    pub(super) fn select(&self, store: &Store, token: Option<&str>) -> Result<()> {
        let remote = store.remote().context("Missing GitHub origin")?;
        if let Some(token) = token.filter(|s| !s.is_empty()) {
            ensure!(
                token.len() <= 256
                    && token.starts_with("github_pat_")
                    && token
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'_'),
                "Use a GitHub fine-grained token with Contents read access"
            );
            Self::save_token(store, token)?;
        }
        let saved = Saved {
            url: remote.url(),
            branch: remote.branch().to_owned(),
        };
        let mut file = tempfile::NamedTempFile::new_in(&self.data)?;
        serde_json::to_writer(&mut file, &saved)?;
        file.persist(self.data.join("selected.json"))?;
        Ok(())
    }
    pub(super) fn clear_selection(&self) -> Result<()> {
        match fs::remove_file(self.data.join("selected.json")) {
            Err(e) if e.kind() != ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
    pub(super) fn disconnect(&self, store: &Store) -> Result<()> {
        Self::delete_token(store)?;
        self.clear_selection()
    }
    #[cfg(windows)]
    fn credential(store: &Store) -> Result<keyring::Entry> {
        Ok(keyring::Entry::new("StratiGraph GitHub", &store.repo.0)?)
    }
    #[cfg(windows)]
    fn save_token(store: &Store, token: &str) -> Result<()> {
        Ok(Self::credential(store)?.set_password(token)?)
    }
    #[cfg(windows)]
    pub(super) fn token(&self, store: &Store) -> Result<Option<String>> {
        match Self::credential(store)?.get_password() {
            Ok(token) => Ok(Some(token)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }
    #[cfg(windows)]
    fn delete_token(store: &Store) -> Result<()> {
        match Self::credential(store)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
    #[cfg(not(windows))]
    fn save_token(_: &Store, _: &str) -> Result<()> {
        anyhow::bail!("Private GitHub tracking requires Windows Credential Manager")
    }
    #[cfg(not(windows))]
    pub(super) fn token(&self, _: &Store) -> Result<Option<String>> {
        Ok(None)
    }
    #[cfg(not(windows))]
    fn delete_token(_: &Store) -> Result<()> {
        Ok(())
    }
}

pub(super) fn start(app: tauri::AppHandle) -> Result<()> {
    std::thread::Builder::new()
        .name("wiki-refresh".into())
        .spawn(move || {
            let mut observed = None;
            let mut watcher = None;
            let mut changed = Arc::new(Mutex::new(None));
            let mut next = Instant::now();
            let mut terminal = None;
            loop {
                std::thread::sleep(Duration::from_millis(500));
                let state = app.state::<Desktop>();
                // Keep selection and job start under the same lock used by Open Folder.
                let selection = state.selected.lock().unwrap();
                let id = selection.as_ref().map(|s| &s.repo);
                if observed.as_ref() != id {
                    observed = id.cloned();
                    changed = Arc::new(Mutex::new(None));
                    watcher = selection
                        .as_ref()
                        .filter(|s| s.remote().is_none())
                        .and_then(|s| watch(s, changed.clone()).ok());
                    next = Instant::now();
                    terminal = None;
                }
                let Some(store) = &*selection else { continue };
                let event = state.jobs.status();
                if event.as_ref().is_some_and(|e| e.running()) {
                    continue;
                }
                let now = Instant::now();
                if store.remote().is_some() {
                    let same = event.as_ref().filter(|e| e.repo == store.repo);
                    if let Some(done) = same.filter(|e| terminal.as_ref() != Some(&e.job)) {
                        terminal = Some(done.job.clone());
                        next = now
                            + Duration::from_secs(if done.state == "failed" { 180 } else { 60 });
                    }
                    if now >= next {
                        if let Ok(token) = state.tracking.token(store) {
                            let _ = state.jobs.github(store.clone(), token, false);
                        }
                        next = now + Duration::from_secs(60);
                    }
                }
                if watcher.is_some() && store.remote().is_none() {
                    let mut signal = changed.lock().unwrap();
                    if signal.is_some_and(|at| {
                        now.saturating_duration_since(at) >= Duration::from_millis(800)
                    }) {
                        *signal = None;
                        if store.snapshot().is_ok_and(|s| s.is_some()) {
                            let _ = state.jobs.refresh(store.clone());
                        }
                    }
                }
            }
        })?;
    Ok(())
}

fn watch(store: &Store, changed: Arc<Mutex<Option<Instant>>>) -> Result<RecommendedWatcher> {
    let base = store.root.clone();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
        let should_refresh = match event {
            Ok(event) => {
                !event.kind.is_access()
                    && (event.need_rescan()
                        || event.paths.iter().any(|p| {
                            p.strip_prefix(&base).is_ok_and(|p| {
                                !p.components().any(|part| {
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
                                    .any(|name| part.as_os_str().eq_ignore_ascii_case(name))
                                })
                            })
                        }))
            }
            Err(_) => true,
        };
        if should_refresh {
            *changed.lock().unwrap() = Some(Instant::now());
        }
    })?;
    watcher.watch(&store.root, RecursiveMode::Recursive)?;
    Ok(watcher)
}
