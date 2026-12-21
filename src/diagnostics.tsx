import { useState } from "react";
import { BarChart, DonutChart, LineChart } from "./charts";
import type { Report } from "./main";
import type { Context } from "./structure";
import { useTimings, type GraphMode, type Timing } from "./telemetry";

export function ScanCharts({ report }: { report: Report }) {
  const [language, setLanguage] = useState<string>();
  const coverage = language ? report.languages?.[language] : undefined;
  const skips = Object.entries(report.skipped).sort((a, b) => b[1] - a[1]);
  return (
    <div className="dashboard-charts">
      <section className="evidence-group">
        <h2>Indexed files by language</h2>
        <DonutChart
          items={Object.entries(report.languages ?? {}).map(
            ([label, entry]) => ({
              label,
              value: entry.files,
            }),
          )}
          unit="files"
          selected={language}
          select={(label) =>
            setLanguage(language === label ? undefined : label)
          }
        />
        {coverage && (
          <p role="status">
            {language} · {coverage.symbols} declarations ·{" "}
            {coverage.syntax_errors} syntax errors ·{" "}
            {coverage.unsupported_sites} unsupported sites · {coverage.failed}{" "}
            failed
          </p>
        )}
      </section>
      <section className="evidence-group">
        <h2>Scan outcomes</h2>
        <p>
          {report.discovered.toLocaleString()} discovered entries ·{" "}
          {report.elapsed_ms.toLocaleString()} ms scan time
        </p>
        <BarChart
          unit="Recorded outcomes by category"
          items={[
            { label: "Indexed files", value: report.indexed },
            { label: "Failed files", value: report.failed },
            ...skips.map(([label, value]) => ({
              label: `Skipped · ${label}`,
              value,
            })),
          ]}
        />
      </section>
    </div>
  );
}

export function GraphPerformance(ctx: Context) {
  const [mode, setMode] = useState<GraphMode>("Repository");
  const [stage, setStage] = useState<Timing["stage"]>("Graph load");
  const samples = useTimings(ctx);
  const recent = samples
    .filter((sample) => sample.mode === mode && sample.stage === stage)
    .slice(-16);
  const success = recent.filter(
    (sample) => sample.outcome === "Completed",
  ).length;
  return (
    <section className="evidence-group">
      <h2>Local graph performance</h2>
      <div className="tools">
        <label>
          Graph
          <select
            value={mode}
            onChange={(event) =>
              setMode(
                event.target.value === "Neighborhood"
                  ? "Neighborhood"
                  : "Repository",
              )
            }
          >
            <option>Repository</option>
            <option>Neighborhood</option>
          </select>
        </label>
        <label>
          Measurement
          <select
            value={stage}
            onChange={(event) =>
              setStage(
                event.target.value === "Graph layout"
                  ? "Graph layout"
                  : "Graph load",
              )
            }
          >
            <option>Graph load</option>
            <option>Graph layout</option>
          </select>
        </label>
      </div>
      <p>
        Snapshot #{ctx.snapshot} · this app session · milliseconds ·{" "}
        {stage === "Graph load"
          ? "Desktop request round trip"
          : "Position calculation inside the layout worker"}
      </p>
      {recent.length ? (
        <>
          <p>
            {recent.length} recent samples · {success} completed ·{" "}
            {recent.length - success} failed
          </p>
          <LineChart
            unit="ms"
            items={recent.map((sample) => ({
              label: `#${sample.id}`,
              value: sample.outcome === "Completed" ? sample.elapsedMs : null,
            }))}
          />
          <details>
            <summary>Timing samples</summary>
            <div className="history-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Sample</th>
                    <th scope="col">Milliseconds</th>
                    <th scope="col">Files</th>
                    <th scope="col">Links</th>
                    <th scope="col">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((sample) => (
                    <tr key={sample.id}>
                      <th scope="row">#{sample.id}</th>
                      <td>{sample.elapsedMs?.toFixed(2) ?? "Unavailable"}</td>
                      <td>{sample.files ?? "Unavailable"}</td>
                      <td>{sample.links ?? "Unavailable"}</td>
                      <td>{sample.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p>
          Open this graph in Architecture to collect samples for the selected
          measurement.
        </p>
      )}
    </section>
  );
}
