import { fitGraph, graphCenter, positions } from "./layout";
import type { LayoutInput } from "./repository-layout";
import { recordTiming } from "./telemetry";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Minus, Plus, Focus, ArrowRight, FileCode2 } from "lucide-react";
import { useView, Choice } from "./structure";
import { Evidence } from "./source";
import type { Context, Hit, Site } from "./core";
type Node = {
  id: number;
  path: string;
  package: string;
  language: string;
  fan_in: number | null;
  fan_out: number | null;
  metrics: Record<string, number | null>;
};
type MapData = {
  nodes: Node[];
  edges: Site[];
  truncated: boolean;
  center: number | null;
  filtered_files?: number;
  filtered_links?: number;
  packages: string[];
  projection: string;
  unresolved: number;
  definitions: string;
  limitations: string;
};
const name = (n: Node) => n.path.split("/").pop()!;
export function Architecture({
  anchor,
  openFile,
  ...ctx
}: Context & { anchor?: Hit; openFile: (hit: Hit) => void }) {
  const [filter, set] = useState({
    center: undefined as number | undefined,
    depth: 1,
    nodes: 48,
    edges: 100,
    kind: "",
    direction: "both",
    package: "",
    path: "",
  });
  const [selected, pick] = useState<number>(),
    [edge, inspect] = useState<number>();
  const [browseAll, setBrowseAll] = useState(false);
  const pathInput = useRef<HTMLInputElement>(null);
  const overview = filter.center === undefined;
  const change = (v: Partial<typeof filter>) => {
    pick(undefined);
    inspect(undefined);
    set({ ...filter, ...v });
  };
  const {
    result: r,
    error,
    reload,
  } = useView<MapData>(
    ctx,
    {
      ...filter,
      overview,
      direction: overview ? "both" : filter.direction,
      kind: filter.kind || null,
    },
    overview ? "Repository" : "Neighborhood",
  );
  const current = r?.nodes.find(
    (n) => n.id === (selected ?? r.center ?? anchor?.file),
  );
  const fileTotal = r && (r.filtered_files ?? r.nodes.length);
  const linkTotal = r && (r.filtered_links ?? r.edges.length);
  const byId = (id: number) => r!.nodes.find((n) => n.id === id)!;
  const site =
    r?.edges.find((s) => s.id === edge) ??
    r?.edges.find((s) => s.source === current?.id || s.target === current?.id);
  const show = (id: number) => {
    pick(id);
    inspect(r?.edges.find((s) => s.source === id || s.target === id)?.id);
  };
  return (
    <section className="architecture">
      <div className="tools">
        <button
          aria-pressed={overview}
          onClick={() => change({ center: undefined })}
        >
          Repository graph
        </button>
        <button
          aria-pressed={!overview}
          disabled={!current && !anchor && overview}
          onClick={() =>
            change({ center: current?.id ?? anchor?.file, depth: 1 })
          }
        >
          <Focus /> Neighborhood
        </button>
        <input
          ref={pathInput}
          type="search"
          aria-label="Filter file paths"
          placeholder="Filter file paths"
          maxLength={128}
          value={filter.path}
          onChange={(e) => change({ path: e.target.value })}
        />
        <Choice
          title="All packages"
          options={["", ...(r?.packages ?? [])]}
          value={filter.package}
          onChange={(v) => change({ package: v })}
        />
        {!overview && (
          <Choice
            title="Direction"
            options={["both", "in", "out"]}
            value={filter.direction}
            onChange={(direction) => change({ direction })}
          />
        )}
        <Choice
          title="All links"
          options={["", "Imports", "Calls"]}
          value={filter.kind}
          onChange={(kind) => change({ kind })}
        />
        {(["depth", "nodes", "edges"] as const).map(
          (key, i) =>
            (key !== "depth" || !overview) && (
              <label key={key}>
                {key}
                <Choice
                  title={key}
                  options={[
                    [1, 2, 3, 4, 5],
                    [4, 12, 24, 48, 80],
                    [8, 24, 50, 100, 150],
                  ][i].map(String)}
                  value={String(filter[key])}
                  onChange={(v) => change({ [key]: Number(v) })}
                />
              </label>
            ),
        )}
      </div>
      {error ? (
        <div role="alert">
          {error}
          <button onClick={reload}>Retry</button>
        </div>
      ) : !r ? (
        <p role="status">
          Loading {overview ? "repository graph" : "neighborhood"}…
        </p>
      ) : !r.nodes.length ? (
        <div className="tools">
          <p role="status">No matching files.</p>
          {(filter.path || filter.package || filter.kind) && (
            <button
              onClick={() => {
                change({ path: "", package: "", kind: "" });
                pathInput.current?.focus();
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="mapgrid">
            <div className="canvas">
              <Canvas
                data={r}
                ctx={ctx}
                overview={overview}
                selected={current?.id}
                edge={site?.id}
                select={show}
                inspect={(id) => {
                  pick(r.edges.find((s) => s.id === id)?.source);
                  inspect(id);
                }}
              />
              <div className="legend">
                {r.nodes.length}
                {overview && ` of ${fileTotal}`}{" "}
                {fileTotal === 1 ? "file" : "files"} · {r.edges.length}
                {overview && ` of ${linkTotal}`}{" "}
                {linkTotal === 1 ? "link" : "links"} · consumer → provider
                {r.truncated && <b> · Limited view</b>}
              </div>
            </div>
            <div className="detail">
              <small>File inspector</small>
              {!current ? (
                <p>Select a file in the graph or file list to inspect it.</p>
              ) : (
                <>
                  <h2>{current.path}</h2>
                  <div className="tools">
                    <button
                      onClick={() =>
                        openFile(
                          anchor?.file === current.id
                            ? anchor
                            : { file: current.id, path: current.path },
                        )
                      }
                    >
                      <FileCode2 /> Open in Explorer
                    </button>
                    {!overview && (
                      <button
                        disabled={filter.depth === 5}
                        onClick={() =>
                          change({
                            center: current.id,
                            depth: filter.depth + 1,
                          })
                        }
                      >
                        <Plus />
                        Expand
                      </button>
                    )}
                  </div>
                  <span>
                    {current.language} · Import fan-in {current.fan_in ?? "N/A"}{" "}
                    · fan-out {current.fan_out ?? "N/A"}
                  </span>
                  <div className="measures">
                    {Object.entries(current.metrics).map(([k, v]) => (
                      <div key={k}>
                        {k}
                        <strong>{v ?? "N/A"}</strong>
                      </div>
                    ))}
                  </div>
                  <details>
                    <summary>Definitions &amp; limits</summary>
                    <p>
                      {r.projection}. {r.definitions}. {r.limitations}{" "}
                      {r.unresolved} unresolved sites excluded.
                    </p>
                  </details>
                  {site ? (
                    <>
                      <hr />
                      <small>Relationship #{site.id}</small>
                      <h2>
                        {name(byId(site.source))} → {name(byId(site.target!))}
                      </h2>
                      <p>
                        {site.kind} · {site.status} · {site.reason}
                        <br />
                        {site.rule} · {site.name}
                      </p>
                      <div className="tools">
                        <Evidence
                          ctx={ctx}
                          site={site}
                          path={byId(site.source).path}
                          label="View evidence"
                        />
                        {site.candidates[0] && (
                          <Evidence
                            ctx={ctx}
                            site={{
                              ...site,
                              source: site.target!,
                              span: site.candidates[0].span,
                            }}
                            path={byId(site.target!).path}
                            label="Definition"
                          />
                        )}
                      </div>
                    </>
                  ) : (
                    <p>No resolved relationships in view.</p>
                  )}
                </>
              )}
            </div>
          </div>
          {overview && (
            <div
              className="tools graph-browse-switch"
              role="group"
              aria-label="Graph results"
            >
              <button
                aria-pressed={!browseAll}
                onClick={() => setBrowseAll(false)}
              >
                In the graph
              </button>
              <button
                aria-pressed={browseAll}
                onClick={() => setBrowseAll(true)}
              >
                All matching results
              </button>
            </div>
          )}
          {overview && browseAll ? (
            <GraphBrowse
              key={JSON.stringify([
                ctx.snapshot,
                filter.path,
                filter.package,
                filter.kind,
              ])}
              ctx={ctx}
              filters={{
                path: filter.path,
                package: filter.package,
                kind: filter.kind,
              }}
              openFile={openFile}
            />
          ) : (
            <div className="relationships">
              <small>Files and relationships in the graph</small>
              {Array.from(new Set(r.nodes.map((n) => n.package))).map((pkg) => (
                <div key={pkg}>
                  <div className="tools">
                    <b>{pkg === "." ? "Root" : pkg}</b>
                    {r.nodes
                      .filter((n) => n.package === pkg)
                      .map((n) => (
                        <button
                          key={n.id}
                          aria-pressed={n.id === current?.id}
                          onClick={() => show(n.id)}
                        >
                          {n.path}
                        </button>
                      ))}
                  </div>
                  {r.edges
                    .filter((s) => byId(s.source).package === pkg)
                    .map((s) => (
                      <div className="relationship" key={s.id}>
                        <button
                          className="linkrow"
                          onKeyDown={(e) => {
                            if (e.key !== "ArrowUp" && e.key !== "ArrowDown")
                              return;
                            e.preventDefault();
                            const rows = Array.from(
                              e.currentTarget
                                .closest(".relationships")!
                                .querySelectorAll<HTMLButtonElement>(
                                  ".linkrow",
                                ),
                            );
                            const next =
                              rows[
                                rows.indexOf(e.currentTarget) +
                                  (e.key === "ArrowDown" ? 1 : -1)
                              ];
                            next?.focus();
                            next?.click();
                          }}
                          aria-pressed={s.id === site?.id}
                          onClick={() => {
                            pick(s.source);
                            inspect(s.id);
                          }}
                        >
                          <span>
                            #{s.id} · {s.kind}
                          </span>
                          {byId(s.source).path}
                          <ArrowRight />
                          {byId(s.target!).path} · L{s.span.line}
                        </button>
                        <Evidence
                          ctx={ctx}
                          site={s}
                          path={byId(s.source).path}
                          label={"Evidence #" + s.id}
                        />
                      </div>
                    ))}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

type BrowseMode = "files" | "links";
type BrowseData = {
  count: number;
  page_size: number;
  file_page?: Node[];
  link_page?: { site: Site; source: string; target: string }[];
};

function GraphBrowse({
  ctx,
  filters,
  openFile,
}: {
  ctx: Context;
  filters: { path: string; package: string; kind: string };
  openFile: (hit: Hit) => void;
}) {
  const [mode, setMode] = useState<BrowseMode>("files");
  const [page, setPage] = useState(0);
  const { result, error, reload } = useView<BrowseData>(ctx, {
    ...filters,
    overview: true,
    direction: "both",
    kind: filters.kind || null,
    graph_browse: mode,
    page,
  });
  const pages = result ? Math.ceil(result.count / result.page_size) : 0;
  const next = page + 1 < pages;
  const previous = page > 0;
  return (
    <section
      className="relationships graph-browse"
      aria-label="All matching graph results"
    >
      <div className="tools">
        {(["files", "links"] as const).map((option) => (
          <button
            key={option}
            aria-pressed={option === mode}
            onClick={() => {
              setMode(option);
              setPage(0);
            }}
          >
            {option === "files" ? "Files" : "Resolved links"}
          </button>
        ))}
      </div>
      <div className="tools">
        <button
          aria-disabled={!previous}
          onClick={() => previous && setPage(page - 1)}
        >
          Previous page
        </button>
        <button aria-disabled={!next} onClick={() => next && setPage(page + 1)}>
          Next page
        </button>
        <span role="status">
          {error
            ? ""
            : !result
              ? "Loading results…"
              : result.count
                ? `Page ${page + 1} of ${pages} · ${result.count} ${mode}`
                : `No matching ${mode}.`}
        </span>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={reload}>Retry</button>
        </p>
      )}
      {result?.file_page?.map((n) => (
        <div className="relationship" key={n.id}>
          <button
            className="graph-file"
            onClick={() => openFile({ file: n.id, path: n.path })}
          >
            <FileCode2 aria-hidden="true" /> {n.path}
          </button>
        </div>
      ))}
      {result?.link_page?.map(({ source, target, site }) => (
        <div className="relationship" key={site.id}>
          <span>
            {source} → {target} · {site.kind} · line {site.span.line}
          </span>
          <Evidence
            ctx={ctx}
            site={site}
            path={source}
            label={`Evidence #${site.id}`}
          />
        </div>
      ))}
    </section>
  );
}

function Canvas({
  data,
  ctx: { repo, snapshot },
  overview,
  selected,
  edge,
  select,
  inspect,
}: {
  data: MapData;
  ctx: Context;
  overview: boolean;
  selected?: number;
  edge?: number;
  select: (id: number) => void;
  inspect: (id: number) => void;
}) {
  const nodes = useMemo(
    () =>
      [...data.nodes].sort((a, b) =>
        a.id === data.center
          ? -1
          : b.id === data.center
            ? 1
            : a.path.localeCompare(b.path),
      ),
    [data],
  );
  const [layout, setLayout] = useState<{ x: number; y: number }[]>();
  const [layoutFailed, setLayoutFailed] = useState(false);
  const coords = useMemo(
    () => layout ?? positions(nodes.length),
    [layout, nodes],
  );
  const fitted = useMemo(() => fitGraph(coords, overview), [coords, overview]);
  const pending = !layout && !layoutFailed;
  const [viewport, setViewport] = useState<typeof fitted>();
  const { z, x, y } = viewport ?? fitted;
  useEffect(() => {
    const timed = (elapsedMs: number | null) =>
      recordTiming(
        { repo, snapshot },
        {
          mode: overview ? "Repository" : "Neighborhood",
          stage: "Graph layout",
          elapsedMs,
          outcome: elapsedMs === null ? "Failed" : "Completed",
          files: nodes.length,
          links: data.edges.length,
        },
      );
    let worker: Worker;
    try {
      worker = new Worker(
        new URL("./repository-layout.worker.ts", import.meta.url),
        {
          type: "module",
        },
      );
    } catch {
      timed(null);
      setLayoutFailed(true);
      return;
    }
    worker.onmessage = (
      event: MessageEvent<{ points: typeof coords; elapsedMs: number }>,
    ) => {
      timed(event.data.elapsedMs);
      setLayout(event.data.points);
      worker.terminate();
    };
    worker.onerror = () => {
      timed(null);
      setLayoutFailed(true);
      worker.terminate();
    };
    const input: LayoutInput = {
      overview,
      ids: nodes.map(({ id }) => id),
      links: data.edges.flatMap(({ source, target }) =>
        target === null ? [] : [[source, target]],
      ),
    };
    worker.postMessage(input);
    return () => worker.terminate();
  }, [data, nodes, overview, repo, snapshot]);
  const svg = useRef<SVGSVGElement>(null);
  const marker = useId();
  const drag = useRef<{ x: number; y: number } | null>(null);
  const scale = (factor: number, at = graphCenter) => {
    setViewport((previous) => {
      const v = previous ?? fitted;
      const z = Math.max(0.1, Math.min(5, v.z * factor));
      const ratio = z / v.z;
      return {
        z,
        x: v.x * ratio + (at.x - 320) * (1 - ratio),
        y: v.y * ratio + (at.y - 210) * (1 - ratio),
      };
    });
  };
  const reset = () => setViewport(undefined);
  const pan = (dx: number, dy: number) =>
    setViewport((previous) => {
      const v = previous ?? fitted;
      return { ...v, x: v.x + dx, y: v.y + dy };
    });
  useEffect(() => {
    const node = svg.current;
    if (!node || pending) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !event.deltaY) return;
      const transform = node.getScreenCTM();
      if (!transform) return;
      event.preventDefault();
      const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        transform.inverse(),
      );
      const pixels =
        event.deltaY *
        (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 420 : 1);
      scale(Math.exp(-Math.max(-200, Math.min(200, pixels)) / 400), at);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [fitted, pending]);
  const points = new Map(nodes.map((n, i) => [n.id, coords[i]]));
  const links = new Map<string, Site[]>();
  const linkedFiles = new Set<number>();
  for (const s of data.edges) {
    const k = s.source + "-" + s.target;
    links.set(k, [...(links.get(k) ?? []), s]);
    linkedFiles.add(s.source);
    if (s.target !== null) linkedFiles.add(s.target);
  }
  if (pending)
    return (
      <p className="graph-status" role="status">
        Arranging files…
      </p>
    );
  return (
    <>
      <div className="tools zoom">
        <button
          aria-label="Zoom out"
          disabled={z <= 0.1}
          onClick={() => scale(1 / 1.2)}
        >
          <Minus />
        </button>
        <button
          aria-label={`Fit graph, current zoom ${Math.round(z * 100)} percent`}
          title="Fit graph (0)"
          onClick={reset}
        >
          Fit
        </button>
        <button
          aria-label="Zoom in"
          disabled={z >= 5}
          onClick={() => scale(1.2)}
        >
          <Plus />
        </button>
        <span className="zoom-hint">Ctrl + scroll to zoom</span>
        {layoutFailed && (
          <span className="zoom-hint" role="status">
            Using fallback layout
          </span>
        )}
      </div>
      <svg
        ref={svg}
        className={`network${overview ? " network-overview" : ""}`}
        viewBox="0 0 640 420"
        tabIndex={0}
        aria-label="Dependency graph. Arrow keys pan, plus and minus zoom, zero resets. Use the relationship list below for selection."
        onKeyDown={(e) => {
          if (e.altKey || e.metaKey) return;
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            pan(
              e.key === "ArrowLeft" ? 30 : e.key === "ArrowRight" ? -30 : 0,
              e.key === "ArrowUp" ? 30 : e.key === "ArrowDown" ? -30 : 0,
            );
          } else if (["+", "=", "-", "0"].includes(e.key)) {
            e.preventDefault();
            if (e.key === "0") reset();
            else scale(e.key === "-" ? 1 / 1.2 : 1.2);
          }
        }}
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const factor = 1 / (e.currentTarget.getScreenCTM()?.a || 1);
          pan(
            (e.clientX - drag.current.x) * factor,
            (e.clientY - drag.current.y) * factor,
          );
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <defs>
          <marker
            id={marker}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M0 0 L10 5 L0 10Z" fill="var(--accent)" />
          </marker>
        </defs>
        <g
          transform={`translate(${320 + x} ${210 + y}) scale(${z}) translate(-320 -210)`}
        >
          {Array.from(links, ([key, group]) => {
            const s = group[0],
              a = points.get(s.source)!,
              b = points.get(s.target!)!;
            const dx = b.x - a.x,
              dy = b.y - a.y,
              len = Math.hypot(dx, dy) || 1;
            const mx = (a.x + b.x) / 2 - (dy * 45) / len,
              my = (a.y + b.y) / 2 + (dx * 45) / len;
            const t = overview
              ? 9 / (Math.hypot(mx - b.x, my - b.y) || 1)
              : 1 / Math.max(Math.abs(mx - b.x) / 76, Math.abs(my - b.y) / 27);
            const d =
              a === b
                ? overview
                  ? `M${a.x - 4} ${a.y - 5} c-20 -31 28 -31 8 0`
                  : `M${a.x - 30} ${a.y} c-65 -110 130 -110 65 -27`
                : `M${a.x} ${a.y} Q${mx} ${my} ${b.x + (mx - b.x) * t} ${b.y + (my - b.y) * t}`;
            const active = group.some((link) => link.id === edge);
            const related = selected === s.source || selected === s.target;
            return (
              <path
                key={key}
                d={d}
                className={`arc${active || related ? " arc-active" : ""}`}
                stroke={active || related ? "var(--accent)" : "var(--sub)"}
                markerEnd={`url(#${marker})`}
                onClick={() =>
                  inspect(
                    group[
                      (group.findIndex((x) => x.id === edge) + 1) % group.length
                    ].id,
                  )
                }
              >
                <title>
                  {group.map((x) => x.kind + " #" + x.id).join(", ")}
                </title>
              </path>
            );
          })}
          {nodes.map((n) => {
            const { x, y } = points.get(n.id)!;
            return (
              <g
                key={n.id}
                onClick={() => select(n.id)}
                transform={`translate(${x},${y})`}
                className={`${selected === n.id ? "chosen" : "node"}${linkedFiles.has(n.id) ? " node-linked" : ""}`}
              >
                <title>{n.path}</title>
                {overview ? (
                  <>
                    <circle r="11" className="node-hit" />
                    <circle
                      r={selected === n.id ? 7 : 5}
                      className="node-dot"
                    />
                    <text
                      className={`node-name${nodes.length <= 12 || z >= 2.5 || (linkedFiles.size <= 8 && linkedFiles.has(n.id)) ? " show-name" : ""}`}
                      x="10"
                      y="4"
                    >
                      {name(n)}
                    </text>
                  </>
                ) : (
                  <>
                    <rect x="-75" y="-26" width="150" height="52" rx="9" />
                    <text textAnchor="middle" y="-3">
                      {name(n).length > 18
                        ? name(n).slice(0, 15) + "…"
                        : name(n)}
                    </text>
                    <text textAnchor="middle" y="15" className="counts">
                      {n.fan_in ?? "N/A"} in · {n.fan_out ?? "N/A"} out
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </>
  );
}
