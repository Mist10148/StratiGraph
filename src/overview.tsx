import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FileSearch, TriangleAlert } from "lucide-react";
import { BarCell, StackedBar } from "./charts";
import {
  api,
  count,
  fileName,
  measured,
  percent,
  plural,
  useRequest,
  type Context,
  type Hit,
  type Project,
  type Site,
} from "./core";
import { GraphPerformance } from "./diagnostics";
import type { ImpactReport } from "./evolution";
import type { Dashboard } from "./metrics";
import { useView, type StructureReport } from "./structure";
import { Caution, Path, Problem, Title } from "./ui";
import "./overview.css";

const reasons: Record<string, string> = {
  unsupported: "File type is not supported",
  ignored: "Ignored by the project or your settings",
  oversized: "Larger than the file limit in Settings",
  "file count limit": "Over the limit for the number of files",
  "byte budget": "Over the limit for the total size",
  "entry limit": "Over the limit for the number of entries",
  "depth limit": "Too many nested folders",
  unreadable: "Could not be read",
  "unreadable or changed": "Could not be read, or changed during the scan",
  link: "A link to another place",
  binary: "Not a text file",
  "invalid UTF-8": "Not saved as UTF-8 text",
  "invalid path": "The name cannot be read",
};
const list = new Intl.ListFormat("en-US");

