#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::Deserialize;
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex};
use strata::{Config, FileId, JobId, Jobs, RepoId, SnapshotId, Store};
use tauri::Manager;

struct Desktop {
    data: PathBuf,
    models: PathBuf,
    selected: Mutex<Option<Store>>,
    jobs: Jobs,
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    Status,
    Models {
        action: ModelRequest,
    },
    Structure {
        snapshot: SnapshotId,
        filter: Box<strata::view::Filter>,
    },
    Suppress {
        snapshot: SnapshotId,
        id: String,
        scope: String,
        reason: Option<String>,
    },
    Pick,
    Start,
    Refresh,
    History {
        revision: String,
        commits: usize,
        focus: Option<String>,
        results: usize,
    },
    IndexRevision {
        revision: String,
    },
    HistoricalSnapshots,
    Compare {
        base: SnapshotId,
        head: SnapshotId,
        limit: usize,
    },
    Impact {
        snapshot: SnapshotId,
        path: String,
        limits: strata::impact::Limits,
    },
    Predict {
        snapshot: SnapshotId,
        path: String,
        limit: usize,
    },
    Study {
        snapshot: SnapshotId,
        seed: u64,
    },
    Cancel {
        job: JobId,
    },
    Save {
        config: Config,
    },
    Remove,
    Search {
        snapshot: SnapshotId,
        query: String,
        page: usize,
        files: bool,
    },
    Source {
        snapshot: SnapshotId,
        file: FileId,
    },
    Wiki {
        snapshot: SnapshotId,
        package: Option<String>,
        page: usize,
    },
    WikiFile {
        snapshot: SnapshotId,
        file: FileId,
    },
    WikiSearch {
        snapshot: SnapshotId,
        question: String,
    },
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum ModelRequest {
    List,
    Import,
    Select { id: String },
    Disable,
    Remove { id: String },
}

impl Desktop {
    fn models(&self, request: ModelRequest) -> anyhow::Result<Value> {
        let registry = strata::models::Registry::open(&self.models)?;
        match request {
            ModelRequest::List => {}
            ModelRequest::Import => {
                if let Some(path) = rfd::FileDialog::new()
                    .set_title("Import a trusted StratiGraph experiment report")
                    .add_filter("JSON report", &["json"])
                    .pick_file()
                {
                    registry.import(&strata::models::read_report(&path)?)?;
                }
            }
            ModelRequest::Select { id } => registry.select(Some(&id))?,
            ModelRequest::Disable => registry.select(None)?,
            ModelRequest::Remove { id } => registry.remove(&id)?,
        }
        Ok(json!(registry.list()?))
    }

