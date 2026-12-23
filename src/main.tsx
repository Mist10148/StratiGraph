import { Findings, Summary, type Site } from "./structure";
import { Architecture } from "./architecture";
import { GraphPerformance, ScanCharts } from "./diagnostics";
import { Evolution, Impact } from "./evolution";
import { Investigations } from "./investigations";
import { Metrics } from "./metrics";
import { ModelLab } from "./model-lab";
import { Wiki } from "./wiki";
import {
  Boxes,
  ChartNoAxesColumn,
  Network,
  ListChecks,
  NotebookPen,
  GitCompare,
  GitPullRequest,
  BookOpen,
  GitBranch,
} from "lucide-react";
import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import {
  Layers,
  LayoutDashboard,
  Files,
  Settings2,
  FolderOpen,
  Folder,
  RefreshCw,
  Sun,
  Moon,
  CheckCircle2,
  FileCode2,
  Braces,
  SkipForward,
  ArrowRight,
  Search,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Trash2,
  Database,
  Clock3,
  AlertTriangle,
  ScanLine,
  PanelRight,
  Square,
  LoaderCircle,
} from "lucide-react";
import { splitSource } from "./span";
import { highlightLines } from "./syntax";
import "./style.css";

type Config = {
  bytes: number;
  files: number;
  total: number;
  exclude: string[];
};
export type Report = {
  indexed: number;
  languages?: Record<
    string,
    {
      files: number;
      symbols: number;
      syntax_errors: number;
      unsupported_sites: number;
      failed: number;
    }
  >;
  symbols: number;
  failed: number;
  discovered: number;
  skipped: Record<string, number>;
  diagnostics: string[];
  elapsed_ms: number;
  truncated: boolean;
  refresh?: {
    reused: number;
    added: number;
    modified: number;
    removed: number;
    rename_candidates: number;
    fallback?: string;
  };
};
type Job = {
  job: number;
  repo: string;
  state: string;
  error?: string;
  report: Report;
  historical?: number;
  revision?: string;
};
type Snapshot = {
  id: number;
  created: number;
  config: Config;
  grammar: string;
  report: Report;
};
type Project = {
  repo: string;
  root: string;
  config: Config;
  snapshot?: Snapshot;
  event?: Job;
  defaults: Config;
  remote?: { url: string; label: string; branch: string };
};
export type Hit = {
  file: number;
  entity?: number;
  reference?: Site;
  path: string;
  symbol?: {
    name: string;
    kind: string;
    qualified: string;
    span: { line: number; column: number; start: number; end: number };
  };
};
const pages = [
  "Overview",
  "Explorer",
  "Architecture",
  "Analysis",
  "Impact",
  "Evolution",
  "ML Lab",
  "Wiki",
  "Settings",
  "Metrics",
  "Investigations",
];
const icons = [
  LayoutDashboard,
  Files,
  Network,
  ListChecks,
  GitPullRequest,
  GitCompare,
  Boxes,
  BookOpen,
  Settings2,
  ChartNoAxesColumn,
  NotebookPen,
];
const workspaceOrder = [0, 1, 7, 2, 3, 4, 5, 9, 10, 6, 8];
export function api<T>(
  repo: string | undefined,
  op: string,
  data: object = {},
) {
  return invoke<T>("request", { repo: repo ?? null, action: { op, ...data } });
}
function busy(job?: Job) {
  return !!job && ["scanning", "cancelling", "publishing"].includes(job.state);
}
const fileName = (p: string) => p.split(/[\\/]/).pop();
function App() {
  const [p, set] = useState<Project>();
  const [selection, setSelection] = useState<{
    repo: string;
    snapshot: number;
    hit: Hit;
  }>();
  const [selectionStatus, setSelectionStatus] = useState("");
  const [impactPath, setImpactPath] = useState<string>();
  const [revision, setRevision] = useState<string>();
  const [page, setPage] = useState(0);
  const [light, theme] = useState(localStorage.theme !== "dark");
  const [error, warn] = useState("");
  const [dismissedJob, dismissJob] = useState<number>();
  const [pending, wait] = useState(false);
  const version = useRef(0);
  const github = useRef<HTMLDialogElement>(null);
  const viewStart = useRef<HTMLHeadingElement>(null);
  const focusView = useRef(false);
  function go(next: number) {
    if (next === page) {
      viewStart.current?.focus();
      return;
    }
    focusView.current = true;
    setPage(next);
  }
  useLayoutEffect(() => {
    if (focusView.current) {
      focusView.current = false;
      viewStart.current?.focus();
    }
  }, [page]);
  const job = p?.event,
    snap = p?.snapshot,
    running = busy(job);
  const jobError = job?.job !== dismissedJob ? job?.error : undefined;
  const repo = p?.repo;
  const snapshot = snap?.id;
  const anchor =
    selection?.repo === repo && selection?.snapshot === snapshot
      ? selection?.hit
      : undefined;
  function focusFile(hit?: Hit) {
    setSelection(hit && repo && snapshot ? { repo, snapshot, hit } : undefined);
    setSelectionStatus("");
  }
  useEffect(() => {
    if (
      !selection ||
      selection.repo !== repo ||
      !snapshot ||
      selection.snapshot === snapshot
    )
      return;
    let active = true;
    const { path, symbol, reference } = selection.hit;
    setSelectionStatus("Matching the previous selection in this snapshot...");
    api<Hit | null>(repo, "workspace_selection", {
      snapshot,
      key: {
        path,
        qualified: symbol?.qualified ?? null,
        kind: symbol?.kind ?? null,
      },
    }).then(
      (hit) => {
        if (!active) return;
        setSelection(hit ? { repo, snapshot, hit } : undefined);
        setSelectionStatus(
          !hit
            ? "The selected file is unavailable in this snapshot."
            : (symbol && !hit.symbol) || reference
              ? "The previous evidence is unavailable. Showing its file."
              : "",
        );
      },
      () => {
        if (!active) return;
        setSelection(undefined);
        setSelectionStatus("The previous selection could not be matched.");
      },
    );
    return () => {
      active = false;
    };
  }, [repo, snapshot, selection]);
  async function act(op: string, data: object = {}) {
    const id = ++version.current;
    if (op !== "status") {
      wait(true);
      warn("");
    }
    try {
      const result = await api<Project | Job>(p?.repo, op, data);
      if (id !== version.current) return false;
      if (op === "start" || op === "refresh" || op === "index_revision") {
        set((old) => old && { ...old, event: result as Job });
        return true;
      }
      const next = result as Project;
      if (op === "pick" && next.repo !== p?.repo) go(0);
      if (op === "open_github") go(pages.indexOf("Wiki"));
      if (op === "disconnect_github") go(0);
      if (next.repo !== p?.repo || !next.snapshot) {
        focusFile(undefined);
        setImpactPath(undefined);
        setRevision(undefined);
      }
      set(next);
      return true;
    } catch (e) {
      if (id === version.current) warn(String(e));
      return false;
    } finally {
      if (id === version.current) wait(false);
    }
  }
  useEffect(() => {
    void act("status");
  }, []);
  useEffect(() => {
    if (pending) return;
    const sync = () => void act("status");
    const t = setTimeout(sync, running ? 200 : 1200);
    window.addEventListener("focus", sync);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focus", sync);
    };
  }, [p, pending, running]);
  useEffect(() => {
    document.documentElement.classList.toggle("light", light);
    localStorage.theme = light ? "light" : "dark";
  }, [light]);
  const pick = (
    <button
      className={p?.repo ? undefined : "primary"}
      disabled={pending || running}
      onClick={() => act("pick")}
    >
      <FolderOpen />
      Open folder
    </button>
  );
  const openGithub = (
    <button
      disabled={pending || running}
      onClick={() => github.current?.showModal()}
    >
      <GitBranch /> Open GitHub
    </button>
  );
  const scan = (
    <button
      className="primary"
      disabled={pending || running}
      onClick={() => act("start")}
    >
      <RefreshCw />
      {p?.remote ? "Sync branch" : snap ? "Rescan" : "Start scan"}
    </button>
  );
  return (
    <div className="app">
      <a className="skip-workspace" href="#workspace-view">
        Skip to {pages[page]}
      </a>
      <main id="workspace" aria-label={pages[page]}>
        <header className="workspace-header">
          <div className="brand">
            <Layers aria-hidden="true" />
            StratiGraph
          </div>
          <div className="workspace-repo">
            <Folder aria-hidden="true" />
            <strong title={p?.remote?.url ?? p?.root}>
              {p?.remote?.label ?? (p?.root ? fileName(p.root) : "No project")}
            </strong>
            <span>{snap ? "Snapshot #" + snap.id : "No snapshot"}</span>
          </div>
          <div className="spacer" />
          <div className="workspace-actions">
            {p?.repo && pick}
            {p?.repo && openGithub}
            {snap && !p?.remote && (
              <button
                title="Recheck files and reuse unchanged parses"
                disabled={pending || running}
                onClick={() => act("refresh")}
              >
                Refresh
              </button>
            )}
            {p?.repo && (snap || page !== 0) && scan}
            <button
              className="theme-toggle"
              aria-label={
                light ? "Switch to dark theme" : "Switch to light theme"
              }
              title={light ? "Switch to dark theme" : "Switch to light theme"}
              onClick={() => theme(!light)}
            >
              {light ? <Moon /> : <Sun />}
            </button>
          </div>
        </header>
        <nav className="workspace-nav" aria-label="Workspace navigation">
          {workspaceOrder.map((i) => {
            const name = pages[i];
            const Icon = icons[i];
            return (
              <button
                disabled={
                  (!p?.repo && i !== 0 && name !== "ML Lab") ||
                  (!!p?.remote && name === "Evolution")
                }
                key={name}
                aria-current={page === i ? "page" : undefined}
                onClick={() => setPage(i)}
              >
                <Icon aria-hidden="true" />
                {name}
              </button>
            );
          })}
        </nav>
        {(error || jobError) && (
          <div className="warning" role="alert">
            <AlertTriangle />
            {error || jobError}
            <button
              onClick={() => {
                warn("");
                void act("status");
              }}
            >
              Reload
            </button>
            <button
              onClick={() => {
                warn("");
                dismissJob(job?.job);
              }}
            >
              Dismiss
            </button>
          </div>
        )}
        {selectionStatus && (
          <p className="warning" role="status">
            {selectionStatus}
          </p>
        )}
        <h1 className="visually-hidden" id="workspace-view" tabIndex={-1} ref={viewStart}>
          {pages[page]}
        </h1>
        {pages[page] === "ML Lab" ? (
          <ModelLab repo={p?.repo} snapshot={snap?.id} />
        ) : !p?.repo ? (
          <section className="center welcome">
            <div className="emblem" aria-hidden="true">
              <Layers />
            </div>
            <h1>Explore a repository</h1>
            <p>
              Open a folder to index and search its source locally, or track a
              GitHub branch.
            </p>
            <div className="row">
              {pick}
              {openGithub}
            </div>
            <span>
              Read-only · No Git required ·{" "}
              {p?.defaults.bytes ? p.defaults.bytes / 1048576 : "…"} MiB per
              file
            </span>
          </section>
        ) : (
          <React.Fragment key={p.repo}>
            {page === 0 && <Overview p={p} scan={scan} explore={() => go(1)} />}
            <div className="holder" hidden={page !== 1}>
              {snap ? (
                <Explorer
                  hit={anchor}
                  choose={focusFile}
                  languages={Object.keys(snap.report.languages ?? {})}
                  wiki={() => go(pages.indexOf("Wiki"))}
                  graph={(h) => {
                    focusFile(h);
                    go(2);
                  }}
                  impact={(h) => {
                    setImpactPath(h.path);
                    go(4);
                  }}
                  key={snap.id}
                  repo={p.repo}
                  snapshot={snap.id}
                />
              ) : (
                <section className="center">
                  <Files />
                  <h2>No searchable snapshot</h2>
                  {scan}
                </section>
              )}
            </div>
            {page === 2 &&
              (snap ? (
                <Architecture
                  key={p.repo + ":" + snap.id}
                  openFile={(hit) => {
                    focusFile(hit);
                    go(1);
                  }}
                  repo={p.repo}
                  snapshot={snap.id}
                  anchor={anchor}
                />
              ) : (
                <section className="center">
                  <h2>Scan to map dependencies</h2>
                  {scan}
                </section>
              ))}
            {page === 3 &&
              (snap ? (
                <Findings key={snap.id} repo={p.repo} snapshot={snap.id} />
              ) : (
                <section className="center">
                  <h2>Scan to analyze source files</h2>
                  {scan}
                </section>
              ))}
            {page === 4 && (
              <Impact
                repo={p.repo}
                worktree={snap?.id}
                initialPath={impactPath}
                reloadKey={job?.historical}
                evolve={() => go(5)}
              />
            )}
            {page === 5 && (
              <Evolution
                initialRevision={revision}
                selectedPath={anchor?.path}
                repo={p.repo}
                reloadKey={job?.historical}
                disabled={running || pending}
                index={(revision) => void act("index_revision", { revision })}
              />
            )}
            {pages[page] === "Wiki" &&
              (snap ? (
                <Wiki
                  key={snap.id}
                  repo={p.repo}
                  snapshot={snap.id}
                  updating={running}
                  file={anchor}
                  chooseFile={focusFile}
                  openFile={(hit) => {
                    focusFile(hit);
                    go(1);
                  }}
                  remote={p.remote?.url}
                  graph={(hit) => {
                    focusFile(hit);
                    go(2);
                  }}
                />
              ) : (
                <section className="center">
                  <BookOpen />
                  <h2>Scan to build the repository wiki</h2>
                  {scan}
                </section>
              ))}
            {pages[page] === "Metrics" &&
              (snap ? (
                <Metrics
                  repo={p.repo}
                  snapshot={snap.id}
                  anchor={anchor}
                  select={focusFile}
                  open={(hit) => {
                    focusFile(hit);
                    go(1);
                  }}
                  revision={(sha) => {
                    setRevision(sha);
                    go(5);
                  }}
                />
              ) : (
                <section className="center">
                  <h2>Scan to measure source files</h2>
                  {scan}
                </section>
              ))}
            {pages[page] === "Investigations" && (
              <Investigations
                repo={p.repo}
                snapshot={snap?.id}
                anchor={anchor}
              />
            )}
            {pages[page] === "Settings" && (
              <Settings p={p} disabled={running || pending} act={act} />
            )}
          </React.Fragment>
        )}
        <footer aria-label="Index status">
          {running ? (
            <LoaderCircle className="spin" />
          ) : job?.error ? (
            <AlertTriangle />
          ) : (
            <CheckCircle2 />
          )}
          <span role="status">
            {job?.state === "cancelled"
              ? snap
                ? "Scan cancelled. Previous snapshot available."
                : "Scan cancelled. Start a new scan to index this repository."
              : job?.state ??
                (snap ? "Index ready" : "Ready to open a repository")}
          </span>
          {running && job && (
            <>
              {job.revision && (
                <span title={job.revision}>
                  Revision {job.revision.slice(0, 10)} ·{" "}
                </span>
              )}
              {job.report.indexed} indexed · {job.report.discovered} discovered{" "}
              <button
                disabled={job.state !== "scanning" || pending}
                onClick={() => act("cancel", { job: job.job })}
              >
                <Square />
                Cancel
              </button>
            </>
          )}
          <div className="spacer" />
          {snap && (
            <>
              Snapshot #{snap.id} ·{" "}
              {Math.max(0, Math.floor((Date.now() / 1000 - snap.created) / 60))}{" "}
              min ago
            </>
          )}
          <Database />
          SQLite
        </footer>
      </main>
      <dialog
        ref={github}
        className="github-dialog"
        onClose={(e) => {
          const token = e.currentTarget.querySelector<HTMLInputElement>(
            'input[name="token"]',
          );
          if (token) token.value = "";
        }}
        aria-labelledby="github-title"
      >
        <h2 id="github-title">Track a GitHub repository</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const input = form.elements.namedItem("token") as HTMLInputElement;
            input.value = "";
            if (
              await act("open_github", {
                url: data.get("url"),
                branch: data.get("branch"),
                token: data.get("token") || null,
              })
            )
              github.current?.close();
          }}
        >
          <label>
            Repository URL
            <input
              name="url"
              type="url"
              placeholder="https://github.com/owner/repository"
              required
              maxLength={250}
            />
          </label>
          <label>
            Branch
            <input name="branch" placeholder="Default branch" maxLength={200} />
          </label>
          <label>
            Private repository token
            <input
              name="token"
              type="password"
              placeholder="Optional fine-grained token"
              autoComplete="off"
              maxLength={256}
              aria-describedby="github-token-note"
            />
          </label>
          <p id="github-token-note">
            For a private repository, use a token scoped to that repository with
            Contents read access. StratiGraph saves it in Windows Credential
            Manager.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <button type="button" onClick={() => github.current?.close()}>
              Cancel
            </button>
            <button
              className="primary"
              type="submit"
              disabled={running || pending}
            >
              Start tracking
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