export function Overview({
  p,
  disabled,
  explore,
  read,
  rescan,
  findings,
  history,
}: {
  p: Project;
  disabled: boolean;
  explore: () => void;
  read: (hit: Hit) => void;
  rescan: () => void;
  findings: () => void;
  history: () => void;
}) {
  const scan = p.snapshot!;
  const report = scan.report;
  const ctx = { repo: p.repo, snapshot: scan.id };
  const skipped = Object.entries(report.skipped).sort((a, b) => b[1] - a[1]);
  const left = skipped.reduce((sum, [, value]) => sum + value, 0);
  const languages = Object.entries(report.languages ?? {});
  const refresh = report.refresh;
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <Title>{p.remote?.label ?? fileName(p.root)}</Title>
          <p>
            {plural(report.indexed, "file")} read, with{" "}
            {plural(report.symbols, "declaration")}.{" "}
            {left
              ? `${plural(left, "entry", "entries")} skipped, for reasons listed below.`
              : "Nothing was skipped."}{" "}
            {report.failed ? (
              <b className="failed-count">
                <TriangleAlert aria-hidden="true" />{" "}
                {plural(report.failed, "file")} failed.
              </b>
            ) : (
              "None failed."
            )}
          </p>
        </div>
        {report.indexed > 0 && (
          <button className="primary" onClick={explore}>
            <FileSearch aria-hidden="true" /> Explore source
          </button>
        )}
      </header>
      {JSON.stringify(scan.config) !== JSON.stringify(p.config) && (
        <div className="row changed-settings" role="status">
          <Caution title="The scan settings changed.">
            These results still use the old ones.
          </Caution>
          <button disabled={disabled} onClick={rescan}>
            Rescan
          </button>
        </div>
      )}
      {!report.indexed && (
        <Caution title="No source files were found.">
          StratiGraph reads Rust, Python, JavaScript and TypeScript. Check the
          folder, and the names left out in Settings.
        </Caution>
      )}
      {report.truncated && (
        <Caution title="The scan reached a limit.">
          Some files are missing from every result. Raise the limits in
          Settings.
        </Caution>
      )}
      <div className="two">
        <div>
          <MostUsed ctx={ctx} read={read} />
          <Completeness ctx={ctx} findings={findings} />
        </div>
        <div>
          <section>
            <h2>Files by language</h2>
            <StackedBar
              unit="files"
              items={languages.map(([label, { files }]) => ({
                label,
                value: files,
              }))}
            />
          </section>
          <Change ctx={ctx} history={p.remote ? undefined : history} />
          <section>
            <h2>What was scanned</h2>
            <table>
              <tbody>
                <Line name="Indexed">{count(report.indexed)}</Line>
                <Line name="Failed">{count(report.failed)}</Line>
                {skipped.map(([reason, value]) => (
                  <Line
                    key={reason}
                    name={`Skipped: ${reasons[reason] ?? reason}`}
                  >
                    {count(value)}
                  </Line>
                ))}
                <Line name="All entries found">{count(report.discovered)}</Line>
              </tbody>
            </table>
            {refresh && (
              <p className="muted">
                {refresh.fallback
                  ? `Every file was read again: ${refresh.fallback}.`
                  : `The last refresh reused ${plural(refresh.reused, "file")}.`}{" "}
                {refresh.added || refresh.modified || refresh.removed
                  ? `Since the scan before: ${list.format([
                      `${count(refresh.added)} added`,
                      `${count(refresh.modified)} changed`,
                      `${count(refresh.removed)} removed`,
                    ])}.`
                  : "Nothing had changed since the scan before."}{" "}
                {!!refresh.rename_candidates &&
                  `${plural(refresh.rename_candidates, "file")} may have been renamed.`}
              </p>
            )}
          </section>
        </div>
      </div>
      {!!report.diagnostics.length && (
        <details className="fold" open={report.failed > 0}>
          <summary>
            Messages from the scan{" "}
            <span className="muted">{count(report.diagnostics.length)}</span>
          </summary>
          <ul className="plain">
            {report.diagnostics.map((message, i) => (
              <li key={i}>{message}</li>
            ))}
          </ul>
        </details>
      )}
      <details className="fold">
        <summary>Coverage by language</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Language</th>
                {[
                  "Files",
                  "Declarations",
                  "Syntax errors",
                  "Uses not supported",
                  "Failed",
                ].map((name) => (
                  <th scope="col" className="num" key={name}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {languages.map(([name, row]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  {[
                    row.files,
                    row.symbols,
                    row.syntax_errors,
                    row.unsupported_sites,
                    row.failed,
                  ].map((value, i) => (
                    <td className="num" key={i}>
                      {count(value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          Scanned in {count(report.elapsed_ms)} ms with {scan.grammar}.
        </p>
      </details>
      <Diagnostics ctx={ctx} />
    </div>
  );
}

function Diagnostics({ ctx }: { ctx: Context }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Diagnostics: how fast the map is</summary>
      {open && <GraphPerformance {...ctx} />}
    </details>
  );
}

const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <tr>
    <th scope="row">{name}</th>
    <td className="num">{children}</td>
  </tr>
);

type Used = {
  file: number;
  path: string;
  direct: number;
  all: number;
  more: boolean;
};
/** Ranks by direct use first, then asks the engine for the full reach. */
function useMostUsed(ctx: Context) {
  const { repo, snapshot } = ctx;
  const map = useView<{
    nodes: { id: number; path: string }[];
    edges: Site[];
    filtered_files: number;
  }>(ctx, {
    overview: true,
    nodes: 80,
    edges: 150,
    depth: 1,
    kind: null,
    direction: "both",
    package: "",
    path: "",
  });
  const data = map.result;
  const top = useMemo(() => {
    if (!data) return undefined;
    const users = new Map<number, Set<number>>();
    for (const { source, target } of data.edges)
      if (target !== null && target !== source)
        users.set(target, (users.get(target) ?? new Set()).add(source));
    return data.nodes
      .filter(({ id }) => users.has(id))
      .sort(
        (a, b) =>
          users.get(b.id)!.size - users.get(a.id)!.size ||
          a.path.localeCompare(b.path),
      )
      .slice(0, 8);
  }, [data]);
  const [answer, setAnswer] = useState<{
    top: typeof top;
    rows?: Used[];
    error?: string;
  }>();
  useEffect(() => {
    if (!top) return;
    let active = true;
    Promise.all(
      top.map(({ id, path }) =>
        api<ImpactReport>(repo, "impact", {
          snapshot,
          path,
          limits: { depth: 12, results: 200 },
        }).then(({ consumers, truncated }) => ({
          file: id,
          path,
          direct: consumers.filter(({ distance }) => distance === 1).length,
          all: consumers.length,
          more: truncated,
        })),
      ),
    ).then(
      (rows) =>
        active &&
        setAnswer({
          top,
          rows: rows.sort((a, b) => b.all - a.all || b.direct - a.direct),
        }),
      (error) => active && setAnswer({ top, error: String(error) }),
    );
    return () => {
      active = false;
    };
  }, [repo, snapshot, top]);
  const current = answer?.top === top ? answer : undefined;
  return {
    rows: current?.rows,
    error: map.error ?? current?.error,
    part: !!data && data.nodes.length < data.filtered_files,
  };
}

function MostUsed({ ctx, read }: { ctx: Context; read: (hit: Hit) => void }) {
  const { rows, error, part } = useMostUsed(ctx);
  const most = Math.max(1, ...(rows ?? []).map(({ all }) => all));
  return (
    <section>
      <h2>Files the most code depends on</h2>
      <p className="muted">
        Changing one of these can affect the files that use it.
        {part && " Picked from the files on the map, not from every file."}
      </p>
      {error ? (
        <Problem error={error} />
      ) : !rows ? (
        <p role="status" className="muted">
          Counting…
        </p>
      ) : !rows.length ? (
        <p>
          No file has a resolved use by another file. Uses are only resolved for
          Rust.
        </p>
      ) : (
        <div className="table-scroll">
          <table className="ranked">
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col" className="num">
                  Direct
                </th>
                <th scope="col" className="num">
                  All files that use it
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.file}>
                  <th scope="row">
                    <button
                      className="link"
                      onClick={() => read({ file: row.file, path: row.path })}
                    >
                      <Path path={row.path} />
                    </button>
                  </th>
                  <td className="num">
                    {count(row.direct)}
                    {row.more && "+"}
                  </td>
                  <td>
                    <BarCell value={row.all} most={most} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Completeness({
  ctx,
  findings,
}: {
  ctx: Context;
  findings: () => void;
}) {
  const { result, error } = useView<StructureReport>(ctx, {});
  return (
    <section>
      <h2>How complete are the links?</h2>
      {error ? (
        <Problem error={error} />
      ) : !result ? (
        <p role="status" className="muted">
          Counting…
        </p>
      ) : !result.total ? (
        <p className="muted">This scan found no uses to follow.</p>
      ) : (
        <>
          <div className="resolved-bar" aria-hidden="true">
            <i style={{ flexGrow: result.total - result.unresolved }} />
            <i className="hatch" style={{ flexGrow: result.unresolved }} />
          </div>
          <ul className="resolved-key">
            <li>
              <i aria-hidden="true" /> Resolved{" "}
              <b>{count(result.total - result.unresolved)}</b>{" "}
              <span className="muted">
                {percent(result.total - result.unresolved, result.total)}
              </span>
            </li>
            <li>
              <i className="hatch" aria-hidden="true" /> Unresolved{" "}
              <b>{count(result.unresolved)}</b>{" "}
              <span className="muted">
                {percent(result.unresolved, result.total)}
              </span>
            </li>
          </ul>
          <p className="muted">
            Unresolved uses can point outside the project or use code the scan
            cannot follow. A missing link does not prove that nothing uses a
            file.
          </p>
          <button className="link" onClick={findings}>
            {result.cycles
              ? `Look at ${plural(result.cycles, "import loop")} in Findings`
              : "No import loops. See the unresolved uses in Findings"}
          </button>
        </>
      )}
    </section>
  );
}

type Compared = {
  comparable: boolean;
  cautions: string[];
  changes: null | {
    relationships: { added: { total: number }; removed: { total: number } };
  };
};
function Change({ ctx, history }: { ctx: Context; history?: () => void }) {
  const metrics = useRequest<Dashboard>(ctx.repo, "metrics", {
    snapshot: ctx.snapshot,
    filter: {
      scope: "",
      language: null,
      sort: "physical",
      page: 0,
      file: null,
    },
  });
  const [before, after] = metrics.value?.trend.slice(-2) ?? [];
  const links = useRequest<Compared>(
    ctx.repo,
    "compare",
    after ? { base: before.snapshot, head: after.snapshot, limit: 1 } : null,
  );
  if (!history) return null;
  const change = links.value?.changes?.relationships;
  const row = (name: string, a?: number | null, b?: number | null) => (
    <Line name={name}>
      {measured(a)} to <b>{measured(b)}</b>
    </Line>
  );
  return (
    <section>
      <h2>Change between indexed commits</h2>
      {metrics.error ? (
        <Problem error={metrics.error} />
      ) : !metrics.value ? (
        <p role="status" className="muted">
          Comparing…
        </p>
      ) : !after ? (
        <>
          <p className="muted">
            Index two commits in History to see how the project changed.
          </p>
          <button onClick={history}>Open History</button>
        </>
      ) : (
        <>
          <p className="muted">
            <code>{before.revision.slice(0, 8)}</code> to{" "}
            <code>{after.revision.slice(0, 8)}</code>, the last two you indexed
          </p>
          <table>
            <tbody>
              {row("Files", before.totals?.files, after.totals?.files)}
              {row("Lines", before.totals?.physical, after.totals?.physical)}
              {row(
                "Approx. complexity",
                before.totals?.files_with_complexity
                  ? before.totals.complexity
                  : null,
                after.totals?.files_with_complexity
                  ? after.totals.complexity
                  : null,
              )}
              <Line name="Links between files">
                {change
                  ? `${count(change.added.total)} added, ${count(change.removed.total)} removed`
                  : links.loading
                    ? "…"
                    : "Unavailable"}
              </Line>
            </tbody>
          </table>
          <button className="link" onClick={history}>
            See every change in History
          </button>
        </>
      )}
    </section>
  );
}
