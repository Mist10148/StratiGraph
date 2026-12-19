use anyhow::{ensure, Context, Result};
use serde_json::json;
use std::{
    env,
    fs::File,
    io::{self, Write},
    path::PathBuf,
    process::ExitCode,
};
use strata::Store;
fn run(args: &[String]) -> Result<()> {
    let data = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .context("LOCALAPPDATA unavailable")?
        .join("app.stratigraph.desktop")
        .join("indexes");
    let store = Store::open(&PathBuf::from(&args[1]), &data)?;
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
        (Some("scan" | "analyze" | "refresh"), 2) | (Some("search"), 3..=4) | (Some("export"), 3)
    ) || args.get(3).is_some_and(|s| s.parse::<usize>().is_err())
    {
        eprintln!("Usage: strata scan ROOT | refresh ROOT | search ROOT QUERY [PAGE] | analyze ROOT | export ROOT NEW_FILE");
        return ExitCode::from(2);
    }
    if let Err(e) = run(&args) {
        eprintln!("{e:#}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
