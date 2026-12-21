import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, Source, type Hit } from "./main";
import { ArrowLeft, ArrowRight, FileCode2, X } from "lucide-react";
import { recordTiming, type GraphMode } from "./telemetry";
import "./structure.css";
export type Context = { repo: string; snapshot: number };
export type Site = {
  id: number;
  source: number;
  target: number | null;
  kind: string;
  name: string;
  status: string;
  rule: string;
  reason: string;
  span: NonNullable<Hit["symbol"]>["span"];
  candidates: { file: number; symbol: string; span: Site["span"] }[];
};
type Finding = {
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
type Report = {
  total: number;
  cycles: number;
  similarity_available: boolean;
  unresolved: number;
  definitions: string;
  projection: string;
  limitations: string;
  findings: Finding[];
  count: number;
};
export function useView<T>(
  { repo, snapshot }: Context,
  filter: object,
  graphMode?: GraphMode,
) {
  const [version, refresh] = useState(0);
  const key = JSON.stringify(filter);
  const request = JSON.stringify([repo, snapshot, key, version]);
  const [answer, set] = useState<{
    request: string;
    result?: T;
    error?: string;
  }>();
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const start = performance.now();
      const timed = (outcome: "Completed" | "Failed", result?: T) => {
        if (!graphMode) return;
        const graph = result as
          { nodes?: unknown[]; edges?: unknown[] } | undefined;
        recordTiming(
          { repo, snapshot },
          {
            mode: graphMode,
            stage: "Graph load",
            elapsedMs: performance.now() - start,
            outcome,
            files: graph?.nodes?.length,
            links: graph?.edges?.length,
          },
        );
      };
      void api<T>(repo, "structure", { snapshot, filter: JSON.parse(key) })
        .then((v) => {
          if (!active) return;
          timed("Completed", v);
          set({ request, result: v });
        })
        .catch((e) => {
          if (!active) return;
          timed("Failed");
          set({ request, error: String(e) });
        });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [repo, snapshot, key, request, graphMode]);
  return {
    result: answer?.request === request ? answer.result : undefined,
    error: answer?.request === request ? answer.error : undefined,
    reload: () => refresh((v) => v + 1),
  };
}
export function Summary(props: Context) {
  const { result: r, error } = useView<Report>(props, {});
  return (
    <p>
      {error ||
        (r ? (
          <>
            {r.cycles} import {r.cycles === 1 ? "cycle" : "cycles"} ·{" "}
            {r.unresolved} unresolved of {r.total} sites · Review in Analysis
          </>
        ) : (
          "Loading structure…"
        ))}
    </p>
  );
}
export function Evidence({
  site,
  path,
  ctx,
  label,
}: {
  site: Pick<Site, "source" | "name" | "kind" | "rule" | "status"> & {
    span?: Site["span"];
  };
  path: string;
  ctx: Context;
  label?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const [hit, select] = useState<Hit>();
  useLayoutEffect(() => {
    if (hit && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      dismiss.current?.focus();
    }
  }, [hit]);
  return (
    <>
      <button
        ref={trigger}
        onClick={() => {
          select({
            file: site.source,
            path,
            symbol: site.span && {
              name: site.name,
              qualified: site.name,
              kind: site.kind,
              span: site.span,
            },
          });
        }}
      >
        <FileCode2 />
        {label ?? path}
        {site.span && ` · L${site.span.line}`}
      </button>
      <dialog
        aria-label="Source evidence"
        ref={dialog}
        onClose={() => {
          select(undefined);
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        {hit && (
          <div className="viewer">
            <div className="path">
              <strong>
                {path} · {site.rule} · {site.status}
                {site.span && ` · ${site.span.line}:${site.span.column}`}
              </strong>
              <button
                ref={dismiss}
                aria-label="Close evidence"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </div>
            <Source {...ctx} hit={hit} />
          </div>
        )}
      </dialog>
    </>
  );
}
export function Choice({
  title,
  value,
  options,
  onChange,
}: {
  title: string;
  value: string;
  options: string[];
  onChange: (s: string) => void;
}) {
  return (
    <select
      aria-label={title}
      title={title}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((s) => (
        <option key={s} value={s}>
          {s || title}
        </option>
      ))}
    </select>
  );
}
export function Findings(ctx: Context) {
  const [filter, set] = useState({
    page: 0,
    rule: "",
    severity: "",
    status: "",
    scope: "",
    include_hidden: false,
    sort: "",
    finding: "",
    offset: 0,
  });
  const { result: r, error, reload } = useView<Report>(ctx, filter);
  const [message, warn] = useState("");
  const change = (v: Partial<typeof filter>) =>
    set({ ...filter, page: 0, finding: "", offset: 0, ...v });
  async function suppress(f: Finding, reason: string | null) {
    try {
      await api(ctx.repo, "suppress", {
        snapshot: ctx.snapshot,
        id: f.id,
        scope: f.scope,
        reason,
      });
      warn("");
      change({});
      reload();
    } catch (e) {
      warn(String(e));
    }
  }
  return (
    <section className="scroll analysis">
      <small>Structural evidence</small>
      <h1>Analysis</h1>
      <div className="tools">
        <input
          type="search"
          placeholder="Path or finding"
          aria-label="Path or finding"
          maxLength={128}
          value={filter.scope}
          onChange={(e) => change({ scope: e.target.value })}
        />
        <Choice
          title="All rules"
          options={[
            "",
            "imports.cycle.v1",
            "rust.shingles.v1",
            "rust.unresolved.v1",
            "syntax.unresolved.v1",
          ]}
          value={filter.rule}
          onChange={(rule) => change({ rule })}
        />
        <Choice
          title="All severities"
          options={["", "medium", "low", "informational"]}
          value={filter.severity}
          onChange={(severity) => change({ severity })}
        />
        <Choice
          title="All certainty"
          options={["", "derived", "inferred", "unresolved"]}
          value={filter.status}
          onChange={(status) => change({ status })}
        />
        <Choice
          title="Cycles first"
          options={["", "scope", "severity"]}
          value={filter.sort}
          onChange={(sort) => change({ sort })}
        />
        <label>
          <input
            type="checkbox"
            checked={filter.include_hidden}
            onChange={(e) => change({ include_hidden: e.target.checked })}
          />
          Include suppressed
        </label>
      </div>
      {(error || message) && <p role="alert">{error || message}</p>}
      {r ? (
        <>
          <p>
            {r.count} {r.count === 1 ? "finding" : "findings"} · {r.unresolved}{" "}
            unresolved of {r.total} sites
          </p>
          <details>
            <summary>Metric definitions and coverage</summary>
            <p>
              {r.definitions}. {r.projection}. {r.limitations}
            </p>
          </details>
          {!r.similarity_available && (
            <p>Rescan to enable Rust similarity checks.</p>
          )}
          {!r.count && (
            <p>No matching findings. Review filters and scan coverage.</p>
          )}
          {r.findings.map((f) => (
            <article key={f.id}>
              <small>
                {f.severity} · {f.status} · {f.rule}
              </small>
              <h2>{f.summary}</h2>
              <p>
                {f.scope} · {f.recommendation}
              </p>
              {f.locations.map((location) => (
                <div key={location.source} className="tools">
                  <Evidence
                    ctx={ctx}
                    site={{
                      ...location,
                      name: location.path,
                      kind: "Similarity candidate",
                      rule: f.rule,
                      status: f.status,
                    }}
                    path={location.path}
                  />
                  <span>
                    Bytes [{location.span.start}, {location.span.end})
                  </span>
                </div>
              ))}
              {f.evidence.map(({ site, path, target }) => (
                <div className="tools" key={site.id}>
                  <Evidence ctx={ctx} site={site} path={path} />
                  <span>
                    {site.kind} → {target ?? "unresolved"} · {site.reason} ·{" "}
                    {site.rule}
                  </span>
                </div>
              ))}
              {f.length > 10 && (
                <button
                  onClick={() =>
                    change({
                      page: filter.page,
                      finding: f.id,
                      offset:
                        f.id !== filter.finding
                          ? 10
                          : filter.offset + 10 >= f.length
                            ? 0
                            : filter.offset + 10,
                    })
                  }
                >
                  Next evidence group · {f.length} sites
                </button>
              )}
              {f.suppression ? (
                <div className="tools">
                  <span>Suppressed · {f.suppression}</span>
                  <button onClick={() => suppress(f, null)}>Restore</button>
                </div>
              ) : (
                <details>
                  <summary>Suppress finding</summary>
                  <form
                    className="tools"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void suppress(
                        f,
                        String(new FormData(e.currentTarget).get("reason")),
                      );
                    }}
                  >
                    <label>
                      <input type="checkbox" required />
                      This finding · {f.scope} · until evidence changes
                    </label>
                    <input
                      name="reason"
                      aria-label="Reason"
                      placeholder="Reason"
                      required
                      pattern=".*\S.*"
                      maxLength={128}
                    />
                    <button>Suppress</button>
                  </form>
                </details>
              )}
            </article>
          ))}
          <div className="pager">
            <button
              disabled={!filter.page}
              onClick={() => change({ page: filter.page - 1 })}
            >
              <ArrowLeft />
              Previous
            </button>
            Page {filter.page + 1}
            <button
              disabled={(filter.page + 1) * 10 >= r.count}
              onClick={() => change({ page: filter.page + 1 })}
            >
              Next
              <ArrowRight />
            </button>
          </div>
        </>
      ) : (
        !error && "Loading findings…"
      )}
    </section>
  );
}