function Overview({
  p,
  scan,
  explore,
}: {
  p: Project;
  scan: React.ReactNode;
  explore: () => void;
}) {
  const s = p.snapshot,
    r = s?.report;
  const skips = Object.entries(r?.skipped ?? {});
  return (
    <section className="scroll">
      <small>Project overview</small>
      <h1>{p.remote?.label ?? fileName(p.root)}</h1>
      <code>
        {p.remote
          ? `${p.remote.url} · ${p.remote.branch || "Default branch"}`
          : p.root}
      </code>
      {!s || !r ? (
        <article>
          <ScanLine />
          <h2>Ready to index</h2>
          <p>
            Scan Rust, Python, JavaScript and TypeScript files. Review limits
            and exclusions in Settings.
          </p>
          {scan}
        </article>
      ) : (
        <>
          <div className="row">
            <h2>Last published snapshot</h2>
            <div className="spacer" />
            <Clock3 />
            {new Date(s.created * 1000).toLocaleString()}
          </div>
          {(r.truncated ||
            r.failed > 0 ||
            skips.length > 0 ||
            r.diagnostics.length > 0) && (
            <p>Partial coverage · Review exclusions and diagnostics below.</p>
          )}
          {JSON.stringify(s.config) !== JSON.stringify(p.config) && (
            <p className="warning">Settings changed. Rescan to apply.</p>
          )}
          <div className="cards">
            {[
              [FileCode2, "Source files", r.indexed],
              [Braces, "Declarations", r.symbols],
              [SkipForward, "Skipped", skips.reduce((n, [, v]) => n + v, 0)],
              [AlertTriangle, "Failed", r.failed],
            ].map(([Icon, label, value]) => {
              const I = Icon as typeof Files;
              return (
                <article key={String(label)}>
                  <I />
                  {String(label)}
                  <b>{Number(value).toLocaleString()}</b>
                </article>
              );
            })}
          </div>
          <ScanCharts key={p.repo + ":" + s.id} report={r} />
          {r.refresh && (
            <p>
              Refresh · {r.refresh.reused} reused · {r.refresh.added} added ·{" "}
              {r.refresh.modified} modified · {r.refresh.removed} removed ·{" "}
              {r.refresh.rename_candidates} possible renames{" "}
              {r.refresh.fallback && " · Full parse: " + r.refresh.fallback}
            </p>
          )}
          <Summary repo={p.repo} snapshot={s.id} />
          <GraphPerformance
            key={p.repo + ":" + s.id}
            repo={p.repo}
            snapshot={s.id}
          />
          <article className="row">
            <div>
              <h2>Source explorer</h2>
              <span>
                {r.discovered} entries · {r.elapsed_ms} ms · {s.grammar}
              </span>
            </div>
            <div className="spacer" />
            <button onClick={explore}>
              Explore source
              <ArrowRight />
            </button>
          </article>
          <h2>Coverage &amp; diagnostics</h2>
          {Object.entries(r.languages ?? {}).map(([name, c]) => (
            <div key={name} className="item">
              <strong>{name}</strong>
              <span>
                Files {c.files} · Declarations {c.symbols} · Syntax errors{" "}
                {c.syntax_errors} · Unsupported sites {c.unsupported_sites} ·{" "}
                {c.failed} failed
              </span>
            </div>
          ))}
          {skips.map(([k, v]) => (
            <div className="item" key={k}>
              {k}
              <strong>{v}</strong>
            </div>
          ))}
          {r.diagnostics.map((d, i) => (
            <div className="item" key={i}>
              {d}
            </div>
          ))}
          {!skips.length && !r.diagnostics.length && (
            <p>No diagnostics reported.</p>
          )}
        </>
      )}
    </section>
  );
}

