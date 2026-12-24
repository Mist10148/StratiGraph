import { useState, type KeyboardEvent } from "react";
import { FileSearch } from "lucide-react";
import { BarCell, LineChart, StackedBar } from "./charts";
import {
  count,
  fileName,
  measured,
  plural,
  useKept,
  useLatest,
  useRequest,
  type Context,
  type Hit,
  type Report,
} from "./core";
import { Evidence } from "./source";
import { Caution, Path, Status, Title } from "./ui";
import "./metrics.css";

type Row = {
  file: number;
  path: string;
  metrics: { physical: number; complexity: number | null };
};
type Totals = {
  files: number;
  physical: number;
  complexity: number;
  files_with_complexity: number;
};
type Point = {
  snapshot: number;
  revision: string;
  totals: Totals | null;
  evidence: Row | null;
  status: string;
};
export type Dashboard = {
  snapshot: number;
  definitions: string;
  coverage: Report;
  totals: Totals;
  languages: Record<string, number>;
  rows: Row[];
  chart: Row[];
  trend: Point[];
  page_size: number;
};
type Box = { left: number; top: number; width: number; height: number };

function tiles(rows: Row[], box: Box): { row: Row; box: Box }[] {
  if (rows.length < 2) return rows.map((row) => ({ row, box }));
  const total = rows.reduce((sum, row) => sum + row.metrics.physical, 0);
  let index = 0;
  let sum = 0;
  while (sum < total / 2 && index < rows.length - 1)
    sum += rows[index++].metrics.physical;
  const fraction = sum / total;
  const [a, b] =
    box.width >= box.height
      ? [
          { ...box, width: box.width * fraction },
          {
            ...box,
            left: box.left + box.width * fraction,
            width: box.width * (1 - fraction),
          },
        ]
      : [
          { ...box, height: box.height * fraction },
          {
            ...box,
            top: box.top + box.height * fraction,
            height: box.height * (1 - fraction),
          },
        ];
  return [...tiles(rows.slice(0, index), a), ...tiles(rows.slice(index), b)];
}

const start = {
  scope: "",
  sort: "physical" as "physical" | "complexity",
  language: "",
  page: 0,
};

