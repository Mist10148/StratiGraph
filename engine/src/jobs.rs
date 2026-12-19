use crate::{JobId, RepoId, Report, Store};
use anyhow::{ensure, Result};
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicI64, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};

#[derive(Clone, Serialize, Debug)]
pub struct Event {
    pub repo: RepoId,
    pub job: JobId,
    pub state: String,
    pub report: Report,
    pub error: Option<String>,
}
impl Event {
    pub fn running(&self) -> bool {
        matches!(
            self.state.as_str(),
            "scanning" | "cancelling" | "publishing"
        )
    }
}
#[derive(Default, Clone)]
pub struct Jobs(Arc<Mutex<Option<Event>>>);

impl Jobs {
    pub fn status(&self) -> Option<Event> {
        self.0.lock().unwrap().clone()
    }
    pub fn start(&self, store: Store) -> Result<Event> {
        self.spawn(store, false)
    }
    pub fn refresh(&self, store: Store) -> Result<Event> {
        self.spawn(store, true)
    }
    fn spawn(&self, store: Store, reuse: bool) -> Result<Event> {
        static NEXT: AtomicI64 = AtomicI64::new(1);
        let mut guard = self.0.lock().unwrap();
        ensure!(
            !guard.as_ref().is_some_and(Event::running),
            "Scan already running"
        );
        let initial = Event {
            repo: store.repo.clone(),
            job: JobId(NEXT.fetch_add(1, Ordering::Relaxed)),
            state: "scanning".into(),
            report: Report::default(),
            error: None,
        };
        *guard = Some(initial.clone());
        let jobs = self.clone();
        if let Err(e) = std::thread::Builder::new()
            .name("index".into())
            .stack_size(8 * 1024 * 1024)
            .spawn(move || jobs.run(store, reuse))
        {
            *guard = None;
            return Err(e.into());
        }
        Ok(initial)
    }
    pub fn cancel(&self, repo: RepoId, job: JobId) -> Result<()> {
        let mut guard = self.0.lock().unwrap();
        let e = guard.as_mut().ok_or_else(|| anyhow::anyhow!("No job"))?;
        ensure!(e.repo == repo && e.job == job, "Job expired");
        if e.state == "scanning" {
            e.state = "cancelling".into()
        }
        Ok(())
    }
    fn run(&self, store: Store, reuse: bool) {
        let mut last = Instant::now();
        let result = store.build(
            reuse,
            |report| {
                let mut g = self.0.lock().unwrap();
                let e = g.as_mut().unwrap();
                ensure!(e.state == "scanning", "Cancelled");
                if last.elapsed() >= Duration::from_millis(100) {
                    e.report = report.clone();
                    last = Instant::now();
                }
                Ok(())
            },
            |tx| {
                // Cancellation and publication share one lock. A late cancellation cannot
                // relabel an already committed snapshot.
                let mut g = self.0.lock().unwrap();
                let e = g.as_mut().unwrap();
                ensure!(e.state == "scanning", "Cancelled");
                tx.commit()?;
                e.state = "publishing".into();
                Ok(())
            },
        );
        let mut g = self.0.lock().unwrap();
        let e = g.as_mut().unwrap();
        match result {
            Ok(r) => {
                e.report = r;
                e.state = "completed".into()
            }
            Err(_) if e.state == "cancelling" => e.state = "cancelled".into(),
            Err(err) => {
                e.error = Some(format!("{err:#}"));
                e.state = "failed".into()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lifecycle() -> Result<()> {
        let folder = tempfile::tempdir()?;
        let data = tempfile::tempdir()?;
        let store = Store::open(folder.path(), data.path())?;
        let jobs = Jobs::default();
        for i in 0..100 {
            std::fs::write(folder.path().join(format!("{i}.rs")), "fn read() {}")?;
        }
        let wait = || {
            for _ in 0..500 {
                let status = jobs.status().unwrap();
                if !status.running() {
                    return status;
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            panic!("job timed out")
        };
        let first = jobs.start(store.clone())?;
        assert!(jobs.start(store.clone()).is_err());
        assert!(jobs.cancel(first.repo.clone(), JobId(-1)).is_err());
        jobs.cancel(first.repo, first.job)?;
        assert_eq!(wait().state, "cancelled");
        assert!(store.snapshot()?.is_none());
        let next = jobs.start(store.clone())?;
        assert_eq!(wait().state, "completed");
        jobs.cancel(next.repo, next.job)?;
        assert_eq!(wait().state, "completed");
        assert_eq!(store.snapshot()?.unwrap().report.indexed, 100);
        jobs.refresh(store.clone())?;
        let updated = wait();
        assert_eq!(updated.state, "completed");
        assert_eq!(updated.report.refresh.unwrap().reused, 100);
        Ok(())
    }
}
