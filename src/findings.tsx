import { useState } from "react";
import { api, count, plural, useKept, type Context, type Site } from "./core";
import { Evidence } from "./source";
import { useView, type StructureReport } from "./structure";
import { Known, Path, Problem, Title } from "./ui";
import "./findings.css";

export type Finding = {
  locations: { source: number; span: Site["span"]; path: string }[];
  id: string;
  scope: string;
  rule: string;
  severity: string;
  status: string;
  summary: string;
  recommendation: string;
  suppression: string | null;
  length: number;
  evidence: { site: Site; path: string; target?: string }[];
};

const groups = [
  {
    rule: "imports.cycle.v1",
    name: "Import loops",
    text: "Files that import each other in a circle. A change in one can come back around to itself.",
  },
  {
    rule: "rust.shingles.v1",
    name: "Similar Rust code",
    text: "Files with much of the same code. This is a guess from the text, so compare them before you act.",
  },
  {
    rule: "rust.unresolved.v1",
    name: "Unresolved in Rust",
    text: "Uses that the scan could not follow. Many point outside the project. This is a limit of the scan, not a fault in your code.",
  },
  {
    rule: "syntax.unresolved.v1",
    name: "Unresolved in other languages",
    text: "Python, JavaScript and TypeScript are read for syntax only, so their uses are listed but not followed.",
  },
];
const limits = 2;
const start = {
  page: 0,
  severity: "",
  status: "",
  scope: "",
  include_hidden: false,
  sort: "",
  finding: "",
  offset: 0,
};