export function Metrics({
  anchor,
  select,
  open,
  revision,
  history,
  ...ctx
}: Context & {
  anchor?: Hit;
  select: (hit: Hit) => void;
  open: (hit: Hit) => void;
  revision: (sha: string) => void;
  history: () => void;
}) {
  const [filter, setFilter] = useKept("metrics:" + ctx.repo, start);
  const [focused, focus] = useState(false);
  const { scope, sort, language, page } = filter;
  const change = (next: Partial<typeof start>) =>
    setFilter((old) => ({ ...old, page: 0, ...next }));
  const single = focused && !!anchor;
  const request = useRequest<Dashboard>(ctx.repo, "metrics", {
    snapshot: ctx.snapshot,
    filter: {
      scope,
      language: language || null,
      sort,
      page,
      file: single ? anchor.path : null,
    },
  });
  const report = useLatest(request.value, `${ctx.repo}:${ctx.snapshot}`);
  const selectRow = (row: Row) =>
    select(
      anchor?.file === row.file ? anchor : { file: row.file, path: row.path },
    );
  const unit = sort === "physical" ? "lines" : "approx. complexity";
  const trendValue = (point: Point) =>
    sort === "physical"
      ? (point.totals?.physical ?? null)
      : point.totals?.files_with_complexity
        ? point.totals.complexity
        : null;
  const pages = report
    ? Math.max(1, Math.ceil(report.totals.files / report.page_size))
    : 1;
  const largest = (key: "physical" | "complexity") =>
    Math.max(1, ...(report?.rows ?? []).map((row) => row.metrics[key] ?? 0));
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <Title>Metrics</Title>
          <p>
            {report
              ? `${plural(report.totals.files, "file")}${report.totals.files === report.coverage.indexed ? "" : ` of ${count(report.coverage.indexed)}`}, ${count(report.totals.physical)} lines. Complexity is known for ${plural(report.totals.files_with_complexity, "file")}.`
              : "Which files are largest, and which are hardest to follow."}
          </p>
        </div>
      </header>
      <div className="row metric-filters">
        <input
          type="search"
          aria-label="Only this folder or file"
          placeholder="Folder or file"
          value={scope}
          maxLength={128}
          onChange={(e) => change({ scope: e.target.value })}
        />
        <div className="segments" role="group" aria-label="Rank by">
          {(
            [
              ["physical", "Lines"],
              ["complexity", "Complexity"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={sort === value}
              onClick={() => change({ sort: value })}
            >
              {label}
            </button>
          ))}
        </div>
        {(scope || language) && (
          <button onClick={() => change({ scope: "", language: "" })}>
            Clear filters
          </button>
        )}
      </div>
      <Status
        request={{ ...request, loading: request.loading && !report }}
        label="Reading the measurements…"
      />
      {report && (
        <div aria-busy={request.loading}>
          {(report.coverage.failed > 0 || report.coverage.truncated) && (
            <Caution title="Some files are missing.">
              They failed or were left out by a scan limit.
            </Caution>
          )}
          <section>
            <h2>Files by language</h2>
            <p className="muted">Choose a language to show only its files.</p>
            <StackedBar
              unit="files"
              items={Object.entries(report.languages).map(([label, value]) => ({
                label,
                value,
              }))}
              selected={language || undefined}
              select={(label) =>
                change({ language: language === label ? "" : label })
              }
            />
          </section>
          <div className="two">
            <section>
              <h2>
                {sort === "physical" ? "Largest files" : "Most complex files"}
              </h2>
              {report.rows.length ? (
                <>
                  <div className="table-scroll">
                    <table className="metric-table">
                      <thead>
                        <tr>
                          <th scope="col">File</th>
                          <th scope="col" className="num">
                            Lines
                          </th>
                          <th scope="col" className="num">
                            Approx. complexity
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.rows.map((row) => (
                          <tr
                            key={row.file}
                            className={
                              anchor?.file === row.file
                                ? "selected-row"
                                : undefined
                            }
                          >
                            <th scope="row">
                              <button
                                className="link"
                                aria-pressed={anchor?.file === row.file}
                                onClick={() => selectRow(row)}
                              >
                                <Path path={row.path} />
                              </button>
                            </th>
                            {(["physical", "complexity"] as const).map(
                              (key) => (
                                <td key={key} className="num">
                                  {key === sort ? (
                                    <BarCell
                                      value={row.metrics[key]}
                                      most={largest(key)}
                                    />
                                  ) : (
                                    measured(row.metrics[key])
                                  )}
                                </td>
                              ),
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {pages > 1 && (
                    <div className="row">
                      <button
                        disabled={!page}
                        onClick={() => change({ page: page - 1 })}
                      >
                        Previous
                      </button>
                      <span className="muted" role="status">
                        Page {page + 1} of {pages}
                      </span>
                      <button
                        disabled={page + 1 >= pages}
                        onClick={() => change({ page: page + 1 })}
                      >
                        Next
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <p>No files match. Change or clear the filters.</p>
              )}
            </section>
            <Hotspots
              rows={report.chart}
              selected={anchor?.file}
              select={selectRow}
            />
          </div>
          {anchor && (
            <div className="row metric-selection">
              <Path path={anchor.path} />
              <button onClick={() => open(anchor)}>
                <FileSearch aria-hidden="true" /> Read source
              </button>
              <button aria-pressed={focused} onClick={() => focus(!focused)}>
                Show only this file over time
              </button>
            </div>
          )}
          <section>
            <h2>Change over time</h2>
            <p className="muted">
              {unit[0].toUpperCase() + unit.slice(1)} in{" "}
              {single ? anchor.path : scope || "the whole project"}
              {language && `, ${language} only`}. Up to eight commits, in the
              order you indexed them.
            </p>
            {report.trend.length ? (
              <>
                <LineChart
                  items={report.trend.map((point) => ({
                    label: point.revision.slice(0, 7),
                    value: trendValue(point),
                  }))}
                  unit={unit}
                  select={(index) => revision(report.trend[index].revision)}
                />
                <details>
                  <summary>Values as a table</summary>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Commit</th>
                          <th scope="col" className="num">
                            {unit[0].toUpperCase() + unit.slice(1)}
                          </th>
                          <th scope="col">State</th>
                          <th scope="col">Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.trend.map((point) => (
                          <tr key={point.snapshot}>
                            <th scope="row">
                              <button
                                className="link"
                                title={point.revision}
                                onClick={() => revision(point.revision)}
                              >
                                <code>{point.revision.slice(0, 10)}</code>
                              </button>
                            </th>
                            <td className="num">
                              {measured(trendValue(point))}
                            </td>
                            <td>{point.status}</td>
                            <td>
                              {point.evidence ? (
                                <Evidence
                                  ctx={{ ...ctx, snapshot: point.snapshot }}
                                  path={point.evidence.path}
                                  label="Show"
                                  site={{
                                    source: point.evidence.file,
                                    name: point.evidence.path,
                                    kind: "File",
                                    rule: report.definitions,
                                    status: point.status,
                                  }}
                                />
                              ) : (
                                <span className="muted">Whole project</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            ) : (
              <>
                <p>Index commits in History to see a trend here.</p>
                <button onClick={history}>Open History</button>
              </>
            )}
          </section>
          <p className="muted">
            Measured with {report.definitions}. Complexity counts decisions and
            is an estimate.
          </p>
        </div>
      )}
    </div>
  );
}

const heats = ["0 to 9", "10 to 24", "25 to 49", "50 or more", "Unavailable"];
const heat = (value: number | null) =>
  value === null ? 4 : value < 10 ? 0 : value < 25 ? 1 : value < 50 ? 2 : 3;

function Hotspots({
  rows,
  selected,
  select,
}: {
  rows: Row[];
  selected?: number;
  select: (row: Row) => void;
}) {
  const [at, setAt] = useState<number>();
  const shown = tiles(rows, { left: 0, top: 0, width: 100, height: 100 });
  const entry = rows.some(({ file }) => file === selected)
    ? selected
    : rows[0]?.file;
  const row = rows.find(({ file }) => file === (at ?? selected));
  /** Arrow keys move to the closest tile in that direction. */
  function walk(e: KeyboardEvent<HTMLButtonElement>, box: Box) {
    const turn = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[e.key];
    if (!turn || e.altKey) return;
    e.preventDefault();
    const middle = (b: Box) => [b.left + b.width / 2, b.top + b.height / 2];
    const [x, y] = middle(box);
    const next = shown
      .map((tile) => {
        const [a, b] = middle(tile.box);
        const ahead = (a - x) * turn[0] + (b - y) * turn[1];
        const aside = Math.abs((a - x) * turn[1] + (b - y) * turn[0]);
        return { file: tile.row.file, ahead, far: ahead + 2 * aside };
      })
      .filter(({ ahead }) => ahead > 0.5)
      .sort((a, b) => a.far - b.far)[0];
    if (next)
      e.currentTarget.parentElement
        ?.querySelector<HTMLElement>(`[data-file="${next.file}"]`)
        ?.focus();
  }
  return (
    <section>
      <h2>Large and complex files</h2>
      <p className="muted">
        A larger tile has more lines. A stronger color means more decisions in
        the code. Showing {plural(rows.length, "file")}.
      </p>
      <ul className="heat-key" aria-label="Approximate complexity">
        {heats.map((label, i) => (
          <li key={label}>
            <i aria-hidden="true" className={"heat-" + i} />
            {label}
          </li>
        ))}
      </ul>
      {rows.length ? (
        <>
          <div
            className="treemap"
            role="group"
            aria-label="Files by lines and complexity. Arrow keys move between files."
          >
            {shown.map(({ row, box }) => (
              <button
                key={row.file}
                data-file={row.file}
                tabIndex={row.file === entry ? 0 : -1}
                aria-pressed={selected === row.file}
                aria-label={`${row.path}, ${count(row.metrics.physical)} lines, complexity ${measured(row.metrics.complexity)}`}
                className={"heat-" + heat(row.metrics.complexity)}
                onClick={() => select(row)}
                onKeyDown={(e) => walk(e, box)}
                onFocus={() => setAt(row.file)}
                onBlur={() => setAt(undefined)}
                onPointerEnter={() => setAt(row.file)}
                onPointerLeave={() => setAt(undefined)}
                style={{
                  left: box.left + "%",
                  top: box.top + "%",
                  width: box.width + "%",
                  height: box.height + "%",
                }}
              >
                <span>{fileName(row.path)}</span>
              </button>
            ))}
          </div>
          <p className="tile-details">
            {row ? (
              <>
                <Path path={row.path} /> {count(row.metrics.physical)} lines,
                complexity {measured(row.metrics.complexity)}
              </>
            ) : (
              <span className="muted">Point at a tile to see its values.</span>
            )}
          </p>
        </>
      ) : (
        <p>No files to draw.</p>
      )}
    </section>
  );
}