    fn handle(&self, request: Request, repo: Option<RepoId>) -> anyhow::Result<Value> {
        if let Request::Models { action } = request {
            return self.models(action);
        }
        let picked = if matches!(request, Request::Pick) {
            rfd::FileDialog::new()
                .set_title("Open a local source project")
                .pick_folder()
        } else {
            None
        };
        let mut selected = self.selected.lock().unwrap();
        let event = self.jobs.status();
        let busy = event.as_ref().is_some_and(|e| e.running());
        if let Some(path) = picked {
            anyhow::ensure!(!busy, "Wait for the active scan");
            *selected = Some(Store::open(&path, &self.data)?);
        }
        let Some(store) = selected.as_ref() else {
            return Ok(json!({"defaults":Config::default()}));
        };
        if !matches!(request, Request::Status | Request::Pick) {
            anyhow::ensure!(repo.as_ref() == Some(&store.repo), "Project changed");
        }
        match request {
            Request::Models { .. } => unreachable!("model registry requests handled above"),
            Request::Status | Request::Pick => {}
            Request::Refresh => return Ok(json!(self.jobs.refresh(store.clone())?)),
            Request::Start => return Ok(json!(self.jobs.start(store.clone())?)),
            Request::IndexRevision { revision } => {
                return Ok(json!(self.jobs.revision(store.clone(), revision)?))
            }
            Request::History {
                revision,
                commits,
                focus,
                results,
            } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.history(
                    &revision,
                    commits,
                    focus.as_deref(),
                    results
                )?));
            }
            Request::HistoricalSnapshots => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.historical_snapshots()?));
            }
            Request::Compare { base, head, limit } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.compare(base, head, limit)?));
            }
            Request::Impact {
                snapshot,
                path,
                limits,
            } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.impact(snapshot, &path, limits)?));
            }
            Request::Predict {
                snapshot,
                path,
                limit,
            } => {
                let s = store.clone();
                drop(selected);
                let registry = strata::models::Registry::open(&self.models)?;
                return Ok(json!(registry.rank(&s, snapshot, &path, limit)?));
            }
            Request::Study { snapshot, seed } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.structural_study(snapshot, seed)?));
            }
            Request::Cancel { job } => self.jobs.cancel(store.repo.clone(), job)?,
            Request::Save { config } => {
                anyhow::ensure!(!busy, "Scan in progress");
                store.save(&config)?;
            }
            Request::Remove => {
                anyhow::ensure!(!busy, "Scan in progress");
                store.remove()?;
            }
            Request::Structure { snapshot, filter } => {
                let s = store.clone();
                drop(selected);
                return s.analyze(snapshot)?.view(*filter);
            }
            Request::Suppress {
                snapshot,
                id,
                scope,
                reason,
            } => {
                anyhow::ensure!(!busy, "Scan in progress");
                let s = store.clone();
                drop(selected);
                s.suppress(snapshot, &id, &scope, reason.as_deref())?;
                return Ok(Value::Null);
            }
            Request::Search {
                snapshot,
                query,
                page,
                files,
            } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.search(snapshot, &query, page, files)?));
            }
            Request::Source { snapshot, file } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.source(snapshot, file)?));
            }
            Request::Wiki {
                snapshot,
                package,
                page,
            } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.wiki(snapshot, package.as_deref(), page)?));
            }
            Request::WikiFile { snapshot, file } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.wiki_file(snapshot, file)?));
            }
            Request::WikiSearch { snapshot, question } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.wiki_search(snapshot, &question)?));
            }
        }
        // Read the job first so a completed event always includes its snapshot.
        let event = self.jobs.status().filter(|e| e.repo == store.repo);
        Ok(json!({
            "repo": store.repo, "root": store.root, "event": event,
            "config": store.config()?, "defaults": Config::default(),
            "snapshot": store.snapshot()?
        }))
    }
}
#[tauri::command]
async fn request(
    app: tauri::AppHandle,
    action: Request,
    repo: Option<RepoId>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Desktop>()
            .handle(action, repo)
            .map_err(|e| format!("{e:#}"))
    })
    .await
    .map_err(|_| "Desktop operation interrupted".to_owned())?
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let local = app.path().app_local_data_dir()?;
            let data = local.join("indexes");
            let selected = std::env::args_os()
                .nth(1)
                .map(PathBuf::from)
                .filter(|p| p.is_dir())
                .and_then(|p| Store::open(&p, &data).ok());
            app.manage(Desktop {
                data,
                models: local.join("models"),
                selected: Mutex::new(selected),
                jobs: Jobs::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![request])
        .run(tauri::generate_context!())
        .expect("launch StratiGraph");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn selection_owns_requests() -> anyhow::Result<()> {
        let dir = tempfile::tempdir()?;
        let data = tempfile::tempdir()?;
        let store = Store::open(dir.path(), data.path())?;
        let id = store.repo.clone();
        let desktop = Desktop {
            data: data.path().to_owned(),
            models: data.path().join("models"),
            selected: Mutex::new(Some(store)),
            jobs: Jobs::default(),
        };
        assert_eq!(desktop.handle(Request::Status, None)?["repo"], id.0);
        assert!(desktop
            .handle(Request::Start, Some(RepoId("other".into())))
            .is_err());
        assert!(serde_json::from_value::<Request>(
            json!({"op":"source","file":1,"snapshot":1,"path":"C:/outside"})
        )
        .is_err());
        let config = Config {
            files: 17,
            ..Default::default()
        };
        assert_eq!(
            desktop.handle(Request::Save { config }, Some(id))?["config"]["files"],
            17
        );
        assert!(Store::open(&dir.path().join("absent"), data.path()).is_err());
        Ok(())
    }
}
