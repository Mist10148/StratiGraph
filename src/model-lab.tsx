import { Title } from "./ui";
import { useEffect, useRef, useState } from "react";
import { Boxes, FolderOpen } from "lucide-react";
import { api } from "./core";
import "./evolution.css";

type ModelCard = {
  id: string;
  task: string;
  feature_schema: string;
  feature_order: string[];
  limitations: string;
  split_policy: string | null;
  dataset_hash: string;
  split_hashes: [string, string, string];
  seed: number;
  held_out_mrr: number;
  frequency_mrr: number;
  active: boolean;
};

type Action =
  | { kind: "train"; job: string }
  | { kind: "list" | "import" | "disable" }
  | { kind: "select" | "remove" | "export"; id: string };

export function ModelLab({
  repo,
  snapshot,
}: {
  repo?: string;
  snapshot?: number;
}) {
  const [models, setModels] = useState<ModelCard[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [removing, setRemoving] = useState<ModelCard>();
  const dialog = useRef<HTMLDialogElement>(null);
  const version = useRef(0);
  const trainButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (removing) dialog.current?.showModal();
  }, [removing]);
  const [job, setJob] = useState("");
  const [stage, setStage] = useState("");
  const running = useRef("");
  function stop(id: string) {
    return api(undefined, "models", {
      action: { kind: "stop", job: id },
    }).catch(() => setError("Could not request cancellation."));
  }
  async function run(action: Action) {
    const request = ++version.current;
    setBusy(true);
    setError("");
    setMessage("");
    let timer: number | undefined;
    if (action.kind === "train") {
      running.current = action.job;
      setJob(action.job);
      setStage("");
      timer = window.setInterval(async () => {
        try {
          const step = await api<string | null>(undefined, "models", {
            action: { kind: "progress", job: action.job },
          });
          if (step && running.current === action.job) setStage(step);
        } catch {
          if (running.current === action.job) setStage("Progress unavailable");
        }
      }, 100);
    }
    try {
      const result = await api<ModelCard[] | null>(undefined, "models", {
        action,
      });
      if (version.current !== request || !result) return;
      setModels(result);
      if (action.kind === "train")
        setMessage(
          "Training and replay complete. Model selection is unchanged.",
        );
      if (action.kind === "export")
        setMessage("Model exported. Import the JSON file to reload it.");
      if (action.kind === "select") setMessage("Model selected.");
      if (action.kind === "disable")
        setMessage("The active model was disabled.");
      if (action.kind === "remove") setMessage("The local model was removed.");
    } catch (failure) {
      if (version.current === request) setError(String(failure));
    } finally {
      window.clearInterval(timer);
      if (version.current === request) {
        running.current = "";
        setJob("");
        setBusy(false);
        if (action.kind === "train")
          requestAnimationFrame(() => trainButton.current?.focus());
      }
    }
  }
  useEffect(() => {
    void run({ kind: "list" });
    return () => {
      version.current++;
      if (running.current) void stop(running.current);
    };
  }, []);
  const current = models?.find((model) => model.active);
  return (
    <section className="history-workbench" aria-labelledby="workspace-view">
      <div className="workbench-heading">
        <Title>ML Lab</Title>
        <p>
          Impact uses prior change frequency on historical Rust snapshots until
          you select a model. Train locally with a trusted CLI dataset, a
          temporal split and seed 73.
        </p>
      </div>
      <div className="history-controls">
        <button
          className="primary"
          disabled={busy}
          onClick={() => void run({ kind: "import" })}
        >
          <FolderOpen /> Import experiment report
        </button>
        <button
          ref={trainButton}
          disabled={busy}
          onClick={() => void run({ kind: "train", job: crypto.randomUUID() })}
        >
          Train from dataset
        </button>
        {job && stage && (
          <button onClick={() => void stop(job)}>Cancel training</button>
        )}
        {current && (
          <button disabled={busy} onClick={() => void run({ kind: "disable" })}>
            Disable selected model
          </button>
        )}
      </div>
      <div role="status" className="muted">
        {busy
          ? job
            ? stage || "Choose a dataset..."
            : "Reading local model data..."
          : message}
      </div>
      {error && (
        <div className="warning" role="alert">
          {error}
          <button disabled={busy} onClick={() => void run({ kind: "list" })}>
            Reload models
          </button>
        </div>
      )}
      {models?.length === 0 && (
        <section className="evidence-group">
          <h2>
            <Boxes /> No compatible model imported
          </h2>
          <p>
            Import a trusted JSON experiment report produced by StratiGraph’s
            CLI.
          </p>
        </section>
      )}
      {models?.map((model) => (
        <section className="evidence-group" key={model.id}>
          <h2>
            <Boxes /> Co-change logistic model
          </h2>
          <p>
            <code title={model.id}>{model.id.slice(0, 12)}</code> ·{" "}
            {model.feature_schema} · {model.active ? "Selected" : "Available"}
          </p>
          <p>
            Held-out MRR {model.held_out_mrr.toFixed(3)} · Prior-frequency
            baseline {model.frequency_mrr.toFixed(3)}
          </p>
          {model.held_out_mrr < model.frequency_mrr && (
            <p className="limit">This experiment ranked below its baseline.</p>
          )}
          <p>{model.limitations}</p>
          <details>
            <summary>Training provenance</summary>
            <p>
              {model.task} · Seed {model.seed}
            </p>
            <p>
              {model.split_policy ?? "Legacy split hashes"} · Dataset{" "}
              <code>{model.dataset_hash}</code>
            </p>
            {["Train", "Validation", "Test"].map((name, i) => (
              <p key={name}>
                {name} <code>{model.split_hashes[i]}</code>
              </p>
            ))}
            <p>{model.feature_order.join(", ")}</p>
          </details>
          <div className="history-controls">
            <button
              disabled={busy}
              onClick={() => void run({ kind: "export", id: model.id })}
            >
              Export model
            </button>
            {!model.active && (
              <button
                disabled={busy}
                onClick={() => void run({ kind: "select", id: model.id })}
              >
                Select model
              </button>
            )}
            <button
              disabled={busy}
              onClick={() => {
                setRemoving(model);
              }}
            >
              Remove model
            </button>
          </div>
        </section>
      ))}
      <StructuralStudy
        key={`${repo}-${snapshot}`}
        repo={repo}
        snapshot={snapshot}
      />
      <dialog
        ref={dialog}
        aria-label="Remove local model"
        onClose={() => setRemoving(undefined)}
      >
        {removing && (
          <section className="history-workbench">
            <h2>Remove this imported model?</h2>
            <p>
              The registry entry for <code>{removing.id.slice(0, 12)}</code>{" "}
              will be removed. Your original report remains available.
            </p>
            <div className="history-controls">
              <button autoFocus onClick={() => dialog.current?.close()}>
                Keep model
              </button>
              <button
                onClick={() => {
                  const id = removing.id;
                  dialog.current?.close();
                  void run({ kind: "remove", id });
                }}
              >
                Remove model
              </button>
            </div>
          </section>
        )}
      </dialog>
    </section>
  );
}

