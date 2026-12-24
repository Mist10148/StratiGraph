import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  NotebookPen,
  ChevronLeft,
  ChevronRight,
  Network,
  Search,
} from "lucide-react";
import {
  api,
  count,
  fileName,
  useKept,
  useKeptScroll,
  useRequest,
  type Hit,
  type Site,
} from "./core";
import { Dependents } from "./dependents";
import { PaneTabs, Splitter } from "./panes";
import { Source } from "./source";
import { Empty, Known, Path, Problem } from "./ui";
import "./explorer.css";

type SearchResult =
  | { category: "path" | "definition" | "name_match"; hit: Hit }
  | { category: "reference"; path: string; target: string; site: Site };

const toHit = (row: SearchResult): Hit =>
  row.category === "reference"
    ? { file: row.site.source, path: row.path, reference: row.site }
    : row.hit;
const same = (a: Hit | undefined, b: Hit) =>
  a?.file === b.file &&
  a.entity === b.entity &&
  a.reference?.id === b.reference?.id;

const headings: Record<SearchResult["category"], string> = {
  definition: "Exact matches",
  name_match: "Names",
  path: "Files",
  reference: "Resolved references",
};
const modes = [
  ["matches", "Names"],
  ["files", "Files"],
  ["references", "References"],
] as const;
type Mode = (typeof modes)[number][0];
const noFilter = { path: "", kind: "", language: "" };
const panes = [
  ["results", "Results"],
  ["source", "Source"],
  ["uses", "What depends on this"],
] as const;

