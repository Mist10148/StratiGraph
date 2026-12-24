import { useState, type ReactNode } from "react";
import { ArrowRight, GitCompare } from "lucide-react";
import { BarCell } from "./charts";
import {
  count,
  fileName,
  measured,
  plural,
  useKept,
  useRequest,
  type Hit,
  type Report,
  type Site,
} from "./core";
import { Evidence, SourceButton } from "./source";
import { Caution, Path, Status, Title } from "./ui";
import "./history.css";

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

const views = ["Commits", "Compare", "Most changed files"] as const;
type View = (typeof views)[number];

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
  const [view, setView] = useKept<View>("history-view:" + repo, "Commits");
  const [query, setQuery] = useState({
    revision: initialRevision,
    commits: 30,
    focus: selectedPath ?? null,
    results: 30,
  });
  const history = useRequest<History | null>(repo, "history", query);
  const saved = useRequest<Identity[]>(
    repo,
    "historical_snapshots",
    {},
    reloadKey,
  );
  const indexed = [...(saved.value ?? [])].sort(
    (a, b) => a.snapshot - b.snapshot,
  );
  const [pair, setPair] = useKept<{ base?: number; head?: number }>(
    "history-pair:" + repo,
    {},
  );
  const has = (id?: number) => indexed.some(({ snapshot }) => snapshot === id);
  const base = has(pair.base) ? pair.base : indexed.at(-2)?.snapshot;
  const head = has(pair.head) ? pair.head : indexed.at(-1)?.snapshot;
  const data = history.value;
  return (
    <div className="page history">
      <header className="page-head">
        <div>
          <Title>History</Title>
          <p>
            Read from the Git history on this computer. Index a commit to
            compare its files, links and size with another one.
          </p>
        </div>
      </header>
      <div className="segments history-views" role="group" aria-label="View">
        {views.map((name) => (
          <button
            key={name}
            aria-pressed={view === name}
            onClick={() => setView(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {view === "Compare" ? (
        <Compare
          repo={repo}
          indexed={indexed}
          saved={saved}
          base={base}
          head={head}
          setPair={setPair}
          selectedPath={selectedPath}
          index={index}
          disabled={disabled}
          initialRevision={initialRevision}
        />
      ) : (
        <>
          <ReadOptions
            query={query}
            loading={history.loading}
            read={(next) => {
              setQuery(next);
              history.reload();
            }}
          />
          <Status request={history} label="Reading commits…" />
          {data === null && (
            <p>
              This folder has no Git commits. Its current files are still in
              Explorer.
            </p>
          )}
          {data && (
            <>
              {(data.window.shallow || data.window.truncated) && (
                <p className="limit">
                  {data.window.shallow
                    ? "This is a shallow clone, so older commits are missing."
                    : `Only the last ${count(data.window.commits.length)} commits were read. Change this under Options.`}
                </p>
              )}
              {view === "Commits" ? (
                <Commits
                  history={data}
                  indexed={indexed}
                  disabled={disabled}
                  index={index}
                  compare={(id) => {
                    const other = indexed
                      .filter(({ snapshot }) => snapshot !== id)
                      .at(-1);
                    setPair({ base: other?.snapshot, head: id });
                    setView("Compare");
                  }}
                />
              ) : (
                <Churn history={data} />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

type Query = {
  revision: string;
  commits: number;
  focus: string | null;
  results: number;
};
function ReadOptions({
  query,
  loading,
  read,
}: {
  query: Query;
  loading: boolean;
  read: (query: Query) => void;
}) {
  return (
    <details>
      <summary>
        Options{" "}
        <span className="muted">
          {count(query.commits)} commits up to{" "}
          {query.revision.length > 12
            ? query.revision.slice(0, 12)
            : query.revision}
        </span>
      </summary>
      <form
        className="history-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          read({
            revision: String(form.get("revision")).trim(),
            commits: Number(form.get("commits")),
            focus: String(form.get("focus")).trim() || null,
            results: 30,
          });
        }}
      >
        <label className="field">
          Newest commit to read
          <input
            name="revision"
            defaultValue={query.revision}
            maxLength={40}
            pattern=".*\S.*"
            required
            placeholder="HEAD or a full commit ID"
          />
        </label>
        <label className="field">
          How many commits
          <input
            name="commits"
            defaultValue={query.commits}
            type="number"
            min={1}
            max={200}
            required
          />
        </label>
        <label className="field">
          Files that change with this one
          <input
            name="focus"
            defaultValue={query.focus ?? ""}
            maxLength={4096}
            placeholder="Optional file path"
          />
        </label>
        <button disabled={loading}>Read history</button>
      </form>
    </details>
  );
}

function Commits({
  history,
  indexed,
  disabled,
  index,
  compare,
}: {
  history: History;
  indexed: Identity[];
  disabled: boolean;
  index: (revision: string) => void;
  compare: (snapshot: number) => void;
}) {
  const { commits } = history.window;
  return (
    <>
      <p className="muted">
        {plural(commits.length, "commit")} on the main line,{" "}
        {count(history.eligible_commits)} counted in the statistics.
      </p>
      <ol className="commit-list">
        {commits.map((commit) => {
          const done = indexed.find(({ revision }) => revision === commit.id);
          return (
            <li key={commit.id}>
              <details>
                <summary>
                  <code>{commit.id.slice(0, 10)}</code>
                  <span>
                    {new Date(commit.timestamp * 1000).toLocaleString("en-US", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                  <span className="muted">
                    {commit.excluded
                      ? `Not counted: ${commit.excluded}`
                      : `${plural(commit.changes.length, "file")} changed`}
                  </span>
                </summary>
                <p>
                  <code className="commit-id">{commit.id}</code>
                </p>
                {!!commit.changes.length && (
                  <ChangeTable rows={commit.changes} />
                )}
              </details>
              {done ? (
                indexed.length > 1 ? (
                  <button
                    aria-label={`Compare commit ${commit.id.slice(0, 10)}`}
                    onClick={() => compare(done.snapshot)}
                  >
                    <GitCompare aria-hidden="true" /> Compare
                  </button>
                ) : (
                  <span className="muted">Indexed</span>
                )
              ) : (
                <button
                  className="quiet"
                  disabled={disabled}
                  aria-label={`Index commit ${commit.id.slice(0, 10)}`}
                  onClick={() => index(commit.id)}
                >
                  Index
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Churn({ history }: { history: History }) {
  const most = Math.max(1, ...history.files.map(({ churn }) => churn ?? 0));
  return (
    <>
      <section>
        <h2>Lines added and removed</h2>
        <p className="muted">
          Counted in {plural(history.eligible_commits, "commit")}. A file that
          changes often is not a problem by itself.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col" className="num">
                  Commits
                </th>
                <th scope="col" className="num">
                  Added
                </th>
                <th scope="col" className="num">
                  Removed
                </th>
                <th scope="col" className="num">
                  Lines changed
                </th>
              </tr>
            </thead>
            <tbody>
              {history.files.map((row) => (
                <tr key={row.path}>
                  <th scope="row">
                    <Path path={row.path} />
                  </th>
                  <td className="num">{count(row.commits)}</td>
                  <td className="num">{measured(row.additions)}</td>
                  <td className="num">{measured(row.deletions)}</td>
                  <td className="churn-bar">
                    <BarCell value={row.churn} most={most} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {history.omitted_files > 0 && (
          <p className="limit">
            {plural(history.omitted_files, "more file")} not shown.
          </p>
        )}
      </section>
      <section>
        <h2>Files that change together</h2>
        {history.co_change ? (
          <Associations history={history} />
        ) : (
          <p className="muted">
            Select a file in Explorer, or enter its path under Options.
          </p>
        )}
      </section>
    </>
  );
}

function ChangeTable({ rows }: { rows: Change[] }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">File</th>
            <th scope="col">Change</th>
            <th scope="col" className="num">
              Added
            </th>
            <th scope="col" className="num">
              Removed
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.path}>
              <th scope="row">
                <Path path={row.path} />
                {row.previous_path && (
                  <div className="muted">was {row.previous_path}</div>
                )}
              </th>
              <td>{row.kind}</td>
              {row.unavailable ? (
                <td colSpan={2} className="num muted">
                  {row.unavailable}
                </td>
              ) : (
                <>
                  <td className="num">{measured(row.additions)}</td>
                  <td className="num">{measured(row.deletions)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Compare({
  repo,
  indexed,
  saved,
  base,
  head,
  setPair,
  selectedPath,
  index,
  disabled,
  initialRevision,
}: {
  repo: string;
  indexed: Identity[];
  saved: { error?: string; loading: boolean; reload: () => void };
  base?: number;
  head?: number;
  setPair: (pair: { base?: number; head?: number }) => void;
  selectedPath?: string;
  index: (revision: string) => void;
  disabled: boolean;
  initialRevision: string;
}) {
  const ready = base !== undefined && head !== undefined && base !== head;
  const result = useRequest<Comparison>(
    repo,
    "compare",
    ready ? { base, head, limit: 30 } : null,
  );
  const pick = (
    title: string,
    value: number | undefined,
    set: (id: number) => void,
  ) => (
    <label className="field">
      {title}
      <select value={value} onChange={(e) => set(Number(e.target.value))}>
        {indexed.map((s) => (
          <option value={s.snapshot} key={s.snapshot}>
            {s.revision?.slice(0, 10)}, snapshot #{s.snapshot}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <Status request={saved} label="Looking for indexed commits…" />
      {!saved.loading && !saved.error && indexed.length < 2 && (
        <p>
          {indexed.length
            ? "One commit is indexed. Index another one to compare them."
            : "No commit is indexed yet. Index two of them to compare them."}{" "}
          You can also use the Index buttons in the list of commits.
        </p>
      )}
      <details key={String(indexed.length < 2)} open={indexed.length < 2}>
        <summary>Index another commit</summary>
        <form
          className="history-form"
          onSubmit={(e) => {
            e.preventDefault();
            index(String(new FormData(e.currentTarget).get("revision")).trim());
          }}
        >
          <label className="field">
            Commit
            <input
              name="revision"
              defaultValue={initialRevision}
              maxLength={40}
              pattern=".*\S.*"
              required
              placeholder="HEAD or a full commit ID"
            />
          </label>
          <button disabled={disabled}>Index commit</button>
        </form>
      </details>
      {indexed.length > 1 && (
        <div className="history-form compare-form">
          {pick("From", base, (id) => setPair({ base: id, head }))}
          {pick("To", head, (id) => setPair({ base, head: id }))}
          <button onClick={() => setPair({ base: head, head: base })}>
            Swap
          </button>
        </div>
      )}
      {base === head && base !== undefined && indexed.length > 1 && (
        <p>Choose two different commits.</p>
      )}
      <Status request={result} label="Comparing…" />
      {result.value && (
        <Results repo={repo} value={result.value} selectedPath={selectedPath} />
      )}
    </>
  );
}

function Results({
  repo,
  value,
  selectedPath,
}: {
  repo: string;
  value: Comparison;
  selectedPath?: string;
}) {
  const { base, head, changes } = value;
  const file = (snapshot: number, hit: Hit, label?: ReactNode) => (
    <SourceButton
      ctx={{ repo, snapshot }}
      hit={hit}
      label={label ?? <Path path={hit.path} />}
    />
  );
  const symbol = (snapshot: number, row: Symbol) =>
    file(
      snapshot,
      { ...row.file, symbol: row.symbol },
      <span>
        {row.symbol.qualified} <span className="muted">{row.file.path}</span>
      </span>,
    );
  const edge = (snapshot: number, row: Edge) => (
    <EdgePath repo={repo} snapshot={snapshot} edges={[row]} />
  );
  const cycle = (snapshot: number, row: Cycle) => (
    <>
      <p>{row.members.join(", ")}</p>
      <EdgePath repo={repo} snapshot={snapshot} edges={row.evidence.items} />
      {row.evidence.truncated && (
        <p className="limit">
          Showing {count(row.evidence.items.length)} of{" "}
          {count(row.evidence.total)} links in this loop.
        </p>
      )}
    </>
  );
  const parts: { title: string; total: number; body: ReactNode }[] = [];
  const add = <T,>(
    title: string,
    rows: Limited<T>,
    render: (row: T) => ReactNode,
  ) =>
    parts.push({
      title,
      total: rows.total,
      body: (
        <>
          <ul className="delta-list">
            {rows.items.map((row, i) => (
              <li key={i}>{render(row)}</li>
            ))}
          </ul>
          <Rest rows={rows} />
        </>
      ),
    });
  if (changes) {
    const { files, symbols, relationships, cycles } = changes;
    add("Files added", files.added, (row) => file(head.snapshot, row));
    add("Files removed", files.removed, (row) => file(base.snapshot, row));
    add("Possible renames", changes.rename_candidates, (row) => (
      <>
        {file(base.snapshot, row.before)} <ArrowRight aria-label="may now be" />{" "}
        {file(head.snapshot, row.after)}{" "}
        <span className="muted">{row.confidence}</span>
      </>
    ));
    parts.push({
      title: "Size and complexity",
      total: changes.metrics.total,
      body: (
        <>
          <MetricTable
            rows={changes.metrics.items}
            before={(hit) => file(base.snapshot, hit, "Before")}
            after={(hit) => file(head.snapshot, hit, "After")}
          />
          <Rest rows={changes.metrics} />
        </>
      ),
    });
    add("Declarations added", symbols.added, (row) =>
      symbol(head.snapshot, row),
    );
    add("Declarations removed", symbols.removed, (row) =>
      symbol(base.snapshot, row),
    );
    add("Links added", relationships.added, (row) => edge(head.snapshot, row));
    add("Links removed", relationships.removed, (row) =>
      edge(base.snapshot, row),
    );
    add("New import loops", cycles.added, (row) => cycle(head.snapshot, row));
    add("Import loops that are gone", cycles.removed, (row) =>
      cycle(base.snapshot, row),
    );
  }
  const same = parts.filter(({ total }) => !total);
  return (
    <section className="results-of-compare" aria-label="What changed">
      {!changes ? (
        <Caution title="These two cannot be compared.">
          {value.cautions.join(". ")}. Index both commits again with the same
          settings and version.
        </Caution>
      ) : (
        <>
          {value.cautions.map((text) => (
            <Caution key={text} title="Good to know.">
              {text}.
            </Caution>
          ))}
          <h2>What changed</h2>
          {!changes.modules.total ? (
            <p>No indexed file changed between these commits.</p>
          ) : (
            <table className="modules">
              <thead>
                <tr>
                  <th scope="col">Folder</th>
                  {["Added", "Changed", "Removed"].map((name) => (
                    <th key={name} scope="col" className="num">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {changes.modules.items.map((row) => (
                  <tr key={row.module}>
                    <th scope="row">
                      {row.module === "." ? "Top level" : row.module}
                    </th>
                    <td className="num">{count(row.added)}</td>
                    <td className="num">{count(row.modified)}</td>
                    <td className="num">{count(row.removed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Rest rows={changes.modules} />
          {parts
            .filter(({ total }) => total)
            .map(({ title, total, body }) => (
              <details key={title} className="fold">
                <summary>
                  <b>{title}</b> <span className="muted">{count(total)}</span>
                </summary>
                {body}
              </details>
            ))}
          {!!same.length && (
            <p className="muted">
              No change in:{" "}
              {same.map(({ title }) => title.toLowerCase()).join(", ")}.
            </p>
          )}
          <ChangeImpact
            key={base.snapshot + ":" + head.snapshot}
            repo={repo}
            base={base.snapshot}
            head={head.snapshot}
            paths={[
              ...new Set([
                ...changes.metrics.items.map((item) => item.after.path),
                ...changes.files.added.items.map((item) => item.path),
              ]),
            ]}
            selectedPath={selectedPath}
          />
        </>
      )}
      <details className="fold">
        <summary>Coverage and versions of both scans</summary>
        <div className="two">
          <Side name="From" identity={base} />
          <Side name="To" identity={head} />
        </div>
      </details>
    </section>
  );
}

const Rest = ({ rows }: { rows: Limited<unknown> }) =>
  rows.truncated ? (
    <p className="limit">
      Showing {count(rows.items.length)} of {count(rows.total)}.
    </p>
  ) : null;

const signed = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "Unavailable"
    : value > 0
      ? `+${count(value)}`
      : value < 0
        ? `−${count(-value)}`
        : "0";

function MetricTable({
  rows,
  before,
  after,
}: {
  rows: {
    before: FileEvidence;
    after: FileEvidence;
    delta: Record<string, number | null>;
  }[];
  before: (hit: Hit) => ReactNode;
  after: (hit: Hit) => ReactNode;
}) {
  const names = [...new Set(rows.flatMap(({ delta }) => Object.keys(delta)))];
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">File</th>
            {names.map((name) => (
              <th key={name} scope="col" className="num">
                {name[0].toUpperCase() + name.slice(1).replaceAll("_", " ")}
              </th>
            ))}
            <th scope="col">Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.after.path}>
              <th scope="row">
                <Path path={row.after.path} />
              </th>
              {names.map((name) => (
                <td key={name} className="num">
                  {signed(row.delta[name])}
                </td>
              ))}
              <td className="both">
                {before(row.before)} {after(row.after)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Side({ name, identity }: { name: string; identity: Identity }) {
  const { coverage } = identity;
  return (
    <section>
      <h3>
        {name} <code>{identity.revision?.slice(0, 12) ?? "current files"}</code>
      </h3>
      <ul className="plain">
        <li>
          {count(coverage.indexed)} indexed, {count(coverage.failed)} failed,{" "}
          {measured(identity.unresolved)} unresolved
        </li>
        {Object.entries(coverage.languages ?? {}).map(([language, row]) => (
          <li key={language}>
            {language}: {plural(row.files, "file")},{" "}
            {plural(row.syntax_errors, "syntax error")}
          </li>
        ))}
        {Object.entries(coverage.skipped).map(([reason, value]) => (
          <li key={reason}>
            {count(value)} skipped, {reason}
          </li>
        ))}
      </ul>
      <p className="muted">
        {identity.adapters}, {identity.resolver}, {identity.definitions}
      </p>
    </section>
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
  const [picked, setPicked] = useState<{ snapshot: number; path: string }>();
  const result = useRequest<ImpactReport>(
    repo,
    "impact",
    picked ? { ...picked, limits: { depth: 3, results: 12 } } : null,
  );
  const report = result.value;
  return (
    <details className="fold">
      <summary>
        <b>What depends on a changed file</b>
      </summary>
      <form
        className="history-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setPicked({
            snapshot: Number(form.get("side")),
            path: String(form.get("path")).trim(),
          });
        }}
      >
        <label className="field">
          File
          <input
            name="path"
            list="changed-files"
            defaultValue={selectedPath ?? paths[0] ?? ""}
            maxLength={1024}
            pattern=".*\S.*"
            required
          />
        </label>
        <datalist id="changed-files">
          {paths.map((path) => (
            <option key={path} value={path} />
          ))}
        </datalist>
        <label className="field">
          In
          <select name="side" defaultValue={head}>
            <option value={head}>The newer side, #{head}</option>
            <option value={base}>The older side, #{base}</option>
          </select>
        </label>
        <button disabled={result.loading}>Find files that use it</button>
      </form>
      <Status request={result} label="Following links…" />
      {report && (
        <>
          <p>
            <b>
              {report.consumers.length
                ? `${plural(report.consumers.length, "file")} ${report.consumers.length === 1 ? "uses" : "use"} ${fileName(report.target)}.`
                : `No resolved link leads to ${fileName(report.target)}.`}
            </b>{" "}
            <span className="muted">
              Within 3 steps in snapshot #{report.snapshot}, with{" "}
              {count(report.unresolved)} unresolved references.
            </span>
          </p>
          {report.truncated && (
            <p className="limit">
              There may be more. This stops at 3 steps and 12 files.
            </p>
          )}
          {report.consumers.map((row) => (
            <details key={row.path}>
              <summary>
                <Path path={row.path} />{" "}
                <span className="muted">
                  {row.distance === 1 ? "directly" : `${row.distance} steps`}
                </span>
              </summary>
              <EdgePath
                repo={repo}
                snapshot={report.snapshot}
                edges={row.evidence}
              />
            </details>
          ))}
        </>
      )}
    </details>
  );
}
