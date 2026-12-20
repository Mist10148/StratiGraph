//! A dataset job is local to ML Lab and independent of project selection.
use anyhow::{ensure, Result};
use serde_json::{json, Value};
use std::{path::Path, sync::Mutex};
use strata::{
    dataset::load_dataset,
    learning::{temporal, Progress},
    models::Registry,
};

#[derive(Default)]
pub struct Training(Mutex<Option<Run>>);
struct Run {
    id: String,
    stage: Progress,
    cancelled: bool,
}

impl Training {
    pub fn status(&self, job: &str, stop: bool) -> Result<Value> {
        let mut slot = self.0.lock().unwrap();
        let Some(run) = slot.as_mut().filter(|r| r.id == job) else {
            return Ok(Value::Null);
        };
        run.cancelled |= stop;
        let status = if run.cancelled {
            "Cancelling training".into()
        } else {
            match run.stage {
                Progress::Preparing => "Checking dataset and split".into(),
                Progress::Training {
                    trial,
                    epoch,
                    epochs,
                } => format!("Trial {trial} of 4, epoch {epoch} of {epochs}"),
                Progress::Validation { trial } => format!("Validating trial {trial}"),
                Progress::HeldOut => "Scoring held-out events".into(),
            }
        };
        Ok(json!(status))
    }

    pub fn run(&self, id: String, registry: &Registry, path: &Path) -> Result<()> {
        {
            let mut slot = self.0.lock().unwrap();
            ensure!(
                slot.is_none() && !id.is_empty() && id.len() <= 64,
                "Training is busy or job ID is invalid"
            );
            *slot = Some(Run {
                id,
                stage: Progress::Preparing,
                cancelled: false,
            });
        }
        let result: Result<_> = (|| {
            let input = load_dataset(path)?;
            let experiment = temporal(&input.dataset, 73, |stage| {
                let mut slot = self.0.lock().unwrap();
                let run = slot.as_mut().unwrap();
                ensure!(
                    !run.cancelled,
                    "Training cancelled. The selected model is unchanged."
                );
                run.stage = stage;
                Ok(())
            })?;
            let artifact = experiment.portable()?;
            artifact.replay(&input.dataset)?;
            Ok(artifact)
        })();
        // Serialize cancellation with publication. Only a complete, replayed
        // artifact may enter the registry, and selection never changes here.
        let mut slot = self.0.lock().unwrap();
        let run = slot.take().unwrap();
        ensure!(
            !run.cancelled,
            "Training cancelled. The selected model is unchanged."
        );
        registry.import(&result?)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_current_job_can_cancel_or_read_progress() -> Result<()> {
        let training = Training(Mutex::new(Some(Run {
            id: "current".into(),
            stage: Progress::Training {
                trial: 2,
                epoch: 3,
                epochs: 8,
            },
            cancelled: false,
        })));
        assert_eq!(training.status("previous", true)?, Value::Null);
        assert_eq!(
            training.status("current", false)?,
            "Trial 2 of 4, epoch 3 of 8"
        );
        assert_eq!(training.status("current", true)?, "Cancelling training");
        assert!(training.0.lock().unwrap().as_ref().unwrap().cancelled);
        Ok(())
    }
}
