use anyhow::{ensure, Context, Result};
use serde_json::json;
use std::{
    env,
    fs::File,
    io::{self, Write},
    path::PathBuf,
    process::ExitCode,
};
use strata::{impact::Limits, SnapshotId, Store};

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
        _ => return Ok(false),
    }
    writeln!(output)?;
    Ok(true)
}

fn run(args: &[String]) -> Result<()> {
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
    ) || (args.first().is_some_and(|op| op == "search")
        && args.get(3).is_some_and(|s| s.parse::<usize>().is_err()))
    {
        eprintln!("Usage: strata scan ROOT | refresh ROOT | search ROOT QUERY [PAGE] | analyze ROOT | export ROOT NEW_FILE\n       strata history ROOT [REV [COMMITS [PATH]]]\n       strata impact ROOT PATH [DEPTH [RESULTS [SELECTOR]]]\n       strata diff ROOT BASE HEAD [RESULTS]\n       SELECTOR, BASE and HEAD accept HEAD, a full commit ID, snapshot:ID or worktree.");
        return ExitCode::from(2);
    }
    if let Err(e) = run(&args) {
        eprintln!("{e:#}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
