import { useEffect, useState, type ReactNode } from "react";
import {
  api,
  count,
  fileName,
  plural,
  useKept,
  useRequest,
  type Hit,
  type Site,
} from "./core";
import {
  Associations,
  EdgePath,
  type Consumer,
  type History,
  type Identity,
  type ImpactReport,
} from "./evolution";
import { SourceButton } from "./source";
import { Incomplete, Known, Path, Problem, Status } from "./ui";

type Reference = { category: string; path: string; target: string; site: Site };
const verb: Record<string, string> = {
  Calls: "calls",
  Imports: "imports",
  Macro: "expands",
};
const doing = (site: Site) => verb[site.kind] ?? site.kind.toLowerCase();

/** One place that uses the selection. Opens the exact source. */
export function SiteRow({
  ctx,
  path,
  site,
  children,
}: {
  ctx: { repo: string; snapshot: number };
  path: string;
  site: Site;
  children: ReactNode;
}) {
  return (
    <SourceButton
      className="quiet site-row"
      ctx={ctx}
      hit={{ file: site.source, path, reference: site }}
      note={`${site.kind}, ${site.status}, ${site.reason}, rule ${site.rule}`}
      label={
        <>
          <Path path={path} />
          <span className="site-line">line {site.span.line}</span>
          <span className="site-how">{children}</span>
        </>
      }
    />
  );
}

/** Uses of exactly this declaration, compared by its position in the scan. */
function References({
  ctx,
  hit,
}: {
  ctx: { repo: string; snapshot: number };
  hit: Hit;
}) {
  const symbol = hit.symbol!;
  const { repo, snapshot } = ctx;
  const [state, setState] = useState<{
    rows: Reference[];
    next: number | null;
    error?: string;
  }>();
  const [page, setPage] = useState(0);
  useEffect(() => {
    let active = true;
    api<Reference[]>(repo, "workspace_search", {
      snapshot,
      filter: {
        query: symbol.name,
        page,
        mode: "references",
        path: "",
        kind: "",
        language: "",
      },
    }).then(
      (rows) => {
        if (!active) return;
        const mine = rows
          .slice(0, 25)
          .filter(({ site }) =>
            site.candidates.some(
              ({ file, span }) =>
                file === hit.file && span.start === symbol.span.start,
            ),
          );
        setState((old) => ({
          rows: page ? [...(old?.rows ?? []), ...mine] : mine,
          next: rows.length > 25 ? page + 1 : null,
        }));
      },
      (reason) =>
        active &&
        setState((old) => ({
          rows: old?.rows ?? [],
          next: null,
          error: String(reason),
        })),
    );
    return () => {
      active = false;
    };
  }, [repo, snapshot, hit.file, symbol.name, symbol.span.start, page]);
  return (
    <section>
      <h3>
        References to <code>{symbol.name}</code>{" "}
        {state && (
          <span className="muted">
            {count(state.rows.length)}
            {state.next !== null && " so far"}
          </span>
        )}
      </h3>
      {!state ? (
        <p role="status" className="muted">
          Finding references…
        </p>
      ) : state.error ? (
        <Problem error={state.error} />
      ) : (
        !state.rows.length &&
        state.next === null && (
          <p className="muted">No resolved reference in this scan.</p>
        )
      )}
      {state?.rows.map(({ path, site }) => (
        <SiteRow key={site.id} ctx={ctx} path={path} site={site}>
          {doing(site)} it
          {site.owner && (
            <>
              {" "}
              in <code>{site.owner}</code>
            </>
          )}
        </SiteRow>
      ))}
      {state && state.next !== null && (
        <button onClick={() => setPage(state.next!)}>Look for more</button>
      )}
    </section>
  );
}

function Direct({
  ctx,
  row,
}: {
  ctx: { repo: string; snapshot: number };
  row: Consumer;
}) {
  const site = row.evidence[0]?.site;
  if (!site) return null;
  return (
    <SiteRow ctx={ctx} path={row.path} site={site}>
      {doing(site)} <code>{site.name.split("::").at(-1)}</code>
    </SiteRow>
  );
}

const defaults = { snapshot: "", depth: "4", results: "50" };

