import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, FileCode2, GitCommit, GitCompare, X } from "lucide-react";
import { api, type Hit, type Report, type Site } from "./core";
import { Source } from "./source";
import { Evidence } from "./structure";
import { Problem } from "./ui";
import "./evolution.css";

type Identity = {
  snapshot: number;
  revision: string | null;
  adapters: string;
  resolver: string;
  definitions: string;
  coverage: Report;
  unresolved: number | null;
};
type Change = {
  path: string;
  previous_path: string | null;
  kind: string;
  additions: number | null;
  deletions: number | null;
  unavailable: string | null;
};
type Revision = {
  id: string;
  timestamp: number;
  excluded: string | null;
  changes: Change[];
};
type History = {
  window: {
    anchor: string;
    limit: number;
    truncated: boolean;
    shallow: boolean;
    commits: Revision[];
  };
  eligible_commits: number;
  omitted_files: number;
  files: {
    path: string;
    commits: number;
    churn: number | null;
    additions: number | null;
    deletions: number | null;
  }[];
  co_change: null | {
    anchor_commits: number;
    omitted_pairs: number;
    pairs: {
      path: string;
      jaccard: number;
      support: number;
      union_commits: number;
      evidence: string[];
    }[];
  };
};
type Edge = { path: string; target: string; site: Site };
type Consumer = { path: string; distance: number; evidence: Edge[] };
type ImpactReport = {
  snapshot: number;
  revision: string | null;
  target: string;
  projection: string;
  resolved: number;
  unresolved: number;
  truncated: boolean;
  limitations: string;
  coverage: Report;
  consumers: Consumer[];
};
type Prediction =
  | { reason: string }
  | {
      revision: string;
      snapshot: number;
      anchor: string;
      model: null | {
        id: string;
        feature_schema: string;
        held_out_mrr: number;
        frequency_mrr: number;
      };
      eligible_candidates: number;
      eligible_history_commits: number;
      truncated: boolean;
      candidates: {
        file: number;
        path: string;
        score: number;
        features: Record<string, number | null>;
      }[];
    };
type FileEvidence = { file: number; path: string };
type Symbol = { file: FileEvidence; symbol: NonNullable<Hit["symbol"]> };
type Limited<T> = { items: T[]; total: number; truncated: boolean };
type Delta<T> = { added: Limited<T>; removed: Limited<T> };
type Cycle = { members: string[]; evidence: Limited<Edge> };
type Comparison = {
  comparable: boolean;
  coverage_limited: boolean;
  cautions: string[];
  base: Identity;
  head: Identity;
  changes: null | {
    modules: Limited<{
      module: string;
      added: number;
      removed: number;
      modified: number;
    }>;
    files: Delta<FileEvidence>;
    symbols: Delta<Symbol>;
    relationships: Delta<Edge>;
    cycles: Delta<Cycle>;
    metrics: Limited<{
      before: FileEvidence;
      after: FileEvidence;
      delta: Record<string, number | null>;
    }>;
    rename_candidates: Limited<{
      before: FileEvidence;
      after: FileEvidence;
      confidence: string;
    }>;
  };
};

export function useRequest<T>(
  repo: string,
  op: string,
  data: object | null,
  version?: number,
) {
  const key = data && JSON.stringify(data);
  const [retry, retryRequest] = useState(0);
  const request = JSON.stringify([repo, op, key, version, retry]);
  const [answer, setAnswer] = useState<{
    request: string;
    value?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (key === null) return;
    let active = true;
    api<T>(repo, op, JSON.parse(key))
      .then((value) => {
        if (active) setAnswer({ request, value });
      })
      .catch((error) => {
        if (active) setAnswer({ request, error: String(error) });
      });
    return () => {
      active = false;
    };
  }, [repo, op, key, request]);
  const current = answer?.request === request ? answer : undefined;
  return {
    value: current?.value,
    error: current?.error,
    loading: key !== null && !current,
    reload: () => retryRequest((n) => n + 1),
  };
}

export function Status({
  request,
  label,
}: {
  request: { error?: string; loading: boolean; reload: () => void };
  label: string;
}) {
  if (request.error)
    return (
      <Problem error={request.error}>
        <button onClick={request.reload}>Try again</button>
      </Problem>
    );
  return request.loading ? (
    <p role="status" className="muted">
      {label}
    </p>
  ) : null;
}

