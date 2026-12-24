import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  FileSearch,
  Minus,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import {
  count,
  fileName,
  measured,
  plural,
  useKept,
  useRequest,
  type Context,
  type Hit,
  type Site,
} from "./core";
import type { ImpactReport } from "./evolution";
import { box, fit, layered, type MapLayout, type View } from "./layout";
import { Splitter } from "./panes";
import { Menu } from "./shell";
import { Evidence } from "./source";
import { useView } from "./structure";
import { recordTiming } from "./telemetry";
import { Caution, Empty, Incomplete, Path, Problem } from "./ui";
import "./architecture.css";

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
  total?: number;
  definitions: string;
  limitations: string;
};
const views = [
  ["map", "Map"],
  ["around", "Around one file"],
  ["list", "List"],
] as const;
type ViewName = (typeof views)[number][0];
const start = {
  depth: 1,
  nodes: 80,
  edges: 150,
  kind: "",
  direction: "both",
  package: "",
  path: "",
};
type Filter = typeof start;
const how: Record<string, string> = { Calls: "calls", Imports: "imports" };
const doing = (site: Site) => how[site.kind] ?? site.kind.toLowerCase();

export function Architecture({
  anchor,
  select,
  openFile,
  ...ctx
}: Context & {
  anchor?: Hit;
  select: (hit: Hit) => void;
  openFile: (hit: Hit) => void;
}) {
  const [filter, setFilter] = useKept<Filter>("map:" + ctx.repo, start);
  const [view, setView] = useKept<ViewName>("map-view:" + ctx.repo, "map");
  const [link, setLink] = useState<{ from: number; to: number }>();
  const frame = useRef<HTMLDivElement>(null);
  const pathInput = useRef<HTMLInputElement>(null);
  const around = view === "around" && !!anchor;
  const change = (next: Partial<Filter>) =>
    setFilter((old) => ({ ...old, ...next }));
  const { result, error, reload } = useView<MapData>(
    ctx,
    around
      ? { ...filter, center: anchor.file, kind: filter.kind || null }
      : {
          ...filter,
          depth: 1,
          overview: true,
          direction: "both",
          kind: filter.kind || null,
        },
    around ? "Neighborhood" : "Repository",
  );
  // Keep the last map on screen while the next one loads.
  const kept = useRef<{ around: boolean; data: MapData }>(undefined);
  if (result) kept.current = { around, data: result };
  const data =
    result ?? (kept.current?.around === around ? kept.current.data : undefined);
  const current = data?.nodes.find(({ id }) => id === anchor?.file);
  const active = (["kind", "package", "path"] as const).filter(
    (key) => filter[key],
  ).length;
  const choose = (node: { id: number; path: string }) => {
    setLink(undefined);
    select(
      anchor?.file === node.id ? anchor : { file: node.id, path: node.path },
    );
  };
  const clear = () => {
    change({ path: "", package: "", kind: "" });
    pathInput.current?.focus();
  };
  return (
    <div className="arch" ref={frame}>
      <section className="arch-main" aria-label="Map">
        <div className="pane-head">
          <div className="segments" role="group" aria-label="View">
            {views.map(([value, label]) => (
              <button
                key={value}
                aria-pressed={view === value}
                disabled={value === "around" && !anchor}
                title={
                  value === "around" && !anchor
                    ? "Choose a file on the map first"
                    : undefined
                }
                onClick={() => setView(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            ref={pathInput}
            type="search"
            className="arch-path"
            aria-label="Only files whose path contains"
            placeholder="Path contains"
            maxLength={128}
            value={filter.path}
            onChange={(e) => change({ path: e.target.value })}
          />
          <Menu
            label={active ? `Filters, ${active} active` : "Filters"}
            className="quiet"
            trigger={
              <>
                <SlidersHorizontal aria-hidden="true" /> Filters
                {!!active && <span className="limit">{active} active</span>}
              </>
            }
          >
            <div className="arch-options">
              <Pick
                label="Links"
                value={filter.kind}
                onChange={(kind) => change({ kind })}
                options={[
                  ["", "Calls and imports"],
                  ["Calls", "Calls"],
                  ["Imports", "Imports"],
                ]}
              />
              <Pick
                label="Package"
                value={filter.package}
                onChange={(value) => change({ package: value })}
                options={[
                  ["", "All packages"],
                  ...(data?.packages ?? []).map(
                    (name) => [name, name === "." ? "Root" : name] as const,
                  ),
                ]}
              />
              {around && (
                <>
                  <Pick
                    label="Direction"
                    value={filter.direction}
                    onChange={(direction) => change({ direction })}
                    options={[
                      ["both", "Used by and uses"],
                      ["in", "Used by"],
                      ["out", "Uses"],
                    ]}
                  />
                  <Pick
                    label="Steps away"
                    value={String(filter.depth)}
                    onChange={(depth) => change({ depth: +depth })}
                    options={[1, 2, 3, 4, 5].map((n) => [`${n}`, `${n}`])}
                  />
                </>
              )}
              <Pick
                label="Most files shown"
                value={String(filter.nodes)}
                onChange={(nodes) => change({ nodes: +nodes })}
                options={[4, 12, 24, 48, 80].map((n) => [`${n}`, `${n}`])}
              />
              <Pick
                label="Most links shown"
                value={String(filter.edges)}
                onChange={(edges) => change({ edges: +edges })}
                options={[8, 24, 50, 100, 150].map((n) => [`${n}`, `${n}`])}
              />
              <button onClick={() => setFilter(start)}>Use the defaults</button>
            </div>
          </Menu>
        </div>
        {error ? (
          <Problem error={error}>
            <button onClick={reload}>Try again</button>
          </Problem>
        ) : !data ? (
          <p className="loading" role="status">
            Loading the map…
          </p>
        ) : !data.nodes.length ? (
          <Empty
            title="No matching files"
            action={<button onClick={clear}>Clear filters</button>}
          >
            Nothing in this scan matches the filters.
          </Empty>
        ) : view === "list" ? (
          <Lists ctx={ctx} data={data} filter={filter} choose={choose} />
        ) : around && data.center !== null ? (
          <Around
            data={data}
            center={data.center}
            depth={filter.depth}
            direction={filter.direction}
            choose={choose}
            expand={
              filter.depth < 5
                ? () => change({ depth: filter.depth + 1 })
                : undefined
            }
          />
        ) : (
          <Canvas
            ctx={ctx}
            data={data}
            selected={current?.id}
            link={link}
            choose={choose}
            inspect={setLink}
            list={() => setView("list")}
          />
        )}
        {data && view === "map" && data.truncated && <Limit data={data} />}
      </section>
      <Splitter
        label="Width of the file details"
        name="inspector"
        frame={frame}
        side="right"
        initial={280}
        min={220}
        max={480}
      />
      <aside className="arch-side" aria-label="Selected file">
        {!anchor ? (
          <Empty title="No file selected">
            Choose a file on the map to see what uses it and what it uses.
          </Empty>
        ) : (
          <Inspector
            ctx={ctx}
            anchor={anchor}
            data={data}
            node={current}
            link={link}
            choose={choose}
            open={() => openFile(anchor)}
            clearLink={() => setLink(undefined)}
          />
        )}
      </aside>
    </div>
  );
}

/** What the file and link limits left out. */
function Limit({ data }: { data: MapData }) {
  const files = data.filtered_files ?? data.nodes.length;
  const links = data.filtered_links ?? data.edges.length;
  const pairs = new Set(data.edges.map((s) => `${s.source}:${s.target}`));
  // The engine only lists repeated uses once every pair of files is included.
  const whole = files === data.nodes.length && pairs.size < data.edges.length;
  return whole ? (
    <p className="arch-note muted">
      Every linked pair of files is drawn. {count(data.edges.length)} of{" "}
      {count(links)} single uses are listed.
    </p>
  ) : (
    <p className="arch-note limit" role="status">
      Showing {count(data.nodes.length)} of {count(files)} files and{" "}
      {count(data.edges.length)} of {count(links)} links. Filter by path or
      package to see the rest, or use the list.
    </p>
  );
}

function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Links grouped by the file on the other end. */
function neighbors(data: MapData, id: number, side: "in" | "out") {
  const groups = new Map<number, Site[]>();
  for (const site of data.edges) {
    const other = side === "in" ? site.source : site.target;
    if ((side === "in" ? site.target : site.source) !== id) continue;
    if (other === null || other === id) continue;
    groups.set(other, [...(groups.get(other) ?? []), site]);
  }
  const files = new Map(data.nodes.map((node) => [node.id, node]));
  return [...groups]
    .flatMap(([other, sites]) => {
      const node = files.get(other);
      return node ? [{ node, sites }] : [];
    })
    .sort((a, b) => a.node.path.localeCompare(b.node.path));
}

function Inspector({
  ctx,
  anchor,
  node,
  data,
  link,
  choose,
  open,
  clearLink,
}: {
  ctx: Context;
  anchor: Hit;
  node?: Node;
  data?: MapData;
  link?: { from: number; to: number };
  choose: (node: { id: number; path: string }) => void;
  open: () => void;
  clearLink: () => void;
}) {
  const impact = useRequest<ImpactReport>(ctx.repo, "impact", {
    snapshot: ctx.snapshot,
    path: anchor.path,
    limits: { depth: 12, results: 200 },
  });
  const uses = impact.value;
  const direct = uses?.consumers.filter((row) => row.distance === 1).length;
  const more = uses?.truncated ? "+" : "";
  const chosen =
    link && data
      ? data.edges.filter(
          (site) => site.source === link.from && site.target === link.to,
        )
      : [];
  const pathOf = (id: number) =>
    data?.nodes.find((entry) => entry.id === id)?.path ?? "";
  const { complexity, physical, ...others } = node?.metrics ?? {};
  return (
    <>
      <h2>
        <Path path={anchor.path} />
      </h2>
      <button className="primary wide" onClick={open}>
        <FileSearch aria-hidden="true" /> Read source
      </button>
      <dl className="facts">
        <div>
          <dt>Files that use it</dt>
          <dd>
            {uses ? (
              <>
                {count(uses.consumers.length)}
                {more},{" "}
                <span className="muted">
                  {count(direct!)}
                  {more} directly
                </span>
              </>
            ) : impact.error ? (
              "Unavailable"
            ) : (
              "…"
            )}
          </dd>
        </div>
        {node && (
          <>
            <div>
              <dt>Lines</dt>
              <dd>{measured(physical)}</dd>
            </div>
            <div>
              <dt>Approx. complexity</dt>
              <dd>{measured(complexity)}</dd>
            </div>
          </>
        )}
      </dl>
      {uses && (
        <Incomplete
          unresolved={uses.unresolved}
          total={uses.resolved + uses.unresolved}
        />
      )}
      {!!chosen.length && (
        <section className="chosen-link">
          <h3>
            {fileName(pathOf(link!.from))} uses {fileName(pathOf(link!.to))}
          </h3>
          {chosen.map((site) => (
            <LinkEvidence
              key={site.id}
              ctx={ctx}
              site={site}
              path={pathOf(site.source)}
              target={pathOf(site.target!)}
            />
          ))}
          <button className="link" onClick={clearLink}>
            Close
          </button>
        </section>
      )}
      {data && node ? (
        <>
          <Links
            title="Used by"
            rows={neighbors(data, node.id, "in")}
            {...{ ctx, choose }}
          />
          <Links
            title="Uses"
            from={node.path}
            rows={neighbors(data, node.id, "out")}
            {...{ ctx, choose }}
          />
          {data.truncated && (
            <p className="muted">Only links in the current view are listed.</p>
          )}
          <details className="fold">
            <summary>All measurements and limits</summary>
            <dl className="facts">
              <Fact name="Language">{node.language}</Fact>
              <Fact name="Package">
                {node.package === "." ? "Root" : node.package}
              </Fact>
              <Fact name="Files that import it">{measured(node.fan_in)}</Fact>
              <Fact name="Files it imports">{measured(node.fan_out)}</Fact>
              {Object.entries(others).map(([name, value]) => (
                <Fact
                  key={name}
                  name={`${name[0].toUpperCase()}${name.slice(1)} lines`}
                >
                  {measured(value)}
                </Fact>
              ))}
            </dl>
            <p className="muted">
              {data.projection}. {data.definitions}. {data.limitations}
            </p>
          </details>
        </>
      ) : (
        data && (
          <Caution title="Not in this view.">
            The filters or the file limit leave this file out.
          </Caution>
        )
      )}
    </>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

function LinkEvidence({
  ctx,
  site,
  path,
  target,
}: {
  ctx: Context;
  site: Site;
  path: string;
  target: string;
}) {
  const found = site.candidates[0];
  return (
    <p>
      {doing(site)} <code>{site.name.split("::").at(-1)}</code>{" "}
      <Evidence ctx={ctx} site={site} path={path} label="Use," />{" "}
      {found && (
        <Evidence
          ctx={ctx}
          site={{ ...site, source: site.target!, span: found.span }}
          path={target}
          label="Definition,"
        />
      )}
    </p>
  );
}

function Links({
  ctx,
  title,
  rows,
  from,
  choose,
}: {
  ctx: Context;
  title: string;
  /** The file that holds the use, when it is the same for every row. */
  from?: string;
  rows: ReturnType<typeof neighbors>;
  choose: (node: Node) => void;
}) {
  return (
    <section>
      <h3>
        {title} <span className="muted">{count(rows.length)}</span>
      </h3>
      {!rows.length && (
        <p className="muted">No resolved links in this direction.</p>
      )}
      <ul className="link-list">
        {rows.map(({ node, sites }) => (
          <li key={node.id}>
            <button className="quiet" onClick={() => choose(node)}>
              <Path path={node.path} />
            </button>
            {sites.slice(0, 3).map((site) => (
              <span key={site.id} className="link-how">
                <span className="muted">
                  {doing(site)} <code>{site.name.split("::").at(-1)}</code>
                </span>
                <Evidence
                  ctx={ctx}
                  site={site}
                  path={from ?? node.path}
                  label=""
                />
              </span>
            ))}
            {sites.length > 3 && (
              <span className="muted link-how">
                and {plural(sites.length - 3, "more link")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The files one step, two steps and more away from one file. */
function Around({
  data,
  center,
  depth,
  direction,
  choose,
  expand,
}: {
  data: MapData;
  center: number;
  depth: number;
  direction: string;
  choose: (node: Node) => void;
  expand?: () => void;
}) {
  const files = new Map(data.nodes.map((node) => [node.id, node]));
  const reach = (side: "in" | "out") => {
    const seen = new Set([center]);
    const levels: { node: Node; sites: Site[] }[][] = [];
    let edge = [center];
    while (edge.length && levels.length < depth) {
      const found = new Map<number, Site[]>();
      for (const id of edge)
        for (const { node, sites } of neighbors(data, id, side))
          if (!seen.has(node.id))
            found.set(node.id, [...(found.get(node.id) ?? []), ...sites]);
      edge = [...found.keys()];
      edge.forEach((id) => seen.add(id));
      if (found.size)
        levels.push(
          [...found].map(([id, sites]) => ({ node: files.get(id)!, sites })),
        );
    }
    return levels;
  };
  const me = files.get(center)!;
  const column = (side: "in" | "out", title: string) => {
    const levels = reach(side);
    const total = levels.reduce((sum, level) => sum + level.length, 0);
    return (
      <section className="around-column">
        <h2>
          {title} <span className="muted">{count(total)}</span>
        </h2>
        {(direction === "in" && side === "out") ||
        (direction === "out" && side === "in") ? (
          <p className="muted">Hidden by the direction filter.</p>
        ) : (
          !total && (
            <p className="muted">No resolved links in this direction.</p>
          )
        )}
        {levels.map((level, i) => (
          <div key={i}>
            {i > 0 && <h3>{i + 1} steps away</h3>}
            {level.map(({ node, sites }) => (
              <button
                key={node.id}
                className="file-card"
                onClick={() => choose(node)}
              >
                <Path path={node.path} />
                <span className="muted">
                  {plural(sites.length, "link")}, first at line{" "}
                  {Math.min(...sites.map((site) => site.span.line))}
                </span>
              </button>
            ))}
          </div>
        ))}
      </section>
    );
  };
  return (
    <div className="around">
      <div className="around-columns">
        {column("in", "Used by")}
        <ArrowRight className="around-arrow" aria-label="uses" />
        <section className="around-column">
          <h2>This file</h2>
          <div className="file-card me">
            <Path path={me.path} />
            <span>
              {measured(me.metrics.physical)} lines, approx. complexity{" "}
              {measured(me.metrics.complexity)}
            </span>
          </div>
          {expand && (
            <button onClick={expand}>
              <Plus aria-hidden="true" /> One step further
            </button>
          )}
        </section>
        <ArrowRight className="around-arrow" aria-label="uses" />
        {column("out", "Uses")}
      </div>
      {data.truncated && (
        <p className="limit">
          More files are further away, or a limit was reached. Add a step or
          raise the limits under Filters.
        </p>
      )}
    </div>
  );
}

const listModes = [
  ["view", "On the map"],
  ["files", "All files"],
  ["links", "All links"],
] as const;
function Lists({
  ctx,
  data,
  filter,
  choose,
}: {
  ctx: Context;
  data: MapData;
  filter: Filter;
  choose: (node: { id: number; path: string }) => void;
}) {
  const [mode, setMode] = useKept<(typeof listModes)[number][0]>(
    "map-list:" + ctx.repo,
    "files",
  );
  const scope = JSON.stringify([filter.path, filter.package, filter.kind]);
  const [at, setAt] = useState({ scope, page: 0 });
  const page = at.scope === scope ? at.page : 0;
  return (
    <div className="lists">
      <div className="row">
        <div className="segments" role="group" aria-label="List">
          {listModes.map(([value, label]) => (
            <button
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                setAt({ scope, page: 0 });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {mode === "view" ? (
        <>
          <FileTable rows={data.nodes} choose={choose} />
          <LinkTable
            ctx={ctx}
            rows={data.edges.map((site) => ({
              site,
              source: data.nodes.find(({ id }) => id === site.source)!.path,
              target: data.nodes.find(({ id }) => id === site.target)!.path,
            }))}
          />
        </>
      ) : (
        <Browse
          key={mode + scope}
          ctx={ctx}
          mode={mode}
          filter={filter}
          page={page}
          setPage={(page) => setAt({ scope, page })}
          choose={choose}
        />
      )}
    </div>
  );
}

type BrowseData = {
  count: number;
  page_size: number;
  file_page?: Node[];
  link_page?: { site: Site; source: string; target: string }[];
};
function Browse({
  ctx,
  mode,
  filter,
  page,
  setPage,
  choose,
}: {
  ctx: Context;
  mode: "files" | "links";
  filter: Filter;
  page: number;
  setPage: (page: number) => void;
  choose: (node: { id: number; path: string }) => void;
}) {
  const { result, error, reload } = useView<BrowseData>(ctx, {
    path: filter.path,
    package: filter.package,
    kind: filter.kind || null,
    overview: true,
    direction: "both",
    graph_browse: mode,
    page,
  });
  const pages = result ? Math.ceil(result.count / result.page_size) : 0;
  if (error)
    return (
      <Problem error={error}>
        <button onClick={reload}>Try again</button>
      </Problem>
    );
  return (
    <>
      <div className="row">
        <span role="status" className="muted">
          {!result
            ? "Loading…"
            : result.count
              ? `${plural(result.count, mode.slice(0, -1))}, page ${page + 1} of ${pages}`
              : `No matching ${mode}.`}
        </span>
        {(pages > 1 || page > 0) && (
          <>
            <button disabled={!page} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button
              disabled={page + 1 >= pages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </>
        )}
      </div>
      {!!result?.file_page?.length && (
        <FileTable rows={result.file_page} choose={choose} />
      )}
      {!!result?.link_page?.length && (
        <LinkTable ctx={ctx} rows={result.link_page} />
      )}
    </>
  );
}

function FileTable({
  rows,
  choose,
}: {
  rows: Node[];
  choose: (node: Node) => void;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">File</th>
            <th scope="col">Language</th>
            <th scope="col" className="num">
              Imported by
            </th>
            <th scope="col" className="num">
              Imports
            </th>
            <th scope="col" className="num">
              Lines
            </th>
            <th scope="col" className="num">
              Approx. complexity
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((node) => (
            <tr key={node.id}>
              <th scope="row">
                <button className="link" onClick={() => choose(node)}>
                  <Path path={node.path} />
                </button>
              </th>
              <td>{node.language}</td>
              <td className="num">{measured(node.fan_in)}</td>
              <td className="num">{measured(node.fan_out)}</td>
              <td className="num">{measured(node.metrics.physical)}</td>
              <td className="num">{measured(node.metrics.complexity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinkTable({
  ctx,
  rows,
}: {
  ctx: Context;
  rows: { site: Site; source: string; target: string }[];
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">File</th>
            <th scope="col">Uses</th>
            <th scope="col">How</th>
            <th scope="col">Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ site, source, target }) => (
            <tr key={site.id}>
              <th scope="row">
                <Path path={source} />
              </th>
              <td>
                <Path path={target} />
              </td>
              <td>
                {doing(site)} <code>{site.name.split("::").at(-1)}</code>
              </td>
              <td>
                <Evidence ctx={ctx} site={site} path={source} label="" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function useLayout(ctx: Context, data: MapData) {
  const [done, setDone] = useState<{ data: MapData; map: MapLayout }>();
  const { repo, snapshot } = ctx;
  useEffect(() => {
    const input = {
      ids: [...data.nodes]
        .sort((a, b) => a.path.localeCompare(b.path))
        .map(({ id }) => id),
      links: data.edges.flatMap(({ source, target }) =>
        target === null ? [] : [[source, target] as [number, number]],
      ),
    };
    const timed = (elapsedMs: number | null) =>
      recordTiming(
        { repo, snapshot },
        {
          mode: "Repository",
          stage: "Graph layout",
          elapsedMs,
          outcome: elapsedMs === null ? "Failed" : "Completed",
          files: input.ids.length,
          links: input.links.length,
        },
      );
    // The map is small enough to arrange here if the worker cannot start.
    const fallback = () => {
      timed(null);
      setDone({ data, map: layered(input) });
    };
    let worker: Worker;
    try {
      worker = new Worker(new URL("./layout.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      fallback();
      return;
    }
    worker.onmessage = (
      event: MessageEvent<{ layout: MapLayout; elapsedMs: number }>,
    ) => {
      timed(event.data.elapsedMs);
      setDone({ data, map: event.data.layout });
      worker.terminate();
    };
    worker.onerror = () => {
      worker.terminate();
      fallback();
    };
    worker.postMessage(input);
    return () => worker.terminate();
  }, [data, repo, snapshot]);
  return done;
}

/** Below this size file names are hard to read, so the map scrolls instead. */
const readable = 0.72;

function Canvas({
  ctx,
  data: latest,
  selected,
  link,
  choose,
  inspect,
  list,
}: {
  ctx: Context;
  data: MapData;
  selected?: number;
  link?: { from: number; to: number };
  choose: (node: Node) => void;
  inspect: (link: { from: number; to: number }) => void;
  list: () => void;
}) {
  const done = useLayout(ctx, latest);
  const map = done?.map;
  const data = done?.data ?? latest;
  const holder = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const arrow = useId();
  const [panel, setPanel] = useState({ width: 0, height: 0 });
  const [moved, setMoved] = useState<{ map: MapLayout; view: View }>();
  const drag = useRef<{ x: number; y: number }>(null);
  useLayoutEffect(() => {
    const node = holder.current!;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setPanel({ width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const files = useMemo(
    () => new Map(data.nodes.map((node) => [node.id, node])),
    [data],
  );
  const places = useMemo(
    () => new Map(map?.files.map((place) => [place.id, place])),
    [map],
  );
  const whole = map ? fit(map, panel) : { z: 1, x: 0, y: 0 };
  const initial = (): View => {
    if (!map || whole.z >= readable) return whole;
    // Too large to read at once: start at the selected file.
    const at = places.get(selected ?? -1) ?? map.files.at(-1);
    const keep = (from: number, size: number, room: number) =>
      size * readable <= room - 40
        ? (room - size * readable) / 2
        : Math.max(
            room - 20 - size * readable,
            Math.min(20, room / 2 - from * readable),
          );
    return {
      z: readable,
      x: keep((at?.x ?? 0) + box.width / 2, map.width, panel.width),
      y: keep(at?.y ?? 0, map.height, panel.height),
    };
  };
  const view = moved && moved.map === map ? moved.view : initial();
  const set = (next: View) => map && setMoved({ map, view: next });
  const scale = (
    factor: number,
    at = { x: panel.width / 2, y: panel.height / 2 },
  ) => {
    const z = Math.max(0.1, Math.min(4, view.z * factor));
    const ratio = z / view.z;
    set({
      z,
      x: at.x - (at.x - view.x) * ratio,
      y: at.y - (at.y - view.y) * ratio,
    });
  };
  const latestScale = useRef(scale);
  latestScale.current = scale;
  useEffect(() => {
    const node = holder.current!;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      const area = node.getBoundingClientRect();
      const pixels =
        event.deltaY *
        (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 420 : 1);
      latestScale.current(
        Math.exp(-Math.max(-200, Math.min(200, pixels)) / 400),
        { x: event.clientX - area.left, y: event.clientY - area.top },
      );
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, []);
  const users = useMemo(() => {
    const result = new Map<number, number>();
    for (const { from, to } of map?.routes ?? [])
      result.set(to, (result.get(to) ?? 0) + 1);
    return result;
  }, [map]);
  const near = new Set(
    map?.routes.flatMap(({ from, to }) =>
      from === selected ? [to] : to === selected ? [from] : [],
    ),
  );
  /** Arrow keys on a file move to the closest file in that direction. */
  function walk(e: KeyboardEvent, id: number) {
    const turn = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[e.key];
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      choose(files.get(id)!);
      return;
    }
    if (!turn || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const from = places.get(id)!;
    let best: { id: number; far: number } | undefined;
    for (const to of map!.files) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const ahead = dx * turn[0] + dy * turn[1];
      if (ahead <= 1 || (turn[1] && Math.abs(dx) > 1)) continue;
      const far = ahead + 2 * Math.abs(dx * turn[1] + dy * turn[0]);
      if (!best || far < best.far) best = { id: to.id, far };
    }
    if (!best) return;
    const to = places.get(best.id)!;
    const x = to.x * view.z + view.x;
    const y = to.y * view.z + view.y;
    const right = panel.width - box.width * view.z - 12;
    const bottom = panel.height - box.height * view.z - 12;
    if (x < 12 || y < 12 || x > right || y > bottom)
      set({
        ...view,
        x: view.x + Math.max(12, Math.min(right, x)) - x,
        y: view.y + Math.max(12, Math.min(bottom, y)) - y,
      });
    svg.current
      ?.querySelector<SVGGElement>(`[data-file="${best.id}"]`)
      ?.focus({ preventScroll: true });
  }
  const entry =
    selected !== undefined && places.has(selected)
      ? selected
      : map?.files[0]?.id;
  const other = map
    ? map.alone.filter((id) => files.get(id)?.language !== "Rust").length
    : 0;
  return (
    <>
      <div className="map" ref={holder}>
        {!map ? (
          <p className="loading" role="status">
            Arranging files…
          </p>
        ) : !map.files.length ? (
          <Empty
            title="No links to draw"
            action={<button onClick={list}>List the files</button>}
          >
            None of these files has a resolved link to another. Links are only
            resolved for Rust.
          </Empty>
        ) : (
          <>
            <svg
              ref={svg}
              className="network"
              tabIndex={0}
              role="group"
              aria-label={`Map of ${map.files.length} files. Files on the left use files on the right. Arrow keys move the map, plus and minus zoom, zero shows everything. Press Tab to reach the files.`}
              onKeyDown={(e) => {
                if (e.altKey || e.ctrlKey || e.metaKey) return;
                if (e.key.startsWith("Arrow")) {
                  e.preventDefault();
                  set({
                    ...view,
                    x:
                      view.x +
                      (e.key === "ArrowLeft"
                        ? 40
                        : e.key === "ArrowRight"
                          ? -40
                          : 0),
                    y:
                      view.y +
                      (e.key === "ArrowUp"
                        ? 40
                        : e.key === "ArrowDown"
                          ? -40
                          : 0),
                  });
                } else if (["+", "=", "-", "0"].includes(e.key)) {
                  e.preventDefault();
                  if (e.key === "0") set(whole);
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
                set({
                  ...view,
                  x: view.x + e.clientX - drag.current.x,
                  y: view.y + e.clientY - drag.current.y,
                });
                drag.current = { x: e.clientX, y: e.clientY };
              }}
              onLostPointerCapture={() => (drag.current = null)}
            >
              <defs>
                {["", "-on"].map((on) => (
                  <marker
                    key={on}
                    id={arrow + on}
                    viewBox="0 0 8 8"
                    refX="6"
                    refY="4"
                    markerWidth="7"
                    markerHeight="7"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path className={"tip" + on} d="M0 0L8 4L0 8z" />
                  </marker>
                ))}
              </defs>
              <g transform={`translate(${view.x} ${view.y}) scale(${view.z})`}>
                {[...map.routes]
                  .map((route) => ({
                    ...route,
                    on:
                      route.from === selected ||
                      route.to === selected ||
                      (route.from === link?.from && route.to === link?.to),
                  }))
                  .sort((a, b) => +a.on - +b.on)
                  .map(({ from, to, d, loop, on }) => (
                    <g
                      key={`${from}-${to}`}
                      className={`route${on ? " on" : ""}${loop ? " loop" : ""}${from === link?.from && to === link?.to ? " picked-link" : ""}`}
                      onClick={() => inspect({ from, to })}
                    >
                      <title>
                        {fileName(files.get(from)!.path)} uses{" "}
                        {fileName(files.get(to)!.path)}
                      </title>
                      <path className="route-hit" d={d} />
                      <path
                        className="route-line"
                        d={d}
                        markerEnd={`url(#${arrow}${on ? "-on" : ""})`}
                      />
                    </g>
                  ))}
                {map.files.map(({ id, x, y }) => {
                  const node = files.get(id)!;
                  const label = fileName(node.path);
                  const room = users.get(id) ? 15 : 18;
                  return (
                    <g
                      key={id}
                      data-file={id}
                      role="button"
                      tabIndex={id === entry ? 0 : -1}
                      aria-pressed={id === selected}
                      aria-label={`${node.path}, used by ${plural(users.get(id) ?? 0, "file")}`}
                      className={`file${id === selected ? " selected" : near.has(id) ? " near" : ""}`}
                      transform={`translate(${x} ${y})`}
                      onClick={() => choose(node)}
                      onKeyDown={(e) => walk(e, id)}
                    >
                      <title>{node.path}</title>
                      <rect width={box.width} height={box.height} rx="4" />
                      <text x="9" y={box.height / 2 + 4.5}>
                        {label.length > room
                          ? label.slice(0, room - 1) + "…"
                          : label}
                      </text>
                      {!!users.get(id) && (
                        <text
                          className="users"
                          x={box.width - 8}
                          y={box.height / 2 + 4.5}
                          textAnchor="end"
                        >
                          {users.get(id)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
            <div className="segments zoom" role="group" aria-label="Zoom">
              <button
                aria-label="Zoom out"
                disabled={view.z <= 0.1}
                onClick={() => scale(1 / 1.2)}
              >
                <Minus aria-hidden="true" />
              </button>
              <button
                aria-label={`Show the whole map, now at ${Math.round(view.z * 100)} percent`}
                title="Show the whole map (0)"
                onClick={() => set(whole)}
              >
                Fit
              </button>
              <button
                aria-label="Zoom in"
                disabled={view.z >= 4}
                onClick={() => scale(1.2)}
              >
                <Plus aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>
      {map && !!map.files.length && (
        <p className="arch-note">
          <span className="arch-legend">
            <ArrowRight aria-hidden="true" /> An arrow points to the file that
            is used. The number counts the files here that use it.
            {map.routes.some(({ loop }) => loop) &&
              " Dashed links close a loop."}
          </span>
          {!!map.alone.length && (
            <span>
              <b>
                {plural(map.alone.length, "file")}{" "}
                {map.alone.length === 1 ? "has" : "have"} no resolved links to
                other files and {map.alone.length === 1 ? "is" : "are"} not
                drawn.
              </b>{" "}
              {!!other &&
                `${count(other)} of them ${other === 1 ? "is" : "are"} not Rust, so links are not resolved. `}
              <button className="link" onClick={list}>
                List them
              </button>
            </span>
          )}
        </p>
      )}
    </>
  );
}
