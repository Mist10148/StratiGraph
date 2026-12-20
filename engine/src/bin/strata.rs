use anyhow::{ensure, Context, Result};
use serde_json::json;
use std::{
    env,
    fs::File,
    io::{self, Read, Write},
    path::PathBuf,
    process::ExitCode,
};
use strata::{impact::Limits, SnapshotId, Store};

#[derive(serde::Deserialize)]
struct DatasetFile {
    dataset: strata::dataset::Dataset,
    split: Option<strata::dataset::SplitManifest>,
}

fn load_dataset(path: &str) -> Result<DatasetFile> {
    const MAX_BYTES: u64 = 128 * 1024 * 1024;
    let file = File::open(path).context("Dataset file unavailable")?;
    let metadata = file.metadata()?;
    ensure!(
        metadata.is_file() && metadata.len() <= MAX_BYTES,
        "Unsupported dataset file size"
    );
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    ensure!(
        bytes.len() as u64 <= MAX_BYTES,
        "Dataset file grew beyond limit"
    );
    let input: DatasetFile = serde_json::from_slice(&bytes)?;
    input.dataset.validate()?;
    if let Some(split) = &input.split {
        input.dataset.verify_split(split)?;
    }
    Ok(input)
}

fn number(args: &[String], index: usize, default: usize) -> Result<usize> {
    Ok(args
        .get(index)
        .map(|s| s.parse())
        .transpose()?
        .unwrap_or(default))
}

fn resolve_snapshot(store: &Store, selector: &str) -> Result<SnapshotId> {
    if let Some(id) = selector.strip_prefix("snapshot:") {
        let id: i64 = id.parse().context("Invalid snapshot ID")?;
        ensure!(id > 0, "Invalid snapshot ID");
        return Ok(SnapshotId(id));
    }
    if selector == "worktree" {
        return Ok(store
            .snapshot()?
            .context("No snapshot. Run scan first.")?
            .id);
    }
    Ok(store
        .index_revision(selector, |_| Ok(()), |tx| Ok(tx.commit()?))?
        .0)
}

fn history_command(store: &Store, args: &[String], mut output: impl Write) -> Result<bool> {
    match args[0].as_str() {
        "history" => {
            let revision = args.get(2).map_or("HEAD", String::as_str);
            let report = store.history(
                revision,
                number(args, 3, 30)?,
                args.get(4).map(String::as_str),
                100,
            )?;
            serde_json::to_writer(&mut output, &report)?;
        }
        "impact" => {
            let limits = Limits {
                depth: number(args, 3, 4)?,
                results: number(args, 4, 50)?,
            };
            let snapshot = resolve_snapshot(store, args.get(5).map_or("worktree", String::as_str))?;
            serde_json::to_writer(&mut output, &store.impact(snapshot, &args[2], limits)?)?;
        }
        "diff" => {
            let limit = number(args, 4, 100)?;
            ensure!((1..=200).contains(&limit), "Comparison limit must be 1–200");
            // Pin HEAD once if both input selectors name it.
            let base = resolve_snapshot(store, &args[2])?;
            let head = if args[2] == args[3] {
                base.clone()
            } else {
                resolve_snapshot(store, &args[3])?
            };
            serde_json::to_writer(&mut output, &store.compare(base, head, limit)?)?;
        }
        "study" => {
            let snapshot = resolve_snapshot(store, args.get(2).map_or("worktree", String::as_str))?;
            let seed = args.get(3).map(|s| s.parse()).transpose()?.unwrap_or(73);
            serde_json::to_writer(&mut output, &store.structural_study(snapshot, seed)?)?;
        }
        _ => return Ok(false),
    }
    writeln!(output)?;
    Ok(true)
}