function SnapshotSelect({
  title,
  value,
  set,
  snapshots,
  worktree,
}: {
  title: string;
  value: string;
  set: (value: string) => void;
  snapshots: Identity[];
  worktree?: number;
}) {
  return (
    <label>
      {title}
      <select value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Choose a snapshot</option>
        {worktree !== undefined && (
          <option value={worktree}>Working tree · #{worktree}</option>
        )}
        {snapshots.map((s) => (
          <option value={s.snapshot} key={s.snapshot}>
            {s.revision?.slice(0, 12)} · #{s.snapshot}
          </option>
        ))}
      </select>
    </label>
  );
}

function SourceLink({
  repo,
  snapshot,
  hit,
  label,
}: {
  repo: string;
  snapshot: number;
  hit: Hit;
  label?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="evidence-link"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <FileCode2 />
        {label ?? hit.path}
      </button>
      <dialog
        aria-label="Indexed source"
        ref={dialog}
        onClose={() => setOpen(false)}
      >
        {open && (
          <div className="viewer">
            <div className="path">
              <strong title={hit.path}>
                {hit.path} · Snapshot #{snapshot}
              </strong>
              <button
                aria-label="Close source"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </div>
            <Source repo={repo} snapshot={snapshot} hit={hit} />
          </div>
        )}
      </dialog>
    </>
  );
}

function EdgePath({
  repo,
  snapshot,
  edges,
}: {
  repo: string;
  snapshot: number;
  edges: Edge[];
}) {
  return (
    <ol className="evidence-path">
      {edges.map((edge) => (
        <li key={edge.site.id}>
          <Evidence
            path={edge.path}
            site={edge.site}
            ctx={{ repo, snapshot }}
          />
          <ArrowRight aria-label="depends on" /> <span>{edge.target}</span>
        </li>
      ))}
    </ol>
  );
}

