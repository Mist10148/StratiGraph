import { useEffect, useRef, useState } from "react";
import { FolderOpen } from "lucide-react";
import { BarCell } from "./charts";
import { api, count, plural } from "./core";
import { Caution, Known, Path, Problem, Title } from "./ui";
import "./overview.css";
import "./notes.css";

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
          if (running.current === action.job)
            setStage("Progress is not available");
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
        setMessage("Training is done. The model in use has not changed.");
      if (action.kind === "export")
        setMessage("Model saved as a file. Import that file to load it again.");
      if (action.kind === "select")
        setMessage("This model now ranks related files.");
      if (action.kind === "disable")
        setMessage(
          "No model is in use. Files are ranked by how often they changed.",
        );
      if (action.kind === "remove") setMessage("Model removed.");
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
    <div className="page lab">
      <header className="page-head">
        <div>
          <Title>ML Lab</Title>
          <p>
            Experiments, all on this computer. A model can rank which files tend
            to change together in the history of Rust code. Without one, files
            are ranked by how often they changed before.
          </p>
        </div>
      </header>
      <div className="row">
        <button
          className="primary"
          disabled={busy}
          onClick={() => void run({ kind: "import" })}
        >
          <FolderOpen aria-hidden="true" /> Import a model…
        </button>
        <button
          ref={trainButton}
          disabled={busy}
          onClick={() => void run({ kind: "train", job: crypto.randomUUID() })}
        >
          Train from a dataset…
        </button>
        {job && stage && (
          <button onClick={() => void stop(job)}>Cancel training</button>
        )}
        {current && (
          <button disabled={busy} onClick={() => void run({ kind: "disable" })}>
            Stop using the model
          </button>
        )}
      </div>
      <p role="status" className="muted">
        {busy
          ? job
            ? stage || "Choose a dataset…"
            : "Reading your models…"
          : message}
      </p>
      {error && (
        <Problem error={error}>
          <button disabled={busy} onClick={() => void run({ kind: "list" })}>
            Reload the models
          </button>
        </Problem>
      )}
      <section>
        <h2>Models</h2>
        <p className="muted">
          Only use files that you trust. Both come from the StratiGraph command
          line: a model is a JSON report, and training needs a dataset. Training
          splits it by time and uses seed 73.
        </p>
        {models?.length === 0 && <p>No model yet.</p>}
        {models?.map((model) => {
          const behind = model.held_out_mrr < model.frequency_mrr;
          return (
            <article className="model" key={model.id}>
              <h3>
                Model <code title={model.id}>{model.id.slice(0, 12)}</code>{" "}
                {model.active && <span className="in-use">In use</span>}
              </h3>
              <table className="scores">
                <thead>
                  <tr>
                    <th scope="col">Ranking</th>
                    <th scope="col" className="num">
                      Score on unseen commits (MRR, 1 is best)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">This model</th>
                    <td className="num">
                      <BarCell value={model.held_out_mrr} most={1} digits={3} />
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">How often files changed before</th>
                    <td className="num">
                      <BarCell
                        value={model.frequency_mrr}
                        most={1}
                        digits={3}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
              {behind && (
                <Caution title="Worse than the simple ranking.">
                  Using this model is likely to give a less useful order.
                </Caution>
              )}
              <p>{model.limitations}</p>
              <details>
                <summary>How it was trained</summary>
                <dl className="facts">
                  {(
                    [
                      ["Task", model.task],
                      ["Seed", String(model.seed)],
                      ["Split", model.split_policy ?? "Older split hashes"],
                      ["Inputs", model.feature_order.join(", ")],
                      ["Input format", model.feature_schema],
                      ["Dataset", model.dataset_hash],
                      ["Training part", model.split_hashes[0]],
                      ["Validation part", model.split_hashes[1]],
                      ["Test part", model.split_hashes[2]],
                    ] as const
                  ).map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
              <div className="row">
                {!model.active && (
                  <button
                    disabled={busy}
                    onClick={() => void run({ kind: "select", id: model.id })}
                  >
                    Use this model
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => void run({ kind: "export", id: model.id })}
                >
                  Export…
                </button>
                <button disabled={busy} onClick={() => setRemoving(model)}>
                  Remove…
                </button>
              </div>
            </article>
          );
        })}
      </section>
      <StructuralStudy
        key={`${repo}-${snapshot}`}
        repo={repo}
        snapshot={snapshot}
      />
      <dialog
        ref={dialog}
        className="small-dialog"
        aria-labelledby="remove-model"
        onClose={() => setRemoving(undefined)}
      >
        {removing && (
          <>
            <h2 id="remove-model">Remove this model?</h2>
            <p>
              StratiGraph forgets model <code>{removing.id.slice(0, 12)}</code>.
              The file that you imported stays where it is.
            </p>
            <div className="row dialog-actions">
              <button autoFocus onClick={() => dialog.current?.close()}>
                Keep model
              </button>
              <button
                className="danger"
                onClick={() => {
                  const id = removing.id;
                  dialog.current?.close();
                  void run({ kind: "remove", id });
                }}
              >
                Remove model
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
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
  const number = (value: number) => value.toFixed(2);
  const groups = result?.clustering;
  return (
    <section>
      <h2>Files that stand out</h2>
      <p className="muted">
        Compares the size, complexity and links of Rust files, and lists the
        ones that are least like the others. Unusual does not mean wrong.
      </p>
      <button
        disabled={working || snapshot === undefined}
        onClick={() => void measure()}
      >
        Compare files
      </button>
      {snapshot === undefined && <p>Scan the project first.</p>}
      {working && (
        <p role="status" className="muted">
          Comparing…
        </p>
      )}
      {error && <Problem error={error} />}
      {result && (
        <>
          <p>
            <Known as="inferred" /> {plural(result.eligible, "Rust file")}{" "}
            compared, {count(result.excluded)} left out. Snapshot #{snapshot}.
          </p>
          {result.coverage_limited && (
            <Caution title="May be incomplete.">
              Some files or links are missing from the scan.
            </Caution>
          )}
          <div className="row">
            <label className="row">
              Order by
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value as typeof metric)}
              >
                <option value="neighbor_distance">
                  Distance to the closest files
                </option>
                <option value="robust_deviation">
                  Distance from the typical file
                </option>
              </select>
            </label>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">File</th>
                  {[
                    "Lines",
                    "Complexity",
                    "Used by",
                    "Uses",
                    "From typical",
                    "From closest",
                  ].map((name) => (
                    <th scope="col" className="num" key={name}>
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.path}>
                    <th scope="row">
                      <Path path={row.path} />
                    </th>
                    <td className="num">{count(row.physical_lines)}</td>
                    <td className="num">{count(row.complexity)}</td>
                    <td className="num">{count(row.fan_in)}</td>
                    <td className="num">{count(row.fan_out)}</td>
                    <td className="num">{number(row.robust_deviation)}</td>
                    <td className="num">{number(row.neighbor_distance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Groups of similar files</h3>
          {groups ? (
            <>
              <p className="muted">
                How clear the groups are: silhouette{" "}
                {groups.silhouette?.toFixed(3) ?? "Unavailable"}, agreement
                between seeds {groups.seed_pair_agreement.toFixed(3)}, agreement
                between neighbors {groups.nearest_neighbor_agreement.toFixed(3)}
                .
              </p>
              {groups.sizes.map((size, index) => (
                <details key={index} className="fold">
                  <summary>
                    Group {index + 1}{" "}
                    <span className="muted">{plural(size, "file")}</span>
                  </summary>
                  <ul className="plain">
                    {groups.members
                      .filter((m) => m.cluster === index + 1)
                      .map((m) => (
                        <li key={m.path}>
                          <b>{m.path}</b>
                          <div className="muted">
                            closest to {m.nearest.join(", ")}
                          </div>
                        </li>
                      ))}
                  </ul>
                </details>
              ))}
            </>
          ) : (
            <p>There are too few different files to make three groups.</p>
          )}
        </>
      )}
    </section>
  );
}
