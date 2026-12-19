import { positions } from "./layout";
import { useRef, useState } from "react";
import { Minus, Plus, Focus, ArrowRight } from "lucide-react";
import {
  useView,
  Choice,
  Evidence,
  type Context,
  type Site,
} from "./structure";
import type { Hit } from "./main";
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
  center: number;
  packages: string[];
  projection: string;
  unresolved: number;
  definitions: string;
  limitations: string;
};
const name = (n: Node) => n.path.split("/").pop()!;
export function Architecture({ anchor, ...ctx }: Context & { anchor?: Hit }) {
  const [filter, set] = useState({
    center: anchor?.file,
    depth: 1,
    nodes: 12,
    edges: 24,
    kind: "",
    direction: "both",
    package: "",
    path: "",
  });
  const [selected, pick] = useState<number>(),
    [edge, inspect] = useState<number>();
  const change = (v: Partial<typeof filter>) => {
    pick(undefined);
    inspect(undefined);
    set({ ...filter, ...v });
  };
  const {
    result: r,
    error,
    reload,
  } = useView<MapData>(ctx, { ...filter, kind: filter.kind || null });
  const current = r?.nodes.find((n) => n.id === (selected ?? r.center));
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
        <input
          type="search"
          aria-label="Filter file paths"
          placeholder="Filter file paths"
          maxLength={128}
          value={filter.path}
          onChange={(e) => change({ path: e.target.value, center: undefined })}
        />
        <Choice
          title="All packages"
          options={["", ...(r?.packages ?? [])]}
          value={filter.package}
          onChange={(v) => change({ package: v, center: undefined })}
        />
        <Choice
          title="Direction"
          options={["both", "in", "out"]}
          value={filter.direction}
          onChange={(direction) => change({ direction })}
        />
        <Choice
          title="All links"
          options={["", "Imports", "Calls"]}
          value={filter.kind}
          onChange={(kind) => change({ kind })}
        />
        {(["depth", "nodes", "edges"] as const).map((key, i) => (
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
        ))}
      </div>
      {error ? (
        <div role="alert">
          {error}
          <button onClick={reload}>Retry</button>
        </div>
      ) : !r ? (
        <p>Building neighborhood…</p>
      ) : !current ? (
        <p>No matching files. Clear filters or review scan coverage.</p>
      ) : (
        <>
          <div className="mapgrid">
            <div className="canvas">
              <Canvas
                data={r}
                selected={current.id}
                edge={site?.id}
                select={show}
                inspect={(id) => {
                  pick(r.edges.find((s) => s.id === id)?.source);
                  inspect(id);
                }}
              />
              <div className="legend">
                {r.nodes.length} {r.nodes.length === 1 ? "file" : "files"} ·{" "}
                {r.edges.length} {r.edges.length === 1 ? "link" : "links"} ·
                consumer → provider {r.truncated && <b> · Limited view</b>}
              </div>
            </div>
            <div className="detail">
              <small>File inspector</small>
              <h2>{current.path}</h2>
              <div className="tools">
                <button onClick={() => change({ center: current.id })}>
                  <Focus />
                  Center
                </button>
                <button
                  disabled={filter.depth === 5}
                  onClick={() =>
                    change({ center: current.id, depth: filter.depth + 1 })
                  }
                >
                  <Plus />
                  Expand
                </button>
              </div>
              <span>
                {current.language} · Import fan-in {current.fan_in ?? "N/A"} ·
                fan-out {current.fan_out ?? "N/A"}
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
            </div>
          </div>
          <div className="relationships">
            <small>Relationships by package</small>
            {Array.from(new Set(r.nodes.map((n) => n.package))).map((pkg) => (
              <div key={pkg}>
                <div className="tools">
                  <b>{pkg === "." ? "Root" : pkg}</b>
                  {r.nodes
                    .filter((n) => n.package === pkg)
                    .map((n) => (
                      <button
                        key={n.id}
                        aria-pressed={n.id === current.id}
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
                              .querySelectorAll<HTMLButtonElement>(".linkrow"),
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
        </>
      )}
    </section>
  );
}
function Canvas({
  data,
  selected,
  edge,
  select,
  inspect,
}: {
  data: MapData;
  selected: number;
  edge?: number;
  select: (id: number) => void;
  inspect: (id: number) => void;
}) {
  const [z, zoom] = useState(1),
    [pos, pan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const scale = (n: number) => zoom(Math.max(0.2, Math.min(3, n)));
  const nodes = [...data.nodes].sort((a, b) =>
    a.id === data.center
      ? -1
      : b.id === data.center
        ? 1
        : a.package.localeCompare(b.package),
  );
  const coords = positions(nodes.length);
  const points = new Map(nodes.map((n, i) => [n.id, coords[i]]));
  const links = new Map<string, Site[]>();
  for (const s of data.edges) {
    const k = s.source + "-" + s.target;
    links.set(k, [...(links.get(k) ?? []), s]);
  }
  return (
    <>
      <div className="tools zoom">
        <button aria-label="Zoom out" onClick={() => scale(z - 0.2)}>
          <Minus />
        </button>
        <button
          onClick={() => {
            zoom(1);
            pan({ x: 0, y: 0 });
          }}
        >
          Reset
        </button>
        <button aria-label="Zoom in" onClick={() => scale(z + 0.2)}>
          <Plus />
        </button>
      </div>
      <svg
        className="network"
        viewBox="0 0 640 420"
        tabIndex={0}
        aria-label="Dependency graph. Arrow keys pan. Use the relationship list below for selection."
        onKeyDown={(e) => {
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            pan({
              x:
                pos.x +
                (e.key === "ArrowLeft" ? 30 : e.key === "ArrowRight" ? -30 : 0),
              y:
                pos.y +
                (e.key === "ArrowUp" ? 30 : e.key === "ArrowDown" ? -30 : 0),
            });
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
          pan({
            x: pos.x + (e.clientX - drag.current.x) * factor,
            y: pos.y + (e.clientY - drag.current.y) * factor,
          });
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <defs>
          <marker
            id="tip"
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
          transform={`translate(${320 + pos.x} ${210 + pos.y}) scale(${z}) translate(-320 -210)`}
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
            const t =
              1 / Math.max(Math.abs(mx - b.x) / 76, Math.abs(my - b.y) / 27);
            const d =
              a === b
                ? `M${a.x - 30} ${a.y} c-65 -110 130 -110 65 -27`
                : `M${a.x} ${a.y} Q${mx} ${my} ${b.x + (mx - b.x) * t} ${b.y + (my - b.y) * t}`;
            return (
              <path
                key={key}
                d={d}
                className="arc"
                stroke={
                  group.some((x) => x.id === edge)
                    ? "var(--accent)"
                    : "var(--sub)"
                }
                markerEnd="url(#tip)"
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
                className={selected === n.id ? "chosen" : "node"}
              >
                <title>{n.path}</title>
                <rect x="-75" y="-26" width="150" height="52" rx="9" />
                <text textAnchor="middle" y="-3">
                  {name(n).length > 18 ? name(n).slice(0, 15) + "…" : name(n)}
                </text>
                <text textAnchor="middle" y="15" className="counts">
                  {n.fan_in ?? "N/A"} in · {n.fan_out ?? "N/A"} out
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </>
  );
}
