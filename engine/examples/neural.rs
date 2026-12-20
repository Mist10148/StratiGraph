use anyhow::{ensure, Result};
use strata::{
    dataset::{load_dataset, transfer_events},
    learning::neural,
};

fn main() -> Result<()> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    ensure!(
        matches!(args.len(), 1 | 3..=8),
        "Supply one temporal dataset or training files followed by validation and test"
    );
    let inputs = args
        .iter()
        .map(|path| load_dataset(path).map(|d| d.dataset))
        .collect::<Result<Vec<_>>>()?;
    let n = inputs.len();
    let (events, split) = if n == 1 {
        (inputs[0].events.clone(), inputs[0].temporal_split()?)
    } else {
        transfer_events(
            &inputs,
            &inputs[n - 2].source.lineage,
            &inputs[n - 1].source.lineage,
        )?
    };
    println!("{}", neural::compare(&events, &split, 73, || Ok(()))?);
    Ok(())
}