export function Explorer({
  repo,
  snapshot,
  hit,
  choose,
  languages,
  graph,
  wiki,
  note,
  reloadKey,
  back,
  forward,
}: {
  repo: string;
  snapshot: number;
  hit?: Hit;
  choose: (hit: Hit) => void;
  languages: string[];
  graph: () => void;
  wiki: () => void;
  note: () => void;
  reloadKey?: number;
  back?: () => void;
  forward?: () => void;
}) {
  const [query, setQuery] = useKept("find:" + repo, "");
  const [mode, setMode] = useKept<Mode>("find-in:" + repo, "matches");
  const [filter, setFilter] = useKept("find-only:" + repo, noFilter);
  const [page, setPage] = useKept("find-page:" + repo, 0);
  const [pane, setPane] = useKept<(typeof panes)[number][0]>(
    "pane:" + repo,
    hit ? "source" : "results",
  );
  const [matches, setMatches] = useState<boolean>();
  const frame = useRef<HTMLDivElement>(null);
  const request = JSON.stringify({ query, page, mode, ...filter });
  const [answer, setAnswer] = useState<{
    request: string;
    rows?: SearchResult[];
    error?: string;
  }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    const asked = JSON.parse(request);
    if (asked.mode !== "matches") asked.kind = "";
    const timer = setTimeout(
      () =>
        api<SearchResult[]>(repo, "workspace_search", {
          snapshot,
          filter: asked,
        }).then(
          (rows) => live && setAnswer({ request, rows }),
          (e) => live && setAnswer({ request, error: String(e) }),
        ),
      120,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [repo, snapshot, request, attempt]);
  const current = answer?.request === request;
  // Earlier results stay in place while the next ones load.
  const rows = answer?.rows?.slice(0, 25) ?? [];
  const asked = answer && JSON.parse(answer.request).query.trim();
  const more = (answer?.rows?.length ?? 0) > 25;
  const list = useKeptScroll<HTMLDivElement>("results:" + repo, !!answer);
  const filters = Object.values(filter).filter(Boolean).length;
  const change = (next: Partial<typeof filter>) => {
    setFilter((old) => ({ ...old, ...next }));
    setPage(0);
  };
  const pick = (next: Hit) => {
    choose(next);
    setPane("source");
  };
  const symbol = hit?.symbol;
  const span = hit?.reference?.span ?? symbol?.span;
  return (
    <div className="explorer" data-pane={pane} ref={frame}>
      <PaneTabs panes={panes} value={pane} onChange={setPane} />
      <section className="results" aria-label="Find">
        <div className="search">
          <Search aria-hidden="true" />
          <input
            type="search"
            maxLength={128}
            aria-label="Find a symbol or file"
            placeholder="Symbol or file"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <div className="segments" role="group" aria-label="Look in">
          {modes.map(([value, label]) => (
            <button
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                setPage(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <details className="filters" open={!!filters || undefined}>
          <summary>
            Filters{" "}
            {!!filters && <span className="limit">{filters} active</span>}
          </summary>
          <label className="field">
            Path contains
            <input
              value={filter.path}
              maxLength={128}
              onChange={(e) => change({ path: e.target.value })}
            />
          </label>
          <label className="field">
            Language
            <select
              value={filter.language}
              onChange={(e) => change({ language: e.target.value })}
            >
              <option value="">All languages</option>
              {languages.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          {mode === "matches" && (
            <label className="field">
              Kind of symbol
              <input
                value={filter.kind}
                maxLength={32}
                placeholder="function, struct, test"
                onChange={(e) => change({ kind: e.target.value })}
              />
            </label>
          )}
          {!!filters && (
            <button onClick={() => change(noFilter)}>Clear filters</button>
          )}
        </details>
        <p className="visually-hidden" role="status">
          {!current
            ? "Searching"
            : answer.error
              ? ""
              : rows.length
                ? `${rows.length} results on page ${page + 1}`
                : "No matches"}
        </p>
        <div className="found" ref={list} aria-busy={!current}>
          {current && answer.error ? (
            <Problem error={answer.error}>
              <button onClick={() => retry((n) => n + 1)}>Try again</button>
            </Problem>
          ) : current && !rows.length ? (
            <div className="none">
              <strong>No matches</strong>
              <p className="muted">
                {filters
                  ? "The filters may hide it."
                  : mode === "references"
                    ? "References are only resolved for Rust."
                    : "Files that were skipped or failed cannot be found here."}
              </p>
              {!!filters && (
                <button onClick={() => change(noFilter)}>Clear filters</button>
              )}
            </div>
          ) : (
            rows.map((row, i) => {
              const result = toHit(row);
              return (
                <div
                  key={`${row.category}${result.file}:${result.entity ?? result.reference?.id ?? "file"}`}
                >
                  {/* Without a search, results are listed file by file. */}
                  {!!asked && rows[i - 1]?.category !== row.category && (
                    <h2>{headings[row.category]}</h2>
                  )}
                  <button
                    className="quiet result"
                    aria-pressed={same(hit, result)}
                    onClick={() => pick(result)}
                  >
                    {result.symbol ? (
                      <>
                        <span>
                          <b className="mono">{result.symbol.qualified}</b>{" "}
                          <span className="muted">{result.symbol.kind}</span>
                        </span>
                        <Path path={result.path} />
                      </>
                    ) : (
                      <>
                        <Path path={result.path} />
                        {row.category === "reference" && (
                          <span className="muted">
                            <code>{row.site.name.split("::").at(-1)}</code> in{" "}
                            {fileName(row.target)}, line {row.site.span.line}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
          {(page > 0 || more) && (
            <div className="pager">
              <button
                className="quiet icon"
                aria-label="Previous results"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <span>Page {page + 1}</span>
              <button
                className="quiet icon"
                aria-label="More results"
                disabled={!more || !current}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        {hit && (
          <Outline repo={repo} snapshot={snapshot} hit={hit} pick={pick} />
        )}
      </section>
      <Splitter
        label="Width of the results"
        name="results"
        frame={frame}
        side="left"
        initial={232}
        min={180}
        max={420}
      />
      <section className="reader" aria-label="Source">
        {!hit ? (
          <Empty title="Choose a symbol or file">
            Its exact source opens here, with everything that depends on it
            beside it.
          </Empty>
        ) : (
          <>
            <div className="pane-head">
              <button
                className="quiet icon"
                aria-label="Back to the previous selection"
                title="Back, Alt + Left"
                disabled={!back}
                onClick={back}
              >
                <ArrowLeft aria-hidden="true" />
              </button>
              {forward && (
                <button
                  className="quiet icon"
                  aria-label="Forward to the next selection"
                  title="Forward, Alt + Right"
                  onClick={forward}
                >
                  <ArrowRight aria-hidden="true" />
                </button>
              )}
              <Path path={hit.path} />
              {matches && <Known as="observed">Matches the scan</Known>}
              <span className="spacer" />
              <button
                className="quiet"
                aria-label="Show on map"
                title="Show on map"
                onClick={graph}
              >
                <Network aria-hidden="true" />
                <span>Show on map</span>
              </button>
              <button
                className="quiet"
                aria-label="Open the guide to this file"
                title="Open the guide to this file"
                onClick={wiki}
              >
                <BookOpen aria-hidden="true" />
                <span>Guide</span>
              </button>
              <button
                className="quiet"
                aria-label="Add to a new note"
                title="Add to a new note"
                onClick={note}
              >
                <NotebookPen aria-hidden="true" />
                <span>Add to note</span>
              </button>
            </div>
            <Source
              key={`${hit.file}-${hit.entity}-${hit.reference?.id}`}
              repo={repo}
              snapshot={snapshot}
              hit={hit}
              onState={setMatches}
            />
            <p className="where">
              <b className="mono">
                {symbol?.qualified ?? hit.reference?.name ?? fileName(hit.path)}
              </b>
              <span>
                {symbol?.kind ??
                  (hit.reference
                    ? `resolved ${hit.reference.kind.toLowerCase()}, rule ${hit.reference.rule}`
                    : "file")}
              </span>
              {span && (
                <span>
                  line {count(span.line)}, column {span.column}, bytes [
                  {span.start}, {span.end})
                </span>
              )}
              <Known as="observed" />
            </p>
          </>
        )}
      </section>
      {hit && (
        <>
          <Splitter
            label="Width of what depends on this"
            name="uses"
            frame={frame}
            side="right"
            initial={280}
            min={220}
            max={520}
          />
          <Dependents
            repo={repo}
            worktree={snapshot}
            hit={hit}
            reloadKey={reloadKey}
          />
        </>
      )}
    </div>
  );
}

function Outline({
  repo,
  snapshot,
  hit,
  pick,
}: {
  repo: string;
  snapshot: number;
  hit: Hit;
  pick: (hit: Hit) => void;
}) {
  const guide = useRequest<{ declarations: Hit[]; more_declarations: boolean }>(
    repo,
    "wiki_file",
    { snapshot, file: hit.file },
  );
  const rows = guide.value?.declarations ?? [];
  return (
    <section className="outline" aria-label={`In ${fileName(hit.path)}`}>
      <h2>In this file</h2>
      {guide.error && <Problem error={guide.error} />}
      {guide.value && !rows.length && (
        <p className="muted">No declarations were found.</p>
      )}
      {rows.map((row) => (
        <button
          key={row.entity}
          className="quiet"
          aria-pressed={row.entity === hit.entity}
          onClick={() => pick(row)}
        >
          <b className="mono">{row.symbol!.qualified}</b>
          <span className="muted">{row.symbol!.kind}</span>
          <span className="muted end">{row.symbol!.span.line}</span>
        </button>
      ))}
      {guide.value?.more_declarations && (
        <p className="limit">Only the first {rows.length} are listed.</p>
      )}
    </section>
  );
}