fn run(args: &[String]) -> Result<()> {
    if args[0] == "model-replay" {
        let artifact = strata::models::read_report(PathBuf::from(&args[1]).as_path())?;
        let dataset = load_dataset(&args[2])?;
        let evaluation = artifact.replay(&dataset.dataset)?;
        let mut output = io::stdout().lock();
        serde_json::to_writer(&mut output, &evaluation)?;
        writeln!(output)?;
        return Ok(());
    }
    if args[0] == "experiment" {
        let input = load_dataset(&args[1])?;
        let seed = args[2].parse().context("Invalid experiment seed")?;
        let mut last = None;
        let experiment = strata::learning::temporal(&input.dataset, seed, |progress| {
            use strata::learning::Progress;
            if last != Some(progress) {
                match progress {
                    Progress::Preparing => eprintln!("Preparing training data"),
                    Progress::Training {
                        trial,
                        epoch,
                        epochs,
                    } if epoch == 1 || epoch == epochs => {
                        eprintln!("Training trial {trial}, epoch {epoch} of {epochs}");
                    }
                    Progress::Training { .. } => {}
                    Progress::Validation { trial } => eprintln!("Validating trial {trial}"),
                    Progress::HeldOut => eprintln!("Scoring held-out events"),
                }
                last = Some(progress);
            }
            Ok(())
        })?;
        let mut output = io::stdout().lock();
        let mut report = serde_json::to_value(&experiment)?;
        report["artifact"] = serde_json::to_value(experiment.portable()?)?;
        serde_json::to_writer(&mut output, &report)?;
        writeln!(output)?;
        return Ok(());
    }
    if args[0] == "experiment-transfer" || args[0] == "replay-transfer" {
        let datasets = args[4..]
            .iter()
            .map(|path| load_dataset(path).map(|file| file.dataset))
            .collect::<Result<Vec<_>>>()?;
        let report = if args[0] == "experiment-transfer" {
            let experiment = strata::learning::transfer(
                &datasets,
                &args[1],
                &args[2],
                args[3].parse()?,
                |_| Ok(()),
            )?;
            let mut report = serde_json::to_value(&experiment)?;
            report["artifact"] = serde_json::to_value(experiment.portable()?)?;
            report["lineages"] = serde_json::to_value(strata::dataset::transfer_split(
                &datasets, &args[1], &args[2],
            )?)?;
            report
        } else {
            let artifact = strata::models::read_report(std::path::Path::new(&args[3]))?;
            serde_json::to_value(artifact.replay_transfer(&datasets, &args[1], &args[2])?)?
        };
        writeln!(io::stdout().lock(), "{report}")?;
        return Ok(());
    }
    if args[0] == "dataset-transfer" {
        let datasets = args[3..]
            .iter()
            .map(|path| load_dataset(path).map(|file| file.dataset))
            .collect::<Result<Vec<_>>>()?;
        let manifest = strata::dataset::transfer_split(&datasets, &args[1], &args[2])?;
        let mut output = io::stdout().lock();
        serde_json::to_writer(&mut output, &manifest)?;
        writeln!(output)?;
        return Ok(());
    }
    if args[0] == "dataset" {
        let commits: usize = args[3].parse().context("Invalid dataset window")?;
        let dataset = strata::dataset::build(
            &PathBuf::from(&args[1]),
            &args[2],
            commits,
            strata::dataset::Source {
                url: args[4].clone(),
                lineage: args[5].clone(),
                license: args[6].clone(),
            },
            || Ok(()),
        )?;
        let (split, unavailable) = if dataset.events.len() >= 5 {
            (Some(dataset.temporal_split()?), None)
        } else {
            (
                None,
                Some("At least five eligible events are needed for a temporal split"),
            )
        };
        let mut output = io::stdout().lock();
        serde_json::to_writer(
            &mut output,
            &json!({"dataset": dataset, "split": split, "split_unavailable": unavailable}),
        )?;
        writeln!(output)?;
        return Ok(());
    }
    let data = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .context("LOCALAPPDATA unavailable")?
        .join("app.stratigraph.desktop")
        .join("indexes");
    let store = Store::open(&PathBuf::from(&args[1]), &data)?;
    if history_command(&store, args, io::stdout().lock())? {
        return Ok(());
    }
    let op = args[0].as_str();
    if op == "refresh" {
        store.refresh(|_| Ok(()), |tx| Ok(tx.commit()?))?;
    }
    if op == "scan" {
        store.index(|_| Ok(()), |t| Ok(t.commit()?))?;
    }
    let snap = store.snapshot()?.context("No snapshot. Run scan first.")?;
    let mut output = io::stdout().lock();
    match op {
        "scan" | "refresh" => serde_json::to_writer(
            &mut output,
            &json!({"schema":2,"repo":store.repo,"snapshot":snap.id,"coverage":snap.report}),
        )?,
        "search" => {
            let page = args.get(3).map(|p| p.parse()).transpose()?.unwrap_or(0);
            let mut hits = store.search(snap.id.clone(), &args[2], page, false)?;
            let more = hits.len() > 25;
            hits.truncate(25);
            serde_json::to_writer(
                &mut output,
                &json!({"schema":2,"repo":store.repo,"snapshot":snap.id,"coverage":snap.report,"hits":hits,"page":page,"more":more}),
            )?;
        }
        "analyze" => serde_json::to_writer(&mut output, &store.analyze(snap.id)?)?,
        "export" => {
            let report = store.analyze(snap.id)?;
            let dest = env::current_dir()?.join(&args[2]);
            let parent = dunce::canonicalize(dest.parent().context("Invalid output")?)?;
            ensure!(
                !parent.starts_with(&store.root),
                "Choose an output outside the repository"
            );
            let name = dest.file_name().context("Missing output name")?;
            ensure!(!name.to_string_lossy().contains(':'), "Invalid output name");
            let mut file = io::BufWriter::new(
                File::create_new(parent.join(name)).context("Choose a new writable file")?,
            );
            serde_json::to_writer_pretty(&mut file, &report)?;
            file.flush()?;
            serde_json::to_writer(
                &mut output,
                &json!({"schema":2,"repo":store.repo,"snapshot":report.snapshot,"exported":true}),
            )?;
        }
        _ => unreachable!(),
    }
    writeln!(output)?;
    Ok(())
}
fn main() -> ExitCode {
    let args: Vec<_> = env::args().skip(1).collect();
    if !matches!(
        (args.first().map(String::as_str), args.len()),
        (Some("scan" | "analyze" | "refresh"), 2)
            | (Some("search"), 3..=4)
            | (Some("export"), 3)
            | (Some("history"), 2..=5)
            | (Some("impact"), 3..=6)
            | (Some("diff"), 4..=5)
            | (Some("dataset"), 7)
            | (Some("dataset-transfer"), 6..=11)
            | (Some("experiment-transfer" | "replay-transfer"), 7..=12)
            | (Some("experiment"), 3)
            | (Some("model-replay"), 3)
            | (Some("study"), 2..=4)
    ) || (args.first().is_some_and(|op| op == "search")
        && args.get(3).is_some_and(|s| s.parse::<usize>().is_err()))
    {
        eprintln!("Usage: strata scan ROOT | refresh ROOT | search ROOT QUERY [PAGE] | analyze ROOT | export ROOT NEW_FILE\n       strata history ROOT [REV [COMMITS [PATH]]]\n       strata impact ROOT PATH [DEPTH [RESULTS [SELECTOR]]]\n       strata diff ROOT BASE HEAD [RESULTS]\n       strata dataset ROOT REV COMMITS SOURCE_URL LINEAGE LICENSE\n       strata dataset-transfer VALIDATION_LINEAGE TEST_LINEAGE FILE FILE FILE [FILE...]\n       strata experiment DATASET_FILE SEED\n       strata experiment-transfer VALIDATION_LINEAGE TEST_LINEAGE SEED FILE FILE FILE [FILE...]\n       strata replay-transfer VALIDATION_LINEAGE TEST_LINEAGE REPORT FILE FILE FILE [FILE...]\n       strata model-replay EXPERIMENT_FILE DATASET_FILE\n       strata study ROOT [SELECTOR [SEED]]\n       SELECTOR, BASE and HEAD accept HEAD, a full commit ID, snapshot:ID or worktree.");
        return ExitCode::from(2);
    }
    if let Err(e) = run(&args) {
        eprintln!("{e:#}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
