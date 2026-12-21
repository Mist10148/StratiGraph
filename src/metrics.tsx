import { useState } from "react";
import { FileCode2, ChartNoAxesColumn, GitCommit } from "lucide-react";
import { Status, useRequest } from "./evolution";
import { Evidence, type Context } from "./structure";
import { BarChart, DonutChart, LineChart } from "./charts";
import type { Hit, Report } from "./main";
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
type Dashboard = {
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

export function Metrics({
  anchor,
  select,
  open,
  revision,
  ...ctx
}: Context & {
  anchor?: Hit;
  select: (hit: Hit) => void;
  open: (hit: Hit) => void;
  revision: (sha: string) => void;
}) {
  const [scope, setScope] = useState("");
  const [sort, setSort] = useState<"physical" | "complexity">("physical");
  const [language, setLanguage] = useState<string>();
  const [page, setPage] = useState(0);
  const [focused, focus] = useState(false);
  const request = useRequest<Dashboard>(ctx.repo, "metrics", {
    snapshot: ctx.snapshot,
    filter: {
      scope,
      language: language ?? null,
      sort,
      page,
      file: focused ? (anchor?.path ?? null) : null,
    },
  });
  const report = request.value;
  const selectRow = (row: Row) =>
    select(anchor?.file === row.file ? anchor : row);
  const unit = sort === "physical" ? "Physical lines" : "Approx. complexity";
  const trendValue = (point: Point) =>
    sort === "physical"
      ? (point.totals?.physical ?? null)
      : point.totals?.files_with_complexity
        ? point.totals.complexity
        : null;
  return (
    <section
      className="history-workbench metrics-workbench"
      aria-labelledby="metrics-title"
    >
      <div className="workbench-heading">
        <h1 id="metrics-title">Metrics</h1>
        <p>Rank indexed files by physical lines or approximate complexity.</p>
      </div>
      <div className="history-controls">
        <label className="grow">
          Folder or file scope
          <input
            value={scope}
            placeholder="Repository root"
            maxLength={128}
            onChange={(e) => {
              setScope(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label>
          Rank by
          <select
            value={sort}
            onChange={(e) => {
              setSort(
                e.target.value === "complexity" ? "complexity" : "physical",
              );
              setPage(0);
            }}
          >
            <option value="physical">Physical lines</option>
            <option value="complexity">Approx. complexity</option>
          </select>
        </label>
        {language && (
          <button
            onClick={() => {
              setLanguage(undefined);
              setPage(0);
            }}
          >
            Clear {language} filter
          </button>
        )}
      </div>
      <Status request={request} label="Reading indexed metrics..." />
      {anchor && (
        <div className="row metrics-selection">
          <strong>{anchor.path}</strong>
          <button onClick={() => open(anchor)}>
            <FileCode2 /> Open source
          </button>
          <button aria-pressed={focused} onClick={() => focus(!focused)}>
            Trend for selected file
          </button>
        </div>
      )}
      {report && (
        <>
          <p className="result-context">
            Snapshot #{report.snapshot} · {report.definitions} ·{" "}
            {report.totals.files} of {report.coverage.indexed} indexed files ·{" "}
            {report.totals.physical} physical lines · complexity available for{" "}
            {report.totals.files_with_complexity} files
          </p>
          {(report.coverage.failed > 0 || report.coverage.truncated) && (
            <p role="status">Index coverage is limited.</p>
          )}
          <div className="dashboard-charts">
            <section className="evidence-group">
              <h2>Indexed files by language</h2>
              <p>Select a language to filter the rankings and trend.</p>
              <DonutChart
                unit="files"
                items={Object.entries(report.languages).map(
                  ([label, value]) => ({ label, value }),
                )}
                selected={language}
                select={(label) => {
                  setLanguage(language === label ? undefined : label);
                  setPage(0);
                }}
              />
            </section>
            <section className="evidence-group">
              <h2>Highest ranked on this page</h2>
              <p>{unit} · up to eight files</p>
              <BarChart
                unit={unit}
                items={report.rows
                  .slice(0, 8)
                  .map((row) => ({
                    label: row.path,
                    value: row.metrics[sort],
                  }))}
                selected={anchor?.path}
                select={(path) => {
                  const row = report.rows.find((row) => row.path === path);
                  if (row) selectRow(row);
                }}
              />
            </section>
          </div>
          <div className="metrics-grid">
            <section className="evidence-group">
              <h2>
                <ChartNoAxesColumn /> Hotspot map
              </h2>
              <p>
                Area is physical lines. Color is approximate complexity. Showing{" "}
                {report.chart.length} files by the current rank.
              </p>
              <div className="metric-legend">
                {["0", "1 to 4", "5 to 9", "10+", "Unavailable"].map(
                  (label, i) => (
                    <span key={label}>
                      <i className={"heat-" + i} />
                      {label}
                    </span>
                  ),
                )}
              </div>
              {report.chart.length ? (
                <div
                  className="treemap"
                  aria-label="Hotspot map. Use ranked files to select by keyboard."
                >
                  {tiles(report.chart, {
                    left: 0,
                    top: 0,
                    width: 100,
                    height: 100,
                  }).map(({ row, box }) => {
                    const value = row.metrics.complexity;
                    const heat =
                      value === null
                        ? 4
                        : value === 0
                          ? 0
                          : value < 5
                            ? 1
                            : value < 10
                              ? 2
                              : 3;
                    return (
                      <button
                        key={row.file}
                        tabIndex={-1}
                        aria-pressed={anchor?.file === row.file}
                        className={"heat-" + heat}
                        onClick={() => selectRow(row)}
                        title={
                          row.path +
                          " / " +
                          row.metrics.physical +
                          " lines / " +
                          (value ?? "Unavailable") +
                          " decisions"
                        }
                        style={{
                          left: box.left + "%",
                          top: box.top + "%",
                          width: box.width + "%",
                          height: box.height + "%",
                        }}
                      >
                        {row.path.split("/").pop()}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p>No tiles with a positive area measure.</p>
              )}
            </section>
            <section className="evidence-group">
              <h2>Ranked files</h2>
              {report.rows.length ? (
                <div className="history-table">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">File</th>
                        <th scope="col">Physical lines</th>
                        <th scope="col">Approx. complexity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.rows.map((row) => (
                        <tr key={row.file}>
                          <th scope="row">
                            <button
                              aria-pressed={anchor?.file === row.file}
                              onClick={() => selectRow(row)}
                            >
                              {row.path}
                            </button>
                          </th>
                          <td>{row.metrics.physical}</td>
                          <td>{row.metrics.complexity ?? "Unavailable"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No indexed files in this scope.</p>
              )}
              <div className="row">
                <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous files
                </button>
                <span>Page {page + 1}</span>
                <button
                  disabled={
                    (page + 1) * report.page_size >= report.totals.files
                  }
                  onClick={() => setPage(page + 1)}
                >
                  Next files
                </button>
              </div>
            </section>
          </div>
          <section className="evidence-group">
            <h2>
              <GitCommit /> Retained revision trend
            </h2>
            <p>
              {unit} in{" "}
              {focused && anchor ? anchor.path : scope || "the repository"}
              {language && ` · ${language}`} · up to eight revisions in indexing
              order.
            </p>
            {report.trend.length ? (
              <>
                <LineChart
                  items={report.trend.map((point) => ({
                    label: `#${point.snapshot}`,
                    value: trendValue(point),
                  }))}
                  unit={unit}
                  select={(index) => revision(report.trend[index].revision)}
                />
                <ul
                  className="metric-trend"
                  aria-label={`${unit} by retained revision`}
                >
                  {report.trend.map((point) => (
                    <li key={point.snapshot}>
                      <button
                        title={point.revision}
                        onClick={() => revision(point.revision)}
                      >
                        {point.revision.slice(0, 10)}
                      </button>
                      <strong>{trendValue(point) ?? "Unavailable"}</strong>
                      <span>
                        {point.status} · #{point.snapshot}
                      </span>
                      {point.evidence && (
                        <Evidence
                          ctx={{ ...ctx, snapshot: point.snapshot }}
                          path={point.evidence.path}
                          label="Revision source"
                          site={{
                            source: point.evidence.file,
                            name: point.evidence.path,
                            kind: "File",
                            rule: report.definitions,
                            status: point.status,
                          }}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                Index local Git revisions in Evolution to compare this scope
                over time.
              </p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
