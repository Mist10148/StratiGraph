use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::{
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};
use strata::{gemini::Preview, RepoId, SnapshotId, Store};
use tokio::sync::oneshot;

struct Pending {
    id: u64,
    repo: RepoId,
    snapshot: SnapshotId,
    created: Instant,
    preview: Preview,
}

#[derive(Default)]
struct State {
    pending: Option<Pending>,
    active: Option<(u64, oneshot::Sender<()>)>,
}

#[derive(Default)]
pub(super) struct Explanations(Mutex<State>);

impl Explanations {
    pub(super) fn preview(
        &self,
        store: &Store,
        snapshot: SnapshotId,
        question: &str,
    ) -> Result<Value> {
        active_snapshot(store, &snapshot)?;
        let preview = Preview::prepare(store, snapshot.clone(), question)?;
        let mut state = self.0.lock().unwrap();
        ensure!(
            state.active.is_none(),
            "A Gemini request is already running"
        );
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        let result = json!({"id":id, "preview":preview});
        state.pending = Some(Pending {
            id,
            repo: store.repo.clone(),
            snapshot,
            created: Instant::now(),
            preview,
        });
        Ok(result)
    }

    pub(super) fn begin(
        &self,
        store: &Store,
        snapshot: &SnapshotId,
        id: u64,
    ) -> Result<(Preview, oneshot::Receiver<()>)> {
        active_snapshot(store, snapshot)?;
        let mut state = self.0.lock().unwrap();
        ensure!(
            state.active.is_none(),
            "A Gemini request is already running"
        );
        let pending = state
            .pending
            .as_ref()
            .context("Preview the request before approving it")?;
        ensure!(
            pending.id == id
                && pending.repo == store.repo
                && &pending.snapshot == snapshot
                && pending.created.elapsed() < Duration::from_secs(300),
            "Gemini preview expired. Review a new payload."
        );
        let (cancel, receiver) = oneshot::channel();
        state.active = Some((id, cancel));
        Ok((state.pending.take().unwrap().preview, receiver))
    }

    pub(super) fn cancel(&self, id: u64) {
        let mut state = self.0.lock().unwrap();
        if state.pending.as_ref().is_some_and(|p| p.id == id) {
            state.pending = None;
        }
        if state
            .active
            .as_ref()
            .is_some_and(|(active, _)| *active == id)
        {
            if let Some((_, cancel)) = state.active.take() {
                let _ = cancel.send(());
            }
        }
    }

    pub(super) fn clear(&self) {
        let mut state = self.0.lock().unwrap();
        state.pending = None;
        if let Some((_, cancel)) = state.active.take() {
            let _ = cancel.send(());
        }
    }
}

fn active_snapshot(store: &Store, snapshot: &SnapshotId) -> Result<()> {
    ensure!(
        store.snapshot()?.is_some_and(|s| &s.id == snapshot),
        "Wiki snapshot changed. Review a new payload."
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_is_snapshot_bound_and_single_use() -> Result<()> {
        let project = tempfile::tempdir()?;
        let data = tempfile::tempdir()?;
        let store = Store::open(project.path(), data.path())?;
        store.index(|_| Ok(()), |tx| Ok(tx.commit()?))?;
        let snapshot = store.snapshot()?.unwrap().id;
        let explanations = Explanations::default();
        assert!(explanations.begin(&store, &snapshot, 1).is_err());
        let preview = Preview {
            destination: "https://generativelanguage.googleapis.com".into(),
            model: "test".into(),
            body: "synthetic exact request".into(),
            evidence: vec![],
        };
        explanations.0.lock().unwrap().pending = Some(Pending {
            id: 1,
            repo: store.repo.clone(),
            snapshot: snapshot.clone(),
            created: Instant::now(),
            preview,
        });
        assert!(explanations.begin(&store, &SnapshotId(-1), 1).is_err());
        assert!(explanations.begin(&store, &snapshot, 2).is_err());
        let (approved, mut cancel) = explanations.begin(&store, &snapshot, 1)?;
        assert_eq!(approved.body, "synthetic exact request");
        assert!(explanations.begin(&store, &snapshot, 1).is_err());
        explanations.cancel(1);
        cancel.try_recv()?;
        assert!(explanations.begin(&store, &snapshot, 1).is_err());
        Ok(())
    }
}