function Settings({
  p,
  disabled,
  act,
}: {
  p: Project;
  disabled: boolean;
  act: (op: string, data?: object) => Promise<boolean>;
}) {
  const [cfg, edit] = useState(p.config);
  const [confirm, ask] = useState(false);
  const [saved, notice] = useState(false);
  return (
    <section className="scroll">
      <small>Project settings</small>
      <h1>Index preferences</h1>
      <p>
        Rust scoped calls and imports. Syntax only for Python, JavaScript and
        TypeScript. No macro expansion, type resolution or build scripts. One
        background worker scans files in sequence.
      </p>
      <form
        onChange={() => notice(false)}
        onSubmit={async (e) => {
          e.preventDefault();
          const config = {
            ...cfg,
            exclude: cfg.exclude.map((s) => s.trim()).filter(Boolean),
          };
          edit(config);
          notice(await act("save", { config }));
        }}
      >
        {(["files", "bytes", "total"] as const).map((k, i) => (
          <label key={k}>
            {
              ["Candidate file limit", "Bytes per file", "Total source bytes"][
                i
              ]
            }
            <input
              required
              type="number"
              min="1"
              max={p.defaults[k]}
              value={cfg[k] || ""}
              onChange={(e) => edit({ ...cfg, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
        <label>
          Excluded names · one per line
          <textarea
            placeholder={"vendor\nexamples"}
            value={cfg.exclude.join("\n")}
            onChange={(e) =>
              edit({
                ...cfg,
                exclude: e.target.value ? e.target.value.split("\n") : [],
              })
            }
          />
        </label>
        <button disabled={disabled} className="primary">
          Save settings
        </button>{" "}
        {saved && JSON.stringify(cfg) === JSON.stringify(p.config)
          ? "Saved. Rescan to apply."
          : "Rescan after saving."}
      </form>
      <article>
        <h2>Local index</h2>
        <p>
          Remove saved search results and diagnostics for{" "}
          {p.remote?.label ?? fileName(p.root)}.{" "}
          {p.remote
            ? "Also disconnect GitHub and remove cached source from this device."
            : "Keep settings and all source files."}
        </p>
        {confirm ? (
          <div className="row">
            <button onClick={() => ask(false)}>Keep index</button>
            <button
              disabled={disabled}
              onClick={() => {
                void (p.remote
                  ? act("disconnect_github", { remove_cache: true })
                  : act("remove"));
                ask(false);
              }}
            >
              Confirm removal
            </button>
          </div>
        ) : (
          <button disabled={disabled || !p.snapshot} onClick={() => ask(true)}>
            <Trash2 />
            Remove index
          </button>
        )}
      </article>
      {p.remote && (
        <article>
          <h2>GitHub connection</h2>
          <p>
            {p.remote.label} · {p.remote.branch || "Default branch"}
          </p>
          <button
            disabled={disabled}
            onClick={() =>
              void act("disconnect_github", { remove_cache: false })
            }
          >
            Disconnect and keep cached index
          </button>
        </article>
      )}
    </section>
  );
}
type SearchResult =
  | { category: "path" | "definition" | "name_match"; hit: Hit }
  | { category: "reference"; path: string; target: string; site: Site };

function Explorer({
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

export function Source({
  repo,
  snapshot,
  hit,
}: {
  repo: string;
  snapshot: number;
  hit: Hit;
}) {
  const key = JSON.stringify([repo, snapshot, hit.file]);
  const [response, load] = useState<{
    key: string;
    text?: string;
    error?: string;
  }>();
  const text = response?.key === key ? response.text : undefined;
  const error = response?.key === key ? response.error : undefined;
  const [scroll, offset] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    api<string>(repo, "source", { snapshot, file: hit.file })
      .then((t) => {
        if (live) load({ key, text: t });
      })
      .catch((e) => {
        if (live) load({ key, error: String(e) });
      });
    return () => {
      live = false;
    };
  }, [repo, snapshot, hit.file, key]);
  const span = hit.reference?.span ?? hit.symbol?.span;
  const parts = React.useMemo(
    () => splitSource(text ?? "", text ? span : undefined),
    [text, span],
  );
  const syntax = React.useMemo(
    () => highlightLines(text ?? "", hit.path),
    [text, hit.path],
  );
  const lines = React.useMemo(() => {
    if (text === undefined) return [];
    const starts = [0];
    for (let i = 0; i < text.length; i++)
      if (text[i] === "\n") starts.push(i + 1);
    return starts;
  }, [text]);
  React.useLayoutEffect(() => {
    if (ref.current)
      ref.current.scrollTop = Math.max(0, ((span?.line ?? 1) - 5) * 23);
  }, [text, span]);
  if (error)
    return (
      <p className="warning" role="alert">
        {error}
      </p>
    );
  if (text === undefined) return <p>Loading source…</p>;
  const first = Math.max(0, Math.floor(scroll / 23) - 10),
    start = parts[0].length,
    end = start + parts[1].length;
  function paint(line: number, from: number, to: number) {
    const chunks: React.ReactNode[] = [];
    let cursor = from;
    for (const token of syntax.get(line) ?? []) {
      if (token.from >= to) break;
      if (token.to <= cursor) continue;
      const left = Math.max(cursor, token.from);
      const right = Math.min(to, token.to);
      if (cursor < left) chunks.push(text!.slice(cursor, left));
      chunks.push(
        <span key={left} className={token.className}>
          {text!.slice(left, right)}
        </span>,
      );
      cursor = right;
    }
    if (cursor < to) chunks.push(text!.slice(cursor, to));
    return chunks;
  }
  return (
    <div
      className="code"
      ref={ref}
      tabIndex={0}
      onScroll={(e) => offset(e.currentTarget.scrollTop)}
    >
      <div style={{ height: lines.length * 23, paddingTop: first * 23 }}>
        {lines.slice(first, first + 180).map((from, i) => {
          const index = i + first,
            to = (lines[index + 1] ?? text.length + 1) - 1;
          const a = Math.max(from, Math.min(to, start)),
            b = Math.max(a, Math.min(to, end));
          return (
            <div className="line" key={index}>
              <i>{index + 1}</i>
              {paint(index, from, a)}
              {a < b && <mark>{paint(index, a, b)}</mark>}
              {paint(index, b, to)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