export function Impact({
  repo,
  worktree,
  initialPath,
  reloadKey,
  evolve,
}: {
  repo: string;
  worktree?: number;
  initialPath?: string;
  reloadKey?: number;
  evolve: () => void;
}) {
  const saved = useRequest<Identity[]>(
    repo,
    "historical_snapshots",
    {},
    reloadKey,
  );
  const [selected, setSelected] = useState("");
  const [path, setPath] = useState(initialPath ?? "");
  const [depth, setDepth] = useState("4");
  const [results, setResults] = useState("50");
  const [submitted, submit] = useState<{
    snapshot: number;
    path: string;
    limits: { depth: number; results: number };
  }>();
  const snapshot = selected || (worktree?.toString() ?? "");
  const result = useRequest<ImpactReport>(repo, "impact", submitted ?? null);
  const data = result.value;
  const prediction = useRequest<Prediction>(
    repo,
    "predict",
    data ? { snapshot: data.snapshot, path: data.target, limit: 20 } : null,
  );
  const history = useRequest<History | null>(
    repo,
    "history",
    data
      ? {
          revision: data.revision ?? "HEAD",
          commits: 30,
          focus: data.target,
          results: 20,
        }
      : null,
  );
  const consumers = data?.consumers ?? [];
  const direct = consumers.filter((row) => row.distance === 1);
  const transitive = consumers.filter((row) => row.distance > 1);
  return (
    <section className="history-workbench" aria-labelledby="impact-title">
      <div className="workbench-heading">
        <h1 id="impact-title">Impact</h1>
        <p>Trace which indexed files depend on a selected file.</p>
      </div>
      <form
        className="history-controls"
        onSubmit={(e) => {
          e.preventDefault();
          submit({
            snapshot: Number(snapshot),
            path: path.trim(),
            limits: { depth: Number(depth), results: Number(results) },
          });
          result.reload();
        }}
      >
        <SnapshotSelect
          title="Snapshot"
          value={snapshot}
          snapshots={saved.value ?? []}
          worktree={worktree}
          set={(value) => {
            setSelected(value);
            submit(undefined);
          }}
        />
        <label className="grow">
          Provider path
          <input
            value={path}
            required
            maxLength={4096}
            placeholder="src/lib.rs"
            onChange={(e) => setPath(e.target.value)}
          />
        </label>
        <label>
          Depth
          <input
            type="number"
            min={1}
            max={12}
            value={depth}
            required
            onChange={(e) => setDepth(e.target.value)}
          />
        </label>
        <label>
          Results
          <input
            type="number"
            min={1}
            max={200}
            value={results}
            required
            onChange={(e) => setResults(e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={!snapshot || !path.trim() || result.loading}
        >
          Trace consumers
        </button>
      </form>
      <Status request={saved} label="Loading indexed revisions…" />
      <Status request={result} label="Tracing dependencies…" />
      {!snapshot && (
        <p>
          Scan the working tree or{" "}
          <button onClick={evolve}>index a Git revision</button> to trace
          dependencies.
        </p>
      )}
      {data && (
        <>
          <div className="result-context" role="status">
            <strong>{data.target}</strong>
            <span>
              {data.revision ? data.revision.slice(0, 12) : "Working tree"} · #
              {data.snapshot}
            </span>
            <span>
              {data.resolved} resolved · {data.unresolved} unresolved sites
            </span>
            {(data.truncated || data.coverage.truncated) && (
              <span className="limit">Limited coverage or result bounds</span>
            )}
          </div>
          <details className="evidence-group">
            <summary>Analysis coverage</summary>
            <p>{data.limitations}</p>
            <p>
              {data.coverage.indexed} indexed files · {data.coverage.failed}{" "}
              failed
            </p>
          </details>
          <section className="evidence-group">
            <h2>Static dependencies</h2>
            {!consumers.length && (
              <p>No resolved consumers in this snapshot.</p>
            )}
            {[
              ["Direct consumers", direct],
              ["Transitive consumers", transitive],
            ].map(([heading, rows]) => {
              const items = rows as Consumer[];
              return (
                <section className="consumer-group" key={String(heading)}>
                  <h3>
                    {String(heading)} <span>{items.length}</span>
                  </h3>
                  {items.map((row) => (
                    <details key={row.path}>
                      <summary>
                        <strong>{row.path}</strong>
                        <span>
                          {row.distance} {row.distance === 1 ? "step" : "steps"}
                        </span>
                      </summary>
                      <EdgePath
                        repo={repo}
                        snapshot={data.snapshot}
                        edges={row.evidence}
                      />
                    </details>
                  ))}
                </section>
              );
            })}
          </section>
          <section className="evidence-group">
            <h2>Historical co-change</h2>
            <p className="muted">
              Files that changed together in the selected commit window.
            </p>
            <Status request={history} label="Reading local history…" />
            {history.value === null && (
              <p>No local Git commits are available.</p>
            )}
            {history.value && <Associations history={history.value} />}
          </section>
          <section className="evidence-group">
            <h2>Experimental co-change ranking</h2>
            <Status
              request={prediction}
              label="Checking model and snapshot compatibility…"
            />
            {prediction.value && (
              <PredictionResults repo={repo} value={prediction.value} />
            )}
          </section>
        </>
      )}
    </section>
  );
}

function PredictionResults({
  repo,
  value,
}: {
  repo: string;
  value: Prediction;
}) {
  if ("reason" in value) return <p>{value.reason}.</p>;
  return (
    <>
      <p>
        Candidate files predicted to change with <strong>{value.anchor}</strong>{" "}
        in the next commit.
      </p>
      <p className="muted">
        {value.model ? (
          <>
            Model{" "}
            <code title={value.model.id}>{value.model.id.slice(0, 12)}</code> ·{" "}
            {value.model.feature_schema}
          </>
        ) : (
          "Prior change frequency"
        )}{" "}
        · {value.eligible_candidates} candidates ·{" "}
        {value.eligible_history_commits} prior commits
      </p>
      {value.model && (
        <p className="muted">
          Held-out MRR {value.model.held_out_mrr.toFixed(3)} · Frequency
          baseline {value.model.frequency_mrr.toFixed(3)}
        </p>
      )}
      {value.model && value.model.held_out_mrr < value.model.frequency_mrr && (
        <p className="limit">This experiment ranked below its baseline.</p>
      )}
      {value.candidates.map((candidate) => (
        <details key={candidate.path}>
          <summary>
            <strong>{candidate.path}</strong>
            <span>
              {value.model
                ? `Ranking score ${candidate.score.toFixed(3)}`
                : `Prior changes ${candidate.score}`}
            </span>
          </summary>
          <div className="metric-changes">
            {Object.entries(candidate.features).map(([name, feature]) => (
              <span key={name}>
                {name.replaceAll("_", " ")} {feature ?? "N/A"}
              </span>
            ))}
          </div>
          <SourceLink repo={repo} snapshot={value.snapshot} hit={candidate} />
        </details>
      ))}
      {value.truncated && (
        <p>
          Showing {value.candidates.length} of {value.eligible_candidates}{" "}
          candidates.
        </p>
      )}
    </>
  );
}

function Associations({ history }: { history: History }) {
  const association = history.co_change;
  if (!association) return null;
  return (
    <>
      <p className="muted">
        {association.anchor_commits} target changes · {history.eligible_commits}{" "}
        eligible commits ending at{" "}
        <code>{history.window.anchor.slice(0, 12)}</code>
      </p>
      {(history.window.shallow || history.window.truncated) && (
        <p className="limit">
          History is bounded{history.window.shallow ? " and shallow" : ""}.
        </p>
      )}
      {!association.pairs.length && <p>No co-change pairs in this window.</p>}
      {association.pairs.map((pair) => (
        <details key={pair.path}>
          <summary>
            <strong>{pair.path}</strong>
            <span>
              {pair.support}/{pair.union_commits} commits · Jaccard{" "}
              {pair.jaccard.toFixed(3)}
            </span>
          </summary>
          <ul>
            {pair.evidence.map((id) => (
              <li key={id}>
                <code>{id}</code>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {association.omitted_pairs > 0 && (
        <p>{association.omitted_pairs} additional pairs omitted.</p>
      )}
    </>
  );
}

export function Evolution({
  repo,
  reloadKey,
  index,
  disabled,
  selectedPath,
  initialRevision = "HEAD",
}: {
  repo: string;
  reloadKey?: number;
  index: (revision: string) => void;
  disabled: boolean;
  selectedPath?: string;
  initialRevision?: string;
}) {
  const [windowSize, size] = useState("30");
  const [historyAnchor, setHistoryAnchor] = useState(initialRevision);
  const [historyQuery, setHistoryQuery] = useState({
    revision: initialRevision,
    commits: 30,
    focus: selectedPath ?? null,
    results: 30,
  });
  const history = useRequest<History | null>(repo, "history", historyQuery);
  const saved = useRequest<Identity[]>(
    repo,
    "historical_snapshots",
    {},
    reloadKey,
  );
  const [revision, setRevision] = useState(initialRevision);
  const revisionInput = useRef<HTMLInputElement>(null);
  const [base, setBase] = useState("");
  const [head, setHead] = useState("");
  const [focus, setFocus] = useState(selectedPath ?? "");
  const [selected, compare] = useState<{
    base: number;
    head: number;
    limit: number;
  }>();
  const comparison = useRequest<Comparison>(repo, "compare", selected ?? null);
  const data = history.value;
  return (
    <section className="history-workbench" aria-labelledby="evolution-title">
      <div className="workbench-heading">
        <h1 id="evolution-title">Evolution</h1>
        <p>Inspect local commit history and compare indexed revisions.</p>
      </div>
      <div className="evolution-grid">
        <section className="evidence-group">
          <h2>
            <GitCompare /> Compare revisions
          </h2>
          <form
            className="history-controls"
            onSubmit={(e) => {
              e.preventDefault();
              index(revision.trim());
            }}
          >
            <label className="grow">
              Commit to index
              <input
                ref={revisionInput}
                value={revision}
                onChange={(e) => setRevision(e.target.value)}
                maxLength={40}
                required
                placeholder="HEAD or full commit ID"
              />
            </label>
            <button className="primary" disabled={disabled || !revision.trim()}>
              Index revision
            </button>
          </form>
          <Status request={saved} label="Loading indexed revisions…" />
          <form
            className="history-controls"
            onSubmit={(e) => {
              e.preventDefault();
              compare({ base: Number(base), head: Number(head), limit: 30 });
              comparison.reload();
            }}
          >
            <SnapshotSelect
              title="Base"
              value={base}
              set={(id) => {
                setBase(id);
                compare(undefined);
              }}
              snapshots={saved.value ?? []}
            />
            <SnapshotSelect
              title="Head"
              value={head}
              set={(id) => {
                setHead(id);
                compare(undefined);
              }}
              snapshots={saved.value ?? []}
            />
            <button disabled={!base || !head || comparison.loading}>
              Compare
            </button>
          </form>
          {saved.value && saved.value.length < 2 && (
            <p className="muted">
              Index two revisions to review their changes.
            </p>
          )}
          <Status request={comparison} label="Comparing snapshots…" />
          {comparison.value && (
            <ComparisonResults
              repo={repo}
              value={comparison.value}
              selectedPath={selectedPath}
            />
          )}
        </section>
        <section className="evidence-group">
          <h2>
            <GitCommit /> Local history
          </h2>
          <form
            className="history-controls"
            onSubmit={(e) => {
              e.preventDefault();
              const query = {
                revision: historyAnchor.trim(),
                commits: Number(windowSize),
                focus: focus.trim() || null,
                results: 30,
              };
              setHistoryQuery(query);
              history.reload();
            }}
          >
            <label className="grow">
              History anchor
              <input
                value={historyAnchor}
                onChange={(e) => setHistoryAnchor(e.target.value)}
                maxLength={40}
                required
                placeholder="HEAD or full commit ID"
              />
            </label>
            <label>
              Commits
              <input
                value={windowSize}
                type="number"
                min={1}
                max={200}
                required
                onChange={(e) => size(e.target.value)}
              />
            </label>
            <label className="grow">
              Co-change path
              <input
                value={focus}
                maxLength={4096}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="Optional"
              />
            </label>
            <button disabled={history.loading}>Read history</button>
          </form>
          <Status request={history} label="Reading local commits…" />
          {data === null && (
            <p>
              This folder has no local Git commits. The working tree remains
              available in Explorer.
            </p>
          )}
          {data && (
            <>
              <p className="muted">
                {data.window.commits.length} first-parent commits ·{" "}
                {data.eligible_commits} included
              </p>
              {data.window.shallow && (
                <p className="limit">
                  Shallow history. Earlier commits may be unavailable.
                </p>
              )}
              {data.window.truncated && (
                <p className="limit">Commit window limit reached.</p>
              )}
              {data.window.commits.map((commit) => (
                <details key={commit.id}>
                  <summary>
                    <code>{commit.id.slice(0, 12)}</code>
                    <span>
                      {commit.excluded ?? `${commit.changes.length} changed`}
                    </span>
                  </summary>
                  <div className="detail-body">
                    <code>{commit.id}</code>
                    <p>{new Date(commit.timestamp * 1000).toLocaleString()}</p>
                    <button
                      onClick={() => {
                        setRevision(commit.id);
                        revisionInput.current?.focus();
                      }}
                    >
                      Use for indexing
                    </button>
                    {commit.changes.length > 0 && (
                      <ChangeTable rows={commit.changes} />
                    )}
                  </div>
                </details>
              ))}
              <h3>Churn by file</h3>
              <div className="history-table">
                <table>
                  <thead>
                    <tr>
                      <th>Path</th>
                      <th>Commits</th>
                      <th>Churn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.files.map((f) => (
                      <tr key={f.path}>
                        <td>{f.path}</td>
                        <td>{f.commits}</td>
                        <td>
                          {f.churn === null
                            ? "N/A"
                            : `${f.churn} (+${f.additions}/−${f.deletions})`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.omitted_files > 0 && (
                <p>{data.omitted_files} additional files omitted.</p>
              )}
              {data.co_change && (
                <>
                  <h3>Historical co-change</h3>
                  <Associations history={data} />
                </>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  );
}

function ChangeTable({ rows }: { rows: Change[] }) {
  return (
    <div className="history-table">
      <table>
        <thead>
          <tr>
            <th>Path</th>
            <th>Change</th>
            <th>Lines</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.path}>
              <td>
                {row.previous_path && <>{row.previous_path} → </>}
                {row.path}
              </td>
              <td>{row.kind}</td>
              <td>
                {row.unavailable ?? `+${row.additions}/−${row.deletions}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section<T>({
  title,
  rows,
  render,
}: {
  title: string;
  rows: Limited<T>;
  render: (row: T) => ReactNode;
}) {
  return (
    <details>
      <summary>
        <strong>{title}</strong>
        <span>{rows.total}</span>
      </summary>
      {rows.total ? (
        <ul className="delta-list">
          {rows.items.map((r, i) => (
            <li key={i}>{render(r)}</li>
          ))}
        </ul>
      ) : (
        <p>No indexed changes in this category.</p>
      )}
      {rows.truncated && (
        <p>
          Showing {rows.items.length} of {rows.total}.
        </p>
      )}
    </details>
  );
}

function ChangeImpact({
  repo,
  head,
  base,
  paths,
  selectedPath,
}: {
  repo: string;
  head: number;
  base: number;
  paths: string[];
  selectedPath?: string;
}) {
  const [path, choose] = useState(selectedPath ?? paths[0] ?? "");
  const [side, setSide] = useState(head);
  const [picked, setPicked] = useState<{ snapshot: number; path: string }>();
  const result = useRequest<ImpactReport>(
    repo,
    "impact",
    picked
      ? {
          ...picked,
          limits: { depth: 3, results: 12 },
        }
      : null,
  );
  return (
    <details>
      <summary>Scoped dependency impact</summary>
      <form
        className="history-controls"
        onSubmit={(e) => {
          e.preventDefault();
          setPicked({ snapshot: side, path: path.trim() });
        }}
      >
        <label>
          Snapshot
          <select
            value={side}
            onChange={(e) => setSide(Number(e.target.value))}
          >
            <option value={head}>Head #{head}</option>
            <option value={base}>Base #{base}</option>
          </select>
        </label>
        <label>
          Indexed path{" "}
          <input
            value={path}
            maxLength={1024}
            onChange={(e) => choose(e.target.value)}
          />
        </label>
        <button disabled={!path.trim() || result.loading}>
          Trace consumers
        </button>
      </form>
      <Status request={result} label="Tracing consumers..." />
      {result.value && (
        <>
          <p>
            {result.value.target} · Snapshot #{result.value.snapshot} ·{" "}
            {result.value.unresolved} unresolved sites
          </p>
          <p>
            {result.value.projection} ·{" "}
            {result.value.truncated
              ? "Results limited to depth 3 and 12 consumers."
              : "Within depth 3."}
          </p>
          {!result.value.consumers.length && (
            <p>No resolved consumers in this scope.</p>
          )}
          {result.value.consumers.map((row) => (
            <details key={row.path}>
              <summary>
                {row.path} · {row.distance} steps
              </summary>
              <EdgePath
                repo={repo}
                snapshot={result.value!.snapshot}
                edges={row.evidence}
              />
            </details>
          ))}
        </>
      )}
    </details>
  );
}

function ComparisonResults({
  repo,
  value,
  selectedPath,
}: {
  repo: string;
  value: Comparison;
  selectedPath?: string;
}) {
  const { base, head, changes } = value;
  const display = (identity: Identity) => (
    <div className="comparison-side">
      <code title={identity.revision ?? undefined}>
        {identity.revision?.slice(0, 12) ?? "Working tree"}
      </code>
      <span>
        {identity.coverage.indexed} indexed · {identity.coverage.failed} failed
        · {identity.unresolved ?? "N/A"} unresolved
      </span>
      <details>
        <summary>Coverage and versions</summary>
        <p>
          {identity.adapters} · {identity.resolver} · {identity.definitions}
        </p>
        {Object.entries(identity.coverage.languages ?? {}).map(([name, c]) => (
          <p key={name}>
            {name} · {c.files} files · {c.syntax_errors} syntax errors
          </p>
        ))}
        {Object.entries(identity.coverage.skipped).map(([reason, count]) => (
          <p key={reason}>
            {count} skipped · {reason}
          </p>
        ))}
      </details>
    </div>
  );
  const file = (snapshot: number, hit: Hit, label?: string) => (
    <SourceLink repo={repo} snapshot={snapshot} hit={hit} label={label} />
  );
  const edge = (snapshot: number, row: Edge) => (
    <EdgePath repo={repo} snapshot={snapshot} edges={[row]} />
  );
  const cycle = (snapshot: number, row: Cycle) => (
    <>
      <p>{row.members.join(" · ")}</p>
      <EdgePath repo={repo} snapshot={snapshot} edges={row.evidence.items} />
      {row.evidence.truncated && (
        <p>
          Showing {row.evidence.items.length} of {row.evidence.total} witness
          steps.
        </p>
      )}
    </>
  );
  return (
    <section className="comparison-results">
      <div className="comparison-pair">
        {display(base)}
        <ArrowRight />
        {display(head)}
      </div>
      <div role="status">
        {value.cautions.map((c) => (
          <p className="limit" key={c}>
            {c}
          </p>
        ))}
      </div>
      {changes && (
        <>
          <h3>Revision change story</h3>
          <p>
            {changes.modules.total} changed indexed modules ·{" "}
            {changes.relationships.added.total} added and{" "}
            {changes.relationships.removed.total} removed relationships ·{" "}
            {changes.cycles.added.total} new and {changes.cycles.removed.total}{" "}
            resolved cycles
          </p>
          <Section
            title="Changed modules by indexed source bytes"
            rows={changes.modules}
            render={(row) => (
              <span>
                {row.module === "." ? "Root" : row.module} · {row.added} added ·{" "}
                {row.removed} removed · {row.modified} modified
              </span>
            )}
          />
          <ChangeImpact
            key={base.snapshot + ":" + head.snapshot}
            repo={repo}
            base={base.snapshot}
            head={head.snapshot}
            paths={[
              ...changes.metrics.items.map((item) => item.after.path),
              ...changes.files.added.items.map((item) => item.path),
            ]}
            selectedPath={selectedPath}
          />
          <Section
            title="Added files"
            rows={changes.files.added}
            render={(f) => file(head.snapshot, f)}
          />
          <Section
            title="Removed files"
            rows={changes.files.removed}
            render={(f) => file(base.snapshot, f)}
          />
          <Section
            title="Added declarations"
            rows={changes.symbols.added}
            render={(row) =>
              file(
                head.snapshot,
                { ...row.file, symbol: row.symbol },
                row.symbol.qualified,
              )
            }
          />
          <Section
            title="Removed declarations"
            rows={changes.symbols.removed}
            render={(row) =>
              file(
                base.snapshot,
                { ...row.file, symbol: row.symbol },
                row.symbol.qualified,
              )
            }
          />
          <Section
            title="Added relationships"
            rows={changes.relationships.added}
            render={(row) => edge(head.snapshot, row)}
          />
          <Section
            title="Removed relationships"
            rows={changes.relationships.removed}
            render={(row) => edge(base.snapshot, row)}
          />
          <Section
            title="New cycles"
            rows={changes.cycles.added}
            render={(row) => cycle(head.snapshot, row)}
          />
          <Section
            title="Resolved cycles"
            rows={changes.cycles.removed}
            render={(row) => cycle(base.snapshot, row)}
          />
          <Section
            title="Metric changes"
            rows={changes.metrics}
            render={(row) => (
              <>
                <div className="comparison-links">
                  {file(base.snapshot, row.before, "Base source")}
                  {file(head.snapshot, row.after, "Head source")}
                </div>
                <strong>{row.after.path}</strong>
                <div className="metric-changes">
                  {Object.entries(row.delta).map(([name, number]) => (
                    <span key={name}>
                      {name.replace("_", " ")}{" "}
                      {number === null
                        ? "N/A"
                        : number > 0
                          ? "+" + number
                          : number}
                    </span>
                  ))}
                </div>
              </>
            )}
          />
          <Section
            title="Possible renames"
            rows={changes.rename_candidates}
            render={(row) => (
              <>
                <div className="comparison-links">
                  {file(base.snapshot, row.before)}
                  <ArrowRight />
                  {file(head.snapshot, row.after)}
                </div>
                <span className="muted">{row.confidence}</span>
              </>
            )}
          />
        </>
      )}
    </section>
  );
}
