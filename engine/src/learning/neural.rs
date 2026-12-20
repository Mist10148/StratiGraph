//! Research only. This model cannot be activated in the workbench.
use super::*;
use burn_ndarray::NdArray;
use burn_tensor::{
    activation::{relu, sigmoid as logistic},
    Tensor, TensorData,
};
use serde_json::{json, Value};

type Matrix = Tensor<NdArray<f32>, 2>;
const H: usize = 8;

fn matrix(data: Vec<f32>, shape: [usize; 2]) -> Matrix {
    Matrix::from_data(TensorData::new(data, shape), &Default::default())
}

fn smoke() -> Result<()> {
    let y = relu(matrix(vec![2., -1.], [1, 2]).matmul(matrix(vec![3., 0., 1., 1.], [2, 2])));
    ensure!(values(y) == [5., 0.], "Burn CPU probe failed");
    Ok(())
}
fn values(t: Matrix) -> Vec<f32> {
    t.into_data().to_vec::<f32>().expect("f32 backend")
}

#[derive(Serialize, Deserialize)]
struct Weights {
    first: Vec<f32>,
    bias: Vec<f32>,
    last: Vec<f32>,
    offset: f32,
    means: [f64; WIDTH],
    scales: [f64; WIDTH],
}
impl Weights {
    fn logit(&self, p: &Pair) -> f64 {
        let x = normalize(features(&p.features), &self.means, &self.scales);
        let mut result = self.offset;
        for h in 0..H {
            let mut v = self.bias[h];
            for (i, a) in x.iter().enumerate() {
                v += *a as f32 * self.first[i * H + h];
            }
            result += self.last[h] * v.max(0.);
        }
        result.into()
    }
}

/// Full-batch gradient descent. The weighted cross-entropy derivative
/// with respect to each logit is class_weight * (sigmoid(logit) - y).
pub fn compare(
    events: &[Event],
    split: &SplitManifest,
    seed: u64,
    mut check: impl FnMut() -> Result<()>,
) -> Result<Value> {
    smoke()?;
    ensure!(seed != 0, "Use a nonzero seed");
    ensure!(
        split.train.events.len() + split.validation.events.len() + split.test.events.len()
            == events.len(),
        "Event count differs from frozen split"
    );
    let (train, rest) = events.split_at(split.train.events.len());
    let (dev, test) = rest.split_at(split.validation.events.len());
    for (rows, fold) in [
        (train, &split.train),
        (dev, &split.validation),
        (test, &split.test),
    ] {
        ensure!(
            &crate::dataset::fold(rows)? == fold,
            "Neural input differs from frozen split"
        );
    }
    let rows: Vec<_> = train
        .iter()
        .flat_map(|e| &e.rows)
        .map(|r| (features(&r.features), r.changed_together))
        .collect();
    let n = rows.len();
    let pos = rows.iter().filter(|r| r.1).count();
    ensure!(
        pos > 0
            && pos < n
            && n <= MAX_ROWS
            && split.validation.positive > 0
            && split.test.positive > 0,
        "Insufficient labels"
    );
    let start = Instant::now();
    let (means, scales) = fit_preprocessing(&rows);
    let x = matrix(
        rows.iter()
            .flat_map(|r| normalize(r.0, &means, &scales).map(|v| v as f32))
            .collect(),
        [n, WIDTH],
    );
    let y = matrix(rows.iter().map(|r| u8::from(r.1) as f32).collect(), [n, 1]);
    let scale = matrix(
        rows.iter()
            .map(|r| 0.5 / if r.1 { pos } else { n - pos } as f32)
            .collect(),
        [n, 1],
    );
    let mut state = seed;
    let mut init = |len| {
        (0..len)
            .map(|_| {
                state ^= state << 13;
                state ^= state >> 7;
                state ^= state << 17;
                (state as f32 / u64::MAX as f32 - 0.5) * 0.8
            })
            .collect()
    };
    let mut first = matrix(init(WIDTH * H), [WIDTH, H]);
    let mut bias = matrix(vec![0.; H], [1, H]);
    let mut last = matrix(init(H), [H, 1]);
    let mut offset = matrix(vec![0.], [1, 1]);
    let mut best = None;
    let mut best_mrr = -1.;
    let mut epoch = 0;
    let mut curve = vec![];
    for step in 1..=40 {
        check()?;
        let hidden = relu(x.clone().matmul(first.clone()) + bias.clone());
        let output = logistic(hidden.clone().matmul(last.clone()) + offset.clone());
        let delta = (output - y.clone()) * scale.clone() * 0.1;
        let back = delta
            .clone()
            .matmul(last.clone().transpose())
            .mask_fill(hidden.clone().lower_equal_elem(0.), 0.);
        first = first - x.clone().transpose().matmul(back.clone());
        bias = bias - back.sum_dim(0);
        last = last - hidden.transpose().matmul(delta.clone());
        offset = offset - delta.sum_dim(0);
        let model = Weights {
            first: values(first.clone()),
            bias: values(bias.clone()),
            last: values(last.clone()),
            offset: values(offset.clone())[0],
            means,
            scales,
        };
        let mrr = score(dev, "burn_mlp", |p| model.logit(p), &mut check)?.mean_reciprocal_rank;
        curve.push(mrr);
        if mrr > best_mrr {
            best = Some(model);
            epoch = step;
            best_mrr = mrr;
        }
        if step - epoch >= 6 {
            break;
        }
    }
    let ms = start.elapsed().as_millis();
    let best = best.unwrap();
    let bytes = serde_json::to_vec(&best)?;
    let loaded: Weights = serde_json::from_slice(&bytes)?;
    let held = score(test, "burn_mlp", |p| loaded.logit(p), &mut check)?;
    for event in test {
        check()?;
        ensure!(
            event
                .rows
                .iter()
                .all(|r| (loaded.logit(r) - best.logit(r)).abs() <= 1e-5),
            "Reload changed logits"
        );
    }
    Ok(
        json!({"seed":seed,"split":split,"epochs":epoch,"validation":curve,"training_ms":ms,"held_out":held,"weights_hash":blake3::hash(&bytes).to_hex().to_string()}),
    )
}
#[test]
fn cpu_probe() {
    smoke().unwrap();
}
