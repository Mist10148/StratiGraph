import { useState } from "react";
import { LineChart } from "./charts";
import { count, type Context } from "./core";
import { useTimings, type GraphMode, type Timing } from "./telemetry";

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
    <>
      <div className="row">
        <label className="row">
          View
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
            <option value="Repository">Map</option>
            <option value="Neighborhood">Around one file</option>
          </select>
        </label>
        <label className="row">
          Time to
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
            <option value="Graph load">Load the data</option>
            <option value="Graph layout">Arrange the files</option>
          </select>
        </label>
      </div>
      <p className="muted">
        Measured in milliseconds on this computer since the app was opened, for
        snapshot #{ctx.snapshot}.{" "}
        {recent.length > 0 &&
          `${count(recent.length)} recent samples, ${recent.length - success} failed.`}
      </p>
      {recent.length ? (
        <>
          <LineChart
            unit="ms"
            items={recent.map((sample) => ({
              label: `#${sample.id}`,
              value: sample.outcome === "Completed" ? sample.elapsedMs : null,
            }))}
          />
          <details>
            <summary>All samples</summary>
            <div className="table-scroll">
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
        <p className="muted">
          {mode === "Neighborhood" && stage === "Graph layout"
            ? "The view around one file is a plain list, so there is nothing to arrange."
            : "Nothing measured yet. Open this view in Architecture first."}
        </p>
      )}
    </>
  );
}