/** Everything that would be affected by changing the selected file. */
export function Dependents({
  repo,
  worktree,
  hit,
  reloadKey,
}: {
  repo: string;
  worktree: number;
  hit: Hit;
  reloadKey?: number;
}) {
  const [options, setOptions] = useKept("trace:" + repo, defaults);
  const [custom, setCustom] = useState<{ for: string; path: string }>();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const path = custom?.for === hit.path ? custom.path : hit.path;
  const saved = useRequest<Identity[]>(
    repo,
    "historical_snapshots",
    {},
    reloadKey,
  );
  const known =
    !options.snapshot ||
    options.snapshot === String(worktree) ||
    !saved.value ||
    saved.value.some((row) => String(row.snapshot) === options.snapshot);
  const snapshot = known && options.snapshot ? +options.snapshot : worktree;
  const result = useRequest<ImpactReport>(repo, "impact", {
    snapshot,
    path,
    limits: { depth: +options.depth, results: +options.results },
  });
  const data = result.value;
  const ctx = { repo, snapshot };
  const history = useRequest<History | null>(
    repo,
    "history",
    data && open.history
      ? {
          revision: data.revision ?? "HEAD",
          commits: 30,
          focus: data.target,
          results: 20,
        }
      : null,
  );
  const prediction = useRequest<Prediction>(
    repo,
    "predict",
    data && open.model
      ? { snapshot: data.snapshot, path: data.target, limit: 20 }
      : null,
  );
  const direct = data?.consumers.filter((row) => row.distance === 1) ?? [];
  const through = data?.consumers.filter((row) => row.distance > 1) ?? [];
  const more = data?.truncated ? "+" : "";
  const changed =
    snapshot !== worktree ||
    path !== hit.path ||
    options.depth !== defaults.depth ||
    options.results !== defaults.results;
  const rust = /\.rs$/i.test(path);
  return (
    <section className="dependents" aria-labelledby="dependents-title">
      <h2 id="dependents-title">What depends on this</h2>
      <p>
        <Known as="observed">Resolved from source</Known>
      </p>
      {data && (
        <Incomplete
          unresolved={data.unresolved}
          total={data.resolved + data.unresolved}
        />
      )}
      {hit.symbol && snapshot === worktree && path === hit.path && (
        <References
          key={`${hit.file}:${hit.symbol.span.start}`}
          ctx={ctx}
          hit={hit}
        />
      )}
      <section>
        <h3>
          Files that use {fileName(path)}{" "}
          {data && (
            <span className="muted">
              {count(data.consumers.length)}
              {more}
            </span>
          )}
        </h3>
        {snapshot !== worktree && data && (
          <p className="limit">
            In commit <code>{data.revision?.slice(0, 10)}</code>, not in the
            source on the left.
          </p>
        )}
        <Status request={result} label="Tracing what uses it…" />
        {data && !data.consumers.length && (
          <p className="muted">
            {rust
              ? "No resolved use found in this scan."
              : "Uses are only resolved for Rust. Other languages are read for syntax, so nothing can be listed here."}
          </p>
        )}
        {!!direct.length && (
          <>
            <h4>
              Directly {count(direct.length)}
              {more}
            </h4>
            {direct.map((row) => (
              <Direct key={row.path} ctx={ctx} row={row} />
            ))}
          </>
        )}
        {!!through.length && (
          <>
            <h4>
              Through another file {count(through.length)}
              {more}
            </h4>
            {through.map((row) => (
              <details key={row.path}>
                <summary>
                  <Path path={row.path} />{" "}
                  <span className="muted">
                    {plural(row.distance, "step")} away
                  </span>
                </summary>
                <EdgePath {...ctx} edges={row.evidence} />
              </details>
            ))}
          </>
        )}
        {(data?.truncated || data?.coverage.truncated) && (
          <p className="limit">
            {data.truncated
              ? "The list reached a limit. Raise the limits under Trace options."
              : "The scan reached a limit, so files may be missing."}
          </p>
        )}
      </section>
      <details className="fold">
        <summary>
          Trace options {changed && <span className="limit">changed</span>}
        </summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setOptions({
              snapshot: String(form.get("snapshot")),
              depth: String(form.get("depth")),
              results: String(form.get("results")),
            });
            setCustom({
              for: hit.path,
              path: String(form.get("path")).trim(),
            });
          }}
          key={JSON.stringify([hit.path, options, path, saved.value?.length])}
        >
          <Status request={saved} label="Loading indexed revisions…" />
          <label className="field">
            Snapshot
            <select name="snapshot" defaultValue={String(snapshot)}>
              <option value={worktree}>Current files, #{worktree}</option>
              {saved.value?.map((row) => (
                <option value={row.snapshot} key={row.snapshot}>
                  Commit {row.revision?.slice(0, 10)}, #{row.snapshot}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            File path
            <input name="path" defaultValue={path} required maxLength={4096} />
          </label>
          <div className="row">
            <label className="field">
              Steps, 1 to 12
              <input
                name="depth"
                type="number"
                min={1}
                max={12}
                required
                defaultValue={options.depth}
              />
            </label>
            <label className="field">
              Files, 1 to 200
              <input
                name="results"
                type="number"
                min={1}
                max={200}
                required
                defaultValue={options.results}
              />
            </label>
          </div>
          <div className="row">
            <button type="submit">Trace</button>
            {changed && (
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  setOptions(defaults);
                  setCustom(undefined);
                }}
              >
                Use the defaults
              </button>
            )}
          </div>
        </form>
        {data && (
          <p className="muted">
            {data.limitations} {count(data.coverage.indexed)} files indexed,{" "}
            {count(data.coverage.failed)} failed.
          </p>
        )}
      </details>
      <details
        className="fold"
        onToggle={(e) => {
          const { open } = e.currentTarget;
          setOpen((old) => ({ ...old, history: open }));
        }}
      >
        <summary>Files changed in the same commits</summary>
        <p className="muted">
          From local Git history. Changing together does not mean that one file
          uses the other.
        </p>
        <Status request={history} label="Reading local history…" />
        {history.value === null && <p>No local Git commits are available.</p>}
        {history.value && <Associations history={history.value} />}
      </details>
      <details
        className="fold"
        onToggle={(e) => {
          const { open } = e.currentTarget;
          setOpen((old) => ({ ...old, model: open }));
        }}
      >
        <summary>
          Guess the next change <Known as="predicted">Experimental</Known>
        </summary>
        <Status request={prediction} label="Checking the model…" />
        {prediction.value && (
          <PredictionResults repo={repo} value={prediction.value} />
        )}
      </details>
    </section>
  );
}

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

function PredictionResults({
  repo,
  value,
}: {
  repo: string;
  value: Prediction;
}) {
  if ("reason" in value) return <p className="muted">{value.reason}.</p>;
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
            <Path path={candidate.path} />
            <span>
              {value.model
                ? `Ranking score ${candidate.score.toFixed(3)}`
                : `Prior changes ${candidate.score}`}
            </span>
          </summary>
          <div className="metric-changes">
            {Object.entries(candidate.features).map(([name, feature]) => (
              <span key={name}>
                {name.replaceAll("_", " ")} {feature ?? "Unavailable"}
              </span>
            ))}
          </div>
          <SourceButton
            ctx={{ repo, snapshot: value.snapshot }}
            hit={candidate}
            label="Show source"
          />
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
