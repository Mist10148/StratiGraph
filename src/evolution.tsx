import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, FileCode2, GitCommit, GitCompare, X } from "lucide-react";
import {
  count,
  fileName,
  plural,
  useRequest,
  type Hit,
  type Report,
  type Site,
} from "./core";
import { Evidence, SourceButton } from "./source";
import { Path, Status, Title } from "./ui";
import "./evolution.css";

export type Identity = {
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
export type History = {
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
export type Edge = { path: string; target: string; site: Site };
export type Consumer = { path: string; distance: number; evidence: Edge[] };
export type ImpactReport = {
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

export function EdgePath({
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
            label={fileName(edge.path)}
            site={edge.site}
            ctx={{ repo, snapshot }}
          />{" "}
          uses {fileName(edge.target)}
        </li>
      ))}
    </ol>
  );
}

export function Associations({ history }: { history: History }) {
  const association = history.co_change;
  if (!association) return null;
  return (
    <>
      <p className="muted">
        This file changed in {plural(association.anchor_commits, "commit")} out
        of {count(history.eligible_commits)} read, ending at{" "}
        <code>{history.window.anchor.slice(0, 10)}</code>.
        {(history.window.shallow || history.window.truncated) && (
          <span className="limit">
            {" "}
            Older commits are not counted
            {history.window.shallow && ", because this is a shallow clone"}.
          </span>
        )}
      </p>
      {!association.pairs.length && <p>No other file changed with it.</p>}
      {association.pairs.map((pair) => (
        <details key={pair.path}>
          <summary>
            <Path path={pair.path} />{" "}
            <span className="muted">
              together in {pair.support} of {pair.union_commits}, Jaccard{" "}
              {pair.jaccard.toFixed(2)}
            </span>
          </summary>
          <ul className="commits">
            {pair.evidence.map((id) => (
              <li key={id}>
                <code title={id}>{id.slice(0, 12)}</code>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {association.omitted_pairs > 0 && (
        <p className="limit">
          {plural(association.omitted_pairs, "more file")} not shown.
        </p>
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
    <section className="history-workbench" aria-labelledby="workspace-view">
      <div className="workbench-heading">
        <Title>History</Title>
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
    <SourceButton ctx={{ repo, snapshot }} hit={hit} label={label} />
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
