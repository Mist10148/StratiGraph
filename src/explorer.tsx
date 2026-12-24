import { useEffect, useState } from "react";
import {
  BookOpen,
  Braces,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  GitPullRequest,
  Network,
  PanelRight,
  Search,
} from "lucide-react";
import { api, fileName, type Hit, type Site } from "./core";
import { Source } from "./source";

type SearchResult =
  | { category: "path" | "definition" | "name_match"; hit: Hit }
  | { category: "reference"; path: string; target: string; site: Site };

export function Explorer({
  repo,
  snapshot,
  graph,
  impact,
  hit,
  choose,
  languages,
  wiki,
}: {
  repo: string;
  snapshot: number;
  graph: (h: Hit) => void;
  impact: (h: Hit) => void;
  hit?: Hit;
  choose: (hit: Hit) => void;
  languages: string[];
  wiki: () => void;
}) {
  const [query, type] = useState(""),
    [page, move] = useState(0),
    [hits, show] = useState<SearchResult[]>(),
    [mode, setMode] = useState<"matches" | "files" | "references">("matches");
  const [path, setPath] = useState("");
  const [kind, setKind] = useState("");
  const [language, setLanguage] = useState("");
  const [error, warn] = useState(""),
    [inspect, toggle] = useState(true);
  useEffect(() => {
    let live = true;
    show(undefined);
    warn("");
    const timer = setTimeout(
      () =>
        api<SearchResult[]>(repo, "workspace_search", {
          snapshot,
          filter: {
            query,
            page,
            mode,
            path,
            kind: mode === "matches" ? kind : "",
            language,
          },
        })
          .then((r) => {
            if (live) show(r);
          })
          .catch((e) => {
            if (live) warn(String(e));
          }),
      150,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [repo, snapshot, query, page, mode, path, kind, language]);
  const rows = hits?.slice(0, 25) ?? [];
  const symbol = hit?.symbol;
  return (
    <div className="explorer">
      <div className="results">
        <div className="search">
          <Search />
          <input
            type="search"
            maxLength={128}
            aria-label="Search symbols or paths"
            placeholder="Symbol or path"
            value={query}
            onChange={(e) => {
              type(e.target.value);
              move(0);
            }}
          />
        </div>
        <div className="tabs search-modes">
          {(
            [
              ["matches", "Names"],
              ["files", "Paths"],
              ["references", "Resolved references"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                move(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <details className="workspace-filters">
          <summary>Search filters</summary>
          <label>
            Path contains
            <input
              value={path}
              maxLength={128}
              onChange={(e) => {
                setPath(e.target.value);
                move(0);
              }}
            />
          </label>
          <label>
            Language
            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                move(0);
              }}
            >
              <option value="">All languages</option>
              {languages.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            Symbol kind
            <input
              value={kind}
              disabled={mode !== "matches"}
              maxLength={32}
              placeholder="e.g. function"
              onChange={(e) => {
                setKind(e.target.value);
                move(0);
              }}
            />
          </label>
        </details>
        <div className="list" aria-label="Search results">
          {error ? (
            <p role="alert">{error}</p>
          ) : !hits ? (
            <p>Searching…</p>
          ) : !hits.length ? (
            <p>No matches. Try another name or check coverage.</p>
          ) : (
            rows.map((row) => {
              const result: Hit =
                row.category === "reference"
                  ? {
                      file: row.site.source,
                      path: row.path,
                      reference: row.site,
                    }
                  : row.hit;
              return (
                <button
                  key={
                    result.file +
                    ":" +
                    (result.entity ?? result.reference?.id ?? "file")
                  }
                  aria-pressed={
                    hit?.file === result.file &&
                    hit?.entity === result.entity &&
                    hit?.reference?.id === result.reference?.id
                  }
                  onClick={() => choose(result)}
                  title={result.path}
                >
                  {result.symbol || result.reference ? (
                    <Braces />
                  ) : (
                    <FileCode2 />
                  )}
                  <div>
                    <strong>
                      {result.symbol?.qualified ??
                        result.reference?.name ??
                        fileName(result.path)}
                    </strong>
                    <span>
                      {row.category === "definition"
                        ? "Exact definition"
                        : row.category === "name_match"
                          ? "Indexed name match"
                          : row.category === "reference"
                            ? "Resolved reference to " + row.target
                            : "Path match"}
                    </span>
                    <span>{result.path}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
        <div className="pager">
          <button
            aria-label="Previous"
            disabled={!page}
            onClick={() => move(page - 1)}
          >
            <ChevronLeft />
          </button>
          <span>Page {page + 1}</span>
          <span className="visually-hidden" role="status">
            {error
              ? ""
              : !hits
                ? "Searching…"
                : rows.length
                  ? `Page ${page + 1}, ${rows.length} search results`
                  : "No search matches"}
          </span>
          <button
            aria-label="Next"
            disabled={!hits || hits.length < 26}
            onClick={() => move(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="viewer">
        {!hit ? (
          <section className="center">
            <FileCode2 />
            <h2>Select a result</h2>
            <p>Inspect its source in read-only mode.</p>
          </section>
        ) : (
          <>
            <div className="path">
              <FileCode2 />
              <strong title={hit.path}>{hit.path}</strong>
              <div className="spacer" />
              <button onClick={wiki}>
                <BookOpen /> Wiki guide
              </button>
              <button onClick={() => graph(hit)}>
                <Network />
                File graph
              </button>
              <button onClick={() => impact(hit)}>
                <GitPullRequest /> Impact
              </button>
              <button
                aria-label="Toggle inspector"
                aria-pressed={inspect}
                onClick={() => toggle(!inspect)}
              >
                <PanelRight />
              </button>
            </div>
            <Source
              key={hit.file + "-" + hit.entity}
              repo={repo}
              snapshot={snapshot}
              hit={hit}
            />
            {inspect && (
              <div className="inspector">
                <b>
                  {symbol?.qualified ??
                    hit.reference?.name ??
                    fileName(hit.path)}
                </b>{" "}
                ·{" "}
                {hit.reference
                  ? "Resolved " +
                    hit.reference.kind +
                    " / " +
                    hit.reference.rule
                  : (symbol?.kind ?? "file")}{" "}
                · Observed{" "}
                {symbol && (
                  <span>
                    Line {symbol.span.line}, column {symbol.span.column} · Bytes
                    [{symbol.span.start}, {symbol.span.end})
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