export function Findings(ctx: Context) {
  const [chosen, setRule] = useKept<string | undefined>(
    "findings-rule:" + ctx.repo,
    undefined,
  );
  const [filter, setFilter] = useKept("findings:" + ctx.repo, start);
  const [message, warn] = useState("");
  const shared = {
    severity: filter.severity,
    status: filter.status,
    scope: filter.scope,
    include_hidden: filter.include_hidden,
  };
  const totals = [
    useView<StructureReport>(ctx, { ...shared, rule: groups[0].rule }),
    useView<StructureReport>(ctx, { ...shared, rule: groups[1].rule }),
    useView<StructureReport>(ctx, { ...shared, rule: groups[2].rule }),
    useView<StructureReport>(ctx, { ...shared, rule: groups[3].rule }),
  ];
  const found = totals.findIndex(({ result }) => !!result?.count);
  const at = chosen
    ? groups.findIndex(({ rule }) => rule === chosen)
    : found > 0 && found < limits
      ? found
      : 0;
  const group = groups[at];
  const { result, error, reload } = useView<StructureReport>(ctx, {
    ...filter,
    rule: group.rule,
  });
  const change = (next: Partial<typeof start>) =>
    setFilter((old) => ({ ...old, page: 0, finding: "", offset: 0, ...next }));
  const active = [
    filter.scope,
    filter.severity,
    filter.status,
    filter.include_hidden,
  ].filter(Boolean).length;
  async function suppress(finding: Finding, reason: string | null) {
    try {
      await api(ctx.repo, "suppress", {
        snapshot: ctx.snapshot,
        id: finding.id,
        scope: finding.scope,
        reason,
      });
      warn("");
      change({ page: filter.page });
      reload();
      totals.forEach((total) => total.reload());
    } catch (e) {
      warn(String(e));
    }
  }
  const pages = result ? Math.ceil(result.count / 10) : 0;
  const tab = (i: number) => (
    <button
      key={groups[i].rule}
      className="quiet"
      aria-pressed={i === at}
      onClick={() => {
        setRule(groups[i].rule);
        change({});
      }}
    >
      <span>{groups[i].name}</span>
      <span className="end">
        {totals[i].result
          ? count(totals[i].result!.count)
          : totals[i].error
            ? "Unavailable"
            : "…"}
      </span>
    </button>
  );
  return (
    <div className="findings">
      <nav className="finding-groups" aria-label="Kinds of findings">
        <Title>Findings</Title>
        <h2>Worth a look</h2>
        {groups.map((_, i) => i < limits && tab(i))}
        <h2>Limits of the scan</h2>
        {groups.map((_, i) => i >= limits && tab(i))}
      </nav>
      <section className="finding-list" aria-label={group.name}>
        <h2>{group.name}</h2>
        <p className="muted">{group.text}</p>
        <div className="row">
          <input
            type="search"
            placeholder="Path or text"
            aria-label="Only findings that contain"
            maxLength={128}
            value={filter.scope}
            onChange={(e) => change({ scope: e.target.value })}
          />
          <select
            aria-label="Severity"
            value={filter.severity}
            onChange={(e) => change({ severity: e.target.value })}
          >
            <option value="">Any severity</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
            <option value="informational">For information</option>
          </select>
          <select
            aria-label="How it is known"
            value={filter.status}
            onChange={(e) => change({ status: e.target.value })}
          >
            <option value="">Known in any way</option>
            <option value="derived">Derived</option>
            <option value="inferred">Inferred</option>
            <option value="unresolved">Unresolved</option>
          </select>
          <select
            aria-label="Order"
            value={filter.sort}
            onChange={(e) => change({ sort: e.target.value })}
          >
            <option value="">Usual order</option>
            <option value="scope">By path</option>
            <option value="severity">By severity</option>
          </select>
          <label className="row">
            <input
              type="checkbox"
              checked={filter.include_hidden}
              onChange={(e) => change({ include_hidden: e.target.checked })}
            />
            Show hidden ones
          </label>
        </div>
        {(error || message) && (
          <Problem error={error || message}>
            <button
              onClick={() => {
                warn("");
                reload();
              }}
            >
              Try again
            </button>
          </Problem>
        )}
        {!result && !error && (
          <p role="status" className="muted">
            Loading findings…
          </p>
        )}
        {result && (
          <>
            {!result.similarity_available && at === 1 && (
              <p className="limit">
                Rescan the project to check for similar Rust code.
              </p>
            )}
            {!result.count ? (
              <div className="none">
                <strong>
                  {active ? "Nothing matches the filters" : "None found"}
                </strong>
                <p className="muted">
                  {active
                    ? "Change or clear them to see more."
                    : at < limits
                      ? "This only covers the files and links that the scan could read."
                      : "Every use of this kind was resolved."}
                </p>
                {!!active && (
                  <button onClick={() => setFilter(start)}>
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <ul className="finding-rows">
                {result.findings.map((finding) => (
                  <Row
                    key={finding.id}
                    ctx={ctx}
                    finding={finding}
                    offset={filter.finding === finding.id ? filter.offset : 0}
                    next={(offset) =>
                      change({
                        page: filter.page,
                        finding: finding.id,
                        offset,
                      })
                    }
                    suppress={(reason) => suppress(finding, reason)}
                  />
                ))}
              </ul>
            )}
            {(pages > 1 || filter.page > 0) && (
              <div className="row">
                <button
                  disabled={!filter.page}
                  onClick={() => change({ page: filter.page - 1 })}
                >
                  Previous
                </button>
                <span className="muted" role="status">
                  Page {count(filter.page + 1)} of {count(pages)}
                </span>
                <button
                  disabled={filter.page + 1 >= pages}
                  onClick={() => change({ page: filter.page + 1 })}
                >
                  Next
                </button>
              </div>
            )}
            <details className="fold">
              <summary>How this is measured</summary>
              <p className="muted">
                {count(result.unresolved)} of {count(result.total)} uses in this
                scan are unresolved. Rule {group.rule}. {result.definitions}.{" "}
                {result.projection}. {result.limitations}
              </p>
            </details>
          </>
        )}
      </section>
    </div>
  );
}

const known = {
  derived: "derived",
  inferred: "inferred",
  unresolved: "unresolved",
} as const;

function Row({
  ctx,
  finding,
  offset,
  next,
  suppress,
}: {
  ctx: Context;
  finding: Finding;
  offset: number;
  next: (offset: number) => void;
  suppress: (reason: string | null) => void;
}) {
  const as = known[finding.status as keyof typeof known] ?? "derived";
  return (
    <li>
      <h3>
        {finding.summary[0]?.toUpperCase() + finding.summary.slice(1)}{" "}
        <Known as={as} />
        <span className="muted">Severity: {finding.severity}</span>
      </h3>
      {!(
        finding.evidence.length === 1 &&
        finding.evidence[0].path === finding.scope
      ) && (
        <p>
          <Path path={finding.scope} />
        </p>
      )}
      <p>{finding.recommendation}</p>
      {finding.locations.map((location) => (
        <p key={location.source}>
          <Evidence
            ctx={ctx}
            site={{
              ...location,
              name: location.path,
              kind: "Similar code",
              rule: finding.rule,
              status: finding.status,
            }}
            path={location.path}
          />{" "}
          <span className="muted">
            bytes [{location.span.start}, {location.span.end})
          </span>
        </p>
      ))}
      {finding.evidence.map(({ site, path, target }) => (
        <p key={site.id}>
          <Evidence ctx={ctx} site={site} path={path} />{" "}
          <span className="muted">
            {site.kind.toLowerCase()} <code>{site.name}</code>
            {target ? ` in ${target}` : ""}
            {site.reason !== finding.summary && `, ${site.reason}`}
          </span>
        </p>
      ))}
      {finding.length > 10 && (
        <button
          onClick={() => next(offset + 10 >= finding.length ? 0 : offset + 10)}
        >
          {offset + 10 >= finding.length ? "Back to the first" : "Next"} places,{" "}
          {plural(finding.length, "place")} in all
        </button>
      )}
      {finding.suppression ? (
        <p>
          Hidden because: {finding.suppression}{" "}
          <button onClick={() => suppress(null)}>Show again</button>
        </p>
      ) : (
        <details>
          <summary className="muted">Hide this finding</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              suppress(String(new FormData(e.currentTarget).get("reason")));
            }}
          >
            <label className="field">
              Why it can be hidden
              <input name="reason" required pattern=".*\S.*" maxLength={128} />
            </label>
            <p className="muted">
              Only this one is hidden, and it comes back if its evidence
              changes.
            </p>
            <button>Hide</button>
          </form>
        </details>
      )}
    </li>
  );
}
