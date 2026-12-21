#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::Deserialize;
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex};
use strata::{Config, FileId, JobId, Jobs, RepoId, SnapshotId, Store};
use tauri::Manager;
mod explanations;
mod tracking;
mod training;

struct Desktop {
    data: PathBuf,
    models: PathBuf,
    training: training::Training,
    tracking: tracking::Tracking,
    selected: Mutex<Option<Store>>,
    jobs: Jobs,
    explanations: explanations::Explanations,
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
    OpenGithub {
        url: String,
        branch: String,
        token: Option<String>,
    },
    DisconnectGithub {
        remove_cache: bool,
    },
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
    Investigations,
    InvestigationRecap {
        id: i64,
        version: i64,
    },
    SaveInvestigation {
        draft: strata::investigations::Draft,
    },
    DeleteInvestigation {
        id: i64,
        version: i64,
    },
    Metrics {
        snapshot: SnapshotId,
        filter: strata::metrics::Filter,
    },
    WorkspaceSearch {
        snapshot: SnapshotId,
        filter: strata::workspace::SearchFilter,
    },
    WorkspaceSelection {
        snapshot: SnapshotId,
        key: strata::workspace::SelectionKey,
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
    Walkthrough {
        snapshot: SnapshotId,
        file: FileId,
        entity: strata::EntityId,
    },
    WalkthroughPreview {
        snapshot: SnapshotId,
        file: FileId,
        entity: strata::EntityId,
        route: usize,
    },
    ExportWalkthrough {
        snapshot: SnapshotId,
        file: FileId,
        entity: strata::EntityId,
        route: usize,
        preview: String,
    },
    WikiSearch {
        snapshot: SnapshotId,
        question: String,
    },
    OpenGithubSource {
        snapshot: SnapshotId,
        file: FileId,
        line: Option<usize>,
    },
    WikiGeminiPreview {
        snapshot: SnapshotId,
        question: String,
    },
    WikiGeminiSend {
        snapshot: SnapshotId,
        id: u64,
    },
    WikiGeminiCancel {
        id: u64,
    },
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum ModelRequest {
    List,
    Import,
    Train { job: String },
    Progress { job: String },
    Stop { job: String },
    Export { id: String },
    Select { id: String },
    Disable,
    Remove { id: String },
}

impl Desktop {
    fn models(&self, request: ModelRequest) -> anyhow::Result<Value> {
        let registry = strata::models::Registry::open(&self.models)?;
        match request {
            ModelRequest::List => {}
            ModelRequest::Progress { job } => return self.training.status(&job, false),
            ModelRequest::Stop { job } => return self.training.status(&job, true),
            ModelRequest::Train { job } => {
                let Some(path) = rfd::FileDialog::new()
                    .set_title("Train on a trusted StratiGraph temporal dataset")
                    .add_filter("Dataset", &["json"])
                    .pick_file()
                else {
                    return Ok(Value::Null);
                };
                self.training.run(job, &registry, &path)?;
            }
            ModelRequest::Export { id } => {
                let Some(path) = rfd::FileDialog::new()
                    .set_title("Export local artifact to a new file")
                    .set_file_name("co-change.json")
                    .add_filter("JSON", &["json"])
                    .save_file()
                else {
                    return Ok(Value::Null);
                };
                registry.export(&id, &path)?;
            }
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
        if let Request::OpenGithub { url, branch, token } = &request {
            anyhow::ensure!(!busy, "Wait for the active scan");
            let remote = strata::github::Repository::parse(url, branch)?;
            let store = self.tracking.open(remote, &self.data)?;
            self.tracking.select(&store, token.as_deref())?;
            let secret = self.tracking.token(&store)?;
            self.jobs.github(store.clone(), secret, false)?;
            self.explanations.clear();
            *selected = Some(store);
        }
        if let Some(path) = picked {
            anyhow::ensure!(!busy, "Wait for the active scan");
            let store = Store::open(&path, &self.data)?;
            self.tracking.clear_selection()?;
            self.explanations.clear();
            *selected = Some(store);
        }
        let Some(store) = selected.as_ref() else {
            return Ok(json!({"defaults":Config::default()}));
        };
        if !matches!(
            request,
            Request::Status | Request::Pick | Request::OpenGithub { .. }
        ) {
            anyhow::ensure!(repo.as_ref() == Some(&store.repo), "Project changed");
        }
        match request {
            Request::Models { .. } => unreachable!("model registry requests handled above"),
            Request::Status | Request::Pick | Request::OpenGithub { .. } => {}
            Request::DisconnectGithub { remove_cache } => {
                anyhow::ensure!(!busy, "Wait for the active scan");
                anyhow::ensure!(store.remote().is_some(), "No tracked GitHub repository");
                self.tracking.disconnect(store)?;
                self.explanations.clear();
                if remove_cache {
                    store.remove()?;
                }
                *selected = None;
                return Ok(json!({"defaults": Config::default()}));
            }
            Request::Refresh | Request::Start if store.remote().is_some() => {
                let token = self.tracking.token(store)?;
                return Ok(json!(self.jobs.github(store.clone(), token, true)?));
            }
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
            Request::Investigations => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.investigations()?));
            }
            Request::InvestigationRecap { id, version } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.investigation_recap(id, version)?));
            }
            Request::SaveInvestigation { draft } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.save_investigation(draft)?));
            }
            Request::DeleteInvestigation { id, version } => {
                let s = store.clone();
                drop(selected);
                s.delete_investigation(id, version)?;
                return Ok(Value::Null);
            }
            Request::Metrics { snapshot, filter } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.metrics(snapshot, filter)?));
            }
            Request::WorkspaceSearch { snapshot, filter } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.workspace_search(snapshot, filter)?));
            }
            Request::WorkspaceSelection { snapshot, key } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.workspace_selection(snapshot, key)?));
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
            Request::Walkthrough {
                snapshot,
                file,
                entity,
            } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.walkthrough(snapshot, file, entity)?));
            }
            Request::WalkthroughPreview {
                snapshot,
                file,
                entity,
                route,
            } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.walkthrough_preview(snapshot, file, entity, route)?));
            }
            Request::ExportWalkthrough {
                snapshot,
                file,
                entity,
                route,
                preview,
            } => {
                let s = store.clone();
                drop(selected);
                anyhow::ensure!(
                    preview.len() <= 64 * 1024
                        && s.walkthrough_preview(snapshot, file, entity, route)? == preview,
                    "The walkthrough changed. Review the current preview."
                );
                let Some(path) = rfd::FileDialog::new()
                    .set_title("Save the reviewed walkthrough")
                    .set_file_name("stratigraph-walkthrough.txt")
                    .add_filter("Plain text", &["txt"])
                    .save_file()
                else {
                    return Ok(json!(false));
                };
                s.write_walkthrough(&preview, &path)?;
                return Ok(json!(true));
            }
            Request::WikiSearch { snapshot, question } => {
                let s = store.clone();
                drop(selected);
                return Ok(json!(s.wiki_summary(snapshot, &question)?));
            }
            Request::OpenGithubSource {
                snapshot,
                file,
                line,
            } => {
                let s = store.clone();
                drop(selected);
                open::that_detached(s.github_permalink(snapshot, file, line)?)?;
                return Ok(Value::Null);
            }
            Request::WikiGeminiPreview { snapshot, question } => {
                let s = store.clone();
                drop(selected);
                return self.explanations.preview(&s, snapshot, &question);
            }
            Request::WikiGeminiCancel { id } => {
                self.explanations.cancel(id);
                return Ok(Value::Null);
            }
            Request::WikiGeminiSend { .. } => unreachable!("Gemini requests use the async route"),
        }
        // Read the job first so a completed event always includes its snapshot.
        let event = self.jobs.status().filter(|e| e.repo == store.repo);
        let remote = store
            .remote()
            .map(|r| json!({"url": r.url(), "label": r.label(), "branch": r.branch()}));
        Ok(json!({
            "repo": store.repo, "root": store.root, "event": event,
            "remote": remote,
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
    if let Request::WikiGeminiSend { snapshot, id } = action {
        let handle = app.clone();
        let (preview, cancel) = tauri::async_runtime::spawn_blocking(move || {
            let state = handle.state::<Desktop>();
            let selection = state.selected.lock().unwrap();
            let store = selection
                .as_ref()
                .filter(|s| repo.as_ref() == Some(&s.repo))
                .ok_or("Project changed".to_owned())?;
            state
                .explanations
                .begin(store, &snapshot, id)
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|_| "Gemini request interrupted".to_owned())??;
        let outcome = tokio::select! {
            biased;
            _ = cancel => Err("Gemini request cancelled".to_owned()),
            answer = preview.send() => answer.map(|answer| json!(answer)).map_err(|err| err.to_string()),
        };
        app.state::<Desktop>().explanations.cancel(id);
        return outcome;
    }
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
            let tracking = tracking::Tracking::new(local.join("github"));
            let selected = std::env::args_os()
                .nth(1)
                .map(PathBuf::from)
                .filter(|p| p.is_dir())
                .and_then(|p| Store::open(&p, &data).ok())
                .or_else(|| tracking.restore(&data).ok().flatten());
            app.manage(Desktop {
                data,
                models: local.join("models"),
                tracking,
                selected: Mutex::new(selected),
                training: Default::default(),
                jobs: Jobs::default(),
                explanations: explanations::Explanations::default(),
            });
            tracking::start(app.handle().clone())?;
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
            tracking: tracking::Tracking::new(data.path().join("github")),
            selected: Mutex::new(Some(store)),
            training: Default::default(),
            jobs: Jobs::default(),
            explanations: explanations::Explanations::default(),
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