type Study = {
  eligible: number;
  excluded: number;
  coverage_limited: boolean;
  anomaly: {
    path: string;
    physical_lines: number;
    complexity: number;
    fan_in: number;
    fan_out: number;
    robust_deviation: number;
    neighbor_distance: number;
  }[];
  clustering: null | {
    silhouette: number | null;
    seed_pair_agreement: number;
    nearest_neighbor_agreement: number;
    sizes: number[];
    members: { path: string; cluster: number; nearest: string[] }[];
  };
};

function StructuralStudy({
  repo,
  snapshot,
}: {
  repo?: string;
  snapshot?: number;
}) {
  const [result, setResult] = useState<Study>();
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [metric, setMetric] = useState<
    "neighbor_distance" | "robust_deviation"
  >("neighbor_distance");
  const rows =
    result?.anomaly
      .slice()
      .sort((a, b) => b[metric] - a[metric] || a.path.localeCompare(b.path))
      .slice(0, 15) ?? [];
  async function measure() {
    setWorking(true);
    setError("");
    try {
      setResult(await api<Study>(repo, "study", { snapshot, seed: 73 }));
    } catch (failure) {
      setResult(undefined);
      setError(String(failure));
    } finally {
      setWorking(false);
    }
  }
  return (
    <section className="evidence-group">
      <h2>Structural cohort study</h2>
      <p className="muted">
        Compare unusual file measurements and feature-space neighborhoods.
      </p>
      <button
        disabled={working || snapshot === undefined}
        onClick={() => void measure()}
      >
        Run study
      </button>
      {snapshot === undefined && (
        <p>Scan a working tree to assemble a Rust file cohort.</p>
      )}
      {working && <p role="status">Measuring file neighborhoods…</p>}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {result && (
        <>
          <p>
            {result.eligible} complete Rust files · {result.excluded} excluded ·
            Snapshot #{snapshot}
          </p>
          {result.coverage_limited && (
            <p className="limit">
              Coverage is limited by indexing or unresolved dependencies.
            </p>
          )}
          <div className="history-controls">
            <label>
              Anomaly ordering
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value as typeof metric)}
              >
                <option value="neighbor_distance">
                  Nearest-neighbor distance
                </option>
                <option value="robust_deviation">Robust deviation</option>
              </select>
            </label>
          </div>
          <div className="history-table">
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Lines</th>
                  <th>Complexity</th>
                  <th>Fan-in</th>
                  <th>Fan-out</th>
                  <th>Deviation</th>
                  <th>Distance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.path}>
                    <td>{row.path}</td>
                    <td>{row.physical_lines}</td>
                    <td>{row.complexity}</td>
                    <td>{row.fan_in}</td>
                    <td>{row.fan_out}</td>
                    <td>{row.robust_deviation.toFixed(2)}</td>
                    <td>{row.neighbor_distance.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.clustering ? (
            <>
              <h3>Seeded clusters</h3>
              <p>
                Silhouette {result.clustering.silhouette?.toFixed(3) ?? "N/A"} ·
                Seed agreement{" "}
                {result.clustering.seed_pair_agreement.toFixed(3)} ·
                Nearest-neighbor agreement{" "}
                {result.clustering.nearest_neighbor_agreement.toFixed(3)}
              </p>
              {result.clustering.sizes.map((count, index) => (
                <details key={index}>
                  <summary>
                    Group {index + 1} · {count} files
                  </summary>
                  <ul>
                    {result.clustering?.members
                      .filter((m) => m.cluster === index + 1)
                      .map((m) => (
                        <li key={m.path}>
                          <strong>{m.path}</strong>
                          <p>Nearest files · {m.nearest.join(", ")}</p>
                        </li>
                      ))}
                  </ul>
                </details>
              ))}
            </>
          ) : (
            <p>There are too few distinct observations for three clusters.</p>
          )}
        </>
      )}
    </section>
  );
}
