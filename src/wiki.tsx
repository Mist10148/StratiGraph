import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileSearch,
  Network,
  Search,
} from "lucide-react";
import {
  api,
  count,
  fileName,
  plural,
  useKept,
  useLatest,
  useRequest,
  type Context,
  type Hit,
  type Report,
  type Site,
} from "./core";
import { BarCell } from "./charts";
import { PaneTabs, Splitter } from "./panes";
import { Evidence, Source, SourceButton } from "./source";
import { Caution, Known, Path, Problem, Status } from "./ui";
import "./explorer.css";
import "./wiki.css";

type Index = {
  revision?: string;
  producer: string;
  report: Report;
  packages: { path: string; files: number }[];
  files: Hit[];
  more_packages: boolean;
  more_files: boolean;
  unresolved: number;
};
type Link = {
  site: Site & { owner: string };
  path: string;
  target_path?: string;
};
type CallPath = { steps: Link[]; stop: string };
type WalkthroughResult = {
  snapshot: number;
  entry: Hit;
  paths: CallPath[];
  truncated: boolean;
};
type Guide = {
  path: string;
  declarations: Hit[];
  links: Link[];
  more_declarations: boolean;
  more_links: boolean;
  call_paths: CallPath[];
};
type Preview = {
  id: number;
  preview: {
    destination: string;
    model: string;
    body: string;
    evidence: Hit[];
  };
};
type Answer = { claims: { text: string; citations: number[] }[] };

const kindOf = (hit: Hit) => (hit.symbol?.kind ?? "file").replace("_", " ");
/** Calls on a returned value have no name of their own. */
const nameOf = (site: Site) => site.name || "a returned value";
const isCode = (hit: Hit) =>
  hit.path.endsWith(".rs") &&
  ["function", "method", "test"].includes(hit.symbol?.kind ?? "");

function SourceLink({
  hit,
  ctx,
  github,
}: {
  hit: Hit;
  ctx: Context;
  github: boolean;
}) {
  const symbol = hit.symbol;
  return (
    <span className="wiki-source">
      <Evidence
        ctx={ctx}
        path={hit.path}
        label={symbol?.qualified ?? fileName(hit.path)}
        site={{
          source: hit.file,
          name: symbol?.qualified ?? hit.path,
          kind: symbol?.kind ?? "File",
          span: hit.reference?.span ?? symbol?.span,
          rule: symbol ? "Declaration" : "Indexed file",
          status: "Observed",
        }}
      />
      {github && <GithubButton hit={hit} ctx={ctx} />}
    </span>
  );
}

function GithubButton({
  hit,
  ctx,
  text,
}: {
  hit: Hit;
  ctx: Context;
  text?: boolean;
}) {
  const [error, warn] = useState("");
  const name = `Open ${hit.symbol?.name ?? fileName(hit.path)} on GitHub`;
  return (
    <>
      <button
        className={text ? undefined : "quiet icon"}
        aria-label={text ? undefined : name}
        title={name}
        onClick={() => {
          warn("");
          api(ctx.repo, "open_github_source", {
            snapshot: ctx.snapshot,
            file: hit.file,
            line: hit.symbol?.span.line ?? null,
          }).catch((reason) => warn(String(reason)));
        }}
      >
        <ExternalLink aria-hidden="true" /> {text && "Open on GitHub"}
      </button>
      {error && <Problem error={error} />}
    </>
  );
}

function Gemini({
  ctx,
  question,
  showSource,
}: {
  ctx: Context;
  question: string;
  showSource: (hit: Hit) => React.ReactNode;
}) {
  const [review, setReview] = useState<Preview>();
  const [answer, setAnswer] = useState<Answer>();
  const [phase, setPhase] = useState<"idle" | "preview" | "sending">("idle");
  const [error, warn] = useState("");
  const current = useRef<number | undefined>(undefined);
  const serial = useRef(0);
  const { repo, snapshot } = ctx;
  useEffect(
    () => () => {
      serial.current++;
      if (current.current !== undefined)
        void api(repo, "wiki_gemini_cancel", { id: current.current }).catch(
          () => {},
        );
    },
    [repo, snapshot],
  );

  async function propose() {
    const version = ++serial.current;
    warn("");
    setReview(undefined);
    setAnswer(undefined);
    setPhase("preview");
    try {
      const result = await api<Preview>(repo, "wiki_gemini_preview", {
        snapshot,
        question,
      });
      if (version !== serial.current) {
        void api(repo, "wiki_gemini_cancel", { id: result.id }).catch(() => {});
        return;
      }
      current.current = result.id;
      setReview(result);
    } catch (reason) {
      if (version === serial.current) warn(String(reason));
    } finally {
      if (version === serial.current) setPhase("idle");
    }
  }

  async function send() {
    if (!review) return;
    const version = ++serial.current;
    const { id } = review;
    warn("");
    setPhase("sending");
    try {
      const result = await api<Answer>(repo, "wiki_gemini_send", {
        snapshot,
        id,
      });
      if (version === serial.current) setAnswer(result);
    } catch (reason) {
      if (version === serial.current) {
        warn(String(reason));
        setReview(undefined);
      }
    } finally {
      if (version === serial.current) {
        setPhase("idle");
        current.current = undefined;
      }
    }
  }

  function cancel() {
    serial.current++;
    if (current.current !== undefined)
      void api(repo, "wiki_gemini_cancel", { id: current.current }).catch(
        () => {},
      );
    current.current = undefined;
    setReview(undefined);
    setPhase("idle");
  }

  // Focus lands on the heading, so Enter can never send by accident.
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const shown = review?.id;
  const before = useRef(shown);
  useEffect(() => {
    if (shown !== undefined) heading.current?.focus();
    else if (before.current !== undefined) opener.current?.focus();
    before.current = shown;
  }, [shown]);
  const bytes = review && new TextEncoder().encode(review.preview.body).length;
  return (
    <section className="gemini">
      <h3>Explain with Gemini</h3>
      {!review && (
        <p className="muted">
          Optional. You see the exact text first, and nothing is sent until you
          approve it.
        </p>
      )}
      {(!review || answer) && (
        <button
          ref={opener}
          disabled={phase !== "idle"}
          onClick={() => void propose()}
        >
          Preview Gemini request
        </button>
      )}
      {phase === "preview" && (
        <p role="status" className="muted">
          Preparing the text…
        </p>
      )}
      {error && <Problem error={error} />}
      {review && !answer && (
        <div className="gemini-review">
          <h4 ref={heading} tabIndex={-1}>
            Review before sending
          </h4>
          <dl className="facts">
            <div>
              <dt>Goes to</dt>
              <dd>
                <code>{review.preview.destination}</code>
              </dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{review.preview.model}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{count(bytes!)} of 12,000 bytes</dd>
            </div>
            <div>
              <dt>Declarations</dt>
              <dd>{count(review.preview.evidence.length)}</dd>
            </div>
          </dl>
          <p>This is exactly what would be sent:</p>
          <pre tabIndex={0} aria-label="Exact request payload">
            {review.preview.body}
          </pre>
          <p className="muted">
            File-only matches and sensitive paths are left out. Signatures may
            be redacted. It is one request and stops after 30 seconds.
          </p>
          <Caution title="This leaves your computer.">
            The question and the source details above go to Google.
          </Caution>
          <div className="row gemini-choice">
            <button onClick={cancel}>
              {phase === "sending" ? "Cancel request" : "Discard"}
            </button>
            <button
              type="button"
              disabled={phase === "sending"}
              onClick={() => void send()}
            >
              Approve and send
            </button>
          </div>
          {phase === "sending" && (
            <p role="status" className="muted">
              Waiting for Gemini…
            </p>
          )}
        </div>
      )}
      {answer && review && (
        <>
          <h4>Gemini answer</h4>
          <p>
            <Known as="predicted">Generated</Known>{" "}
            <span className="muted">
              by {review.preview.model}. Check it against the source.
            </span>
          </p>
          {answer.claims.length ? (
            <ul className="claims">
              {answer.claims.map((claim, index) => (
                <li key={index}>
                  <p>{claim.text}</p>
                  {[...new Set(claim.citations)].map((id) => {
                    const hit = review.preview.evidence[id - 1];
                    return hit ? showSource(hit) : null;
                  })}
                </li>
              ))}
            </ul>
          ) : (
            <p>Gemini could not answer from what it was given.</p>
          )}
        </>
      )}
    </section>
  );
}

function WalkthroughExport({
  ctx,
  entry,
  route,
}: {
  ctx: Context;
  entry: Hit;
  route: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const args = { file: entry.file, entity: entry.entity, route };
  const preview = useRequest<string>(
    ctx.repo,
    "walkthrough_preview",
    open ? { ...args, snapshot: ctx.snapshot } : null,
  );
  async function save() {
    setSaving(true);
    setError("");
    try {
      const saved = await api<boolean>(ctx.repo, "export_walkthrough", {
        ...args,
        snapshot: ctx.snapshot,
        preview: preview.value,
      });
      if (saved) {
        dialog.current?.close();
        setMessage("Saved.");
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          setError("");
          setMessage("");
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        Export as text
      </button>
      {message && <p role="status">{message}</p>}
      <dialog
        className="export-dialog"
        ref={dialog}
        aria-labelledby="walkthrough-export-title"
        onClose={() => setOpen(false)}
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <h2 id="walkthrough-export-title">Export this walkthrough</h2>
        {preview.error || error ? (
          <Problem error={preview.error || error} />
        ) : null}
        {preview.value ? (
          <pre tabIndex={0} aria-label="Text to save">
            {preview.value}
          </pre>
        ) : (
          !preview.error && <p role="status">Preparing the text…</p>
        )}
        <div className="row dialog-actions">
          <button disabled={saving} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={saving || !preview.value}
            onClick={() => void save()}
          >
            Save text file
          </button>
        </div>
      </dialog>
    </>
  );
}

function Walkthrough({
  entry,
  ctx,
  explore,
}: {
  entry: Hit;
  ctx: Context;
  explore: (hit: Hit) => void;
}) {
  const result = useRequest<WalkthroughResult>(ctx.repo, "walkthrough", {
    snapshot: ctx.snapshot,
    file: entry.file,
    entity: entry.entity,
  });
  const [chosen, setRoute] = useState<number>();
  const [step, setStep] = useState(0);
  if (!result.value)
    return <Status request={result} label="Following the calls…" />;
  // Start with a call that leads somewhere, when there is one.
  const route =
    chosen ??
    Math.max(
      0,
      result.value.paths.findIndex(({ steps }) => steps[0].target_path),
    );
  const path = result.value.paths[route];
  if (!path)
    return (
      <p>
        The scan found no calls inside <code>{entry.symbol?.qualified}</code>.
      </p>
    );
  const active = path.steps[step];
  const hit = {
    file: active.site.source,
    path: active.path,
    reference: active.site,
  };
  const target = active.site.candidates.find(
    (candidate) => candidate.file === active.site.target,
  );
  return (
    <section className="walkthrough" aria-label="Walkthrough">
      <p className="muted">
        What <code>{entry.symbol?.qualified}</code> calls, read from the source.
        The code was not run, so the order at run time is not known.
      </p>
      <label className="field walk-entry">
        Start at the call to
        <select
          value={route}
          onChange={(e) => {
            setRoute(Number(e.target.value));
            setStep(0);
          }}
        >
          {result.value.paths.map(({ steps }, i) => (
            <option key={steps[0].site.id} value={i}>
              {nameOf(steps[0].site)}, line {steps[0].site.span.line}
            </option>
          ))}
        </select>
      </label>
      {result.value.truncated && (
        <p className="limit">Only the first 12 calls can be chosen.</p>
      )}
      <ol className="walk-steps">
        {path.steps.map(({ site, path }, i) => (
          <li key={site.id}>
            <button
              className="quiet"
              aria-current={step === i ? "step" : undefined}
              onClick={() => setStep(i)}
            >
              <b>{nameOf(site)}</b>
              <span className="muted">
                {fileName(path)}, line {site.span.line}
              </span>
            </button>
          </li>
        ))}
        <li className="walk-stop muted">{path.stop}</li>
      </ol>
      <h3>
        Step {step + 1}: call to <code>{nameOf(active.site)}</code>
      </h3>
      <p>
        <Path path={active.path} />{" "}
        <Known as={target ? "derived" : "unresolved"}>
          {active.site.status}
        </Known>
      </p>
      <Source {...ctx} hit={hit} />
      {!target && (
        <p className="muted">
          {active.site.reason || "The target is not available."}
        </p>
      )}
      <div className="row">
        {path.steps.length > 1 && (
          <>
            <button disabled={!step} onClick={() => setStep(step - 1)}>
              Previous step
            </button>
            <button
              disabled={step + 1 >= path.steps.length}
              onClick={() => setStep(step + 1)}
            >
              Next step
            </button>
          </>
        )}
        <button onClick={() => explore(hit)}>
          <FileSearch aria-hidden="true" /> Open in Explorer
        </button>
        {target && active.target_path && (
          <SourceButton
            className=""
            ctx={ctx}
            label="Show what it calls"
            note={`Declaration, resolved target, rule ${active.site.rule}`}
            hit={{
              file: target.file,
              path: active.target_path,
              symbol: {
                name: target.symbol,
                qualified: target.symbol,
                kind: "Declaration",
                span: target.span,
              },
            }}
          />
        )}
        <WalkthroughExport key={route} ctx={ctx} entry={entry} route={route} />
      </div>
    </section>
  );
}

const panes = [
  ["results", "Files"],
  ["source", "Page"],
  ["uses", "Ask"],
] as const;
type Pane = (typeof panes)[number][0];
const tabs = ["Reference", "Types", "Call paths", "Walkthrough"] as const;
type Tab = (typeof tabs)[number];

export function Wiki({
  graph,
  file,
  chooseFile,
  openFile,
  remote,
  updating,
  ...ctx
}: Context & {
  graph: (hit?: Hit) => void;
  file?: Hit;
  chooseFile: (hit?: Hit) => void;
  openFile: (hit: Hit) => void;
  remote?: string;
  updating: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<Pane>("source");
  const [place, setPlace] = useKept("wiki-place:" + ctx.repo, {
    folder: undefined as string | undefined,
    page: 0,
  });
  const [tab, chooseTab] = useKept<Tab>("wiki-tab:" + ctx.repo, "Reference");
  const [draft, write] = useKept("wiki-draft:" + ctx.repo, "");
  const [question, ask] = useKept("wiki-question:" + ctx.repo, "");
  const { snapshot } = ctx;
  const index = useRequest<Index>(ctx.repo, "wiki", {
    snapshot,
    package: place.folder ?? null,
    page: place.page,
  });
  const list = useLatest(index.value, `${ctx.repo}:${snapshot}`);
  const answers = useRequest<Hit[]>(
    ctx.repo,
    "wiki_search",
    question ? { snapshot, question } : null,
  );
  const github = !!remote && !!list?.revision;
  const showSource = (hit: Hit) => (
    <SourceLink
      key={`${hit.file}-${hit.entity}`}
      hit={hit}
      ctx={ctx}
      github={github}
    />
  );
  const openPage = (hit: Hit | undefined, next: Tab = "Reference") => {
    chooseFile(hit);
    chooseTab(next);
    setPane("source");
  };
  return (
    <div className="explorer wiki" data-pane={pane} ref={frame}>
      <PaneTabs panes={panes} value={pane} onChange={setPane} />
      <nav className="results" aria-label="Wiki pages">
        <button
          className="quiet"
          aria-pressed={!file}
          onClick={() => openPage(undefined)}
        >
          <BookOpen aria-hidden="true" /> Repository guide
        </button>
        <label className="field">
          Folder
          <select
            value={place.folder === undefined ? "*" : `/${place.folder}`}
            onChange={(e) =>
              setPlace({
                folder:
                  e.target.value === "*" ? undefined : e.target.value.slice(1),
                page: 0,
              })
            }
          >
            <option value="*">All files</option>
            {list?.packages.map(({ path, files }) => (
              <option key={path} value={`/${path}`}>
                {path || "Top level"} ({count(files)})
              </option>
            ))}
          </select>
        </label>
        {list?.more_packages && (
          <p className="limit">Only the first 80 folders are listed.</p>
        )}
        <div className="wiki-files" aria-busy={index.loading}>
          {list?.files.map((hit) => (
            <button
              key={hit.file}
              className="quiet"
              aria-pressed={file?.file === hit.file}
              onClick={() => openPage(hit)}
            >
              <Path path={hit.path} />
            </button>
          ))}
        </div>
        {(place.page > 0 || list?.more_files) && (
          <div className="pager">
            <button
              className="quiet icon"
              aria-label="Previous files"
              disabled={!place.page}
              onClick={() => setPlace({ ...place, page: place.page - 1 })}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <span className="muted" role="status">
              Page {place.page + 1}
            </span>
            <button
              className="quiet icon"
              aria-label="Next files"
              disabled={!list?.more_files}
              onClick={() => setPlace({ ...place, page: place.page + 1 })}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        )}
      </nav>
      <Splitter
        label="Width of the file list"
        name="wiki-files"
        frame={frame}
        side="left"
        initial={232}
        min={180}
        max={420}
      />
      <section className="reader wiki-page" aria-label="Page">
        <Status
          request={{ ...index, loading: index.loading && !list }}
          label="Opening the guide…"
        />
        {file ? (
          <FilePage
            key={file.file}
            ctx={ctx}
            file={file}
            tab={tab}
            chooseTab={chooseTab}
            walk={(hit) => openPage(hit, "Walkthrough")}
            graph={graph}
            openFile={openFile}
            showSource={showSource}
            github={github}
          />
        ) : (
          list && (
            <Guidebook
              index={list}
              folder={place.folder}
              choose={(folder) => {
                setPlace({ folder, page: 0 });
                setPane("results");
              }}
              graph={() => graph(undefined)}
            />
          )
        )}
        <p className="muted wiki-from">
          Written from{" "}
          {list?.revision
            ? `commit ${list.revision.slice(0, 12)}`
            : `snapshot #${snapshot}`}
          , using only what the scan found.
          {updating && " A new scan is running."}
        </p>
      </section>
      <Splitter
        label="Width of the questions"
        name="wiki-ask"
        frame={frame}
        side="right"
        initial={280}
        min={240}
        max={560}
      />
      <section className="dependents" aria-label="Ask the wiki">
        <h2>Ask the wiki</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft.trim());
          }}
        >
          <label className="field">
            Question or name to look for
            <textarea
              value={draft}
              onChange={(e) => {
                write(e.target.value);
                if (e.target.value.trim() !== question) ask("");
              }}
              maxLength={300}
              rows={3}
              placeholder="Where is the project indexed?"
            />
          </label>
          <button type="submit" disabled={!draft.trim()}>
            <Search aria-hidden="true" /> Find in the project
          </button>
        </form>
        {question ? (
          <Status request={answers} label="Looking…" />
        ) : (
          <p className="muted">
            This searches names and paths on your computer. Nothing is sent
            anywhere.
          </p>
        )}
        {answers.value && !answers.value.length && (
          <p role="status">
            Nothing matches. Try the name of a file or a function.
          </p>
        )}
        {!!answers.value?.length && (
          <>
            <h3 role="status">
              {plural(answers.value.length, "match", "matches")}
            </h3>
            <ol className="wiki-answers">
              {answers.value.map((hit) => (
                <li key={`${hit.file}-${hit.entity}`}>
                  <button className="link" onClick={() => openPage(hit)}>
                    {hit.symbol ? (
                      <b>{hit.symbol.qualified}</b>
                    ) : (
                      <Path path={hit.path} />
                    )}
                  </button>
                  <div className="muted">
                    {hit.symbol
                      ? `${kindOf(hit)} in ${hit.path}`
                      : "matched by its path"}
                  </div>
                  <SourceButton
                    ctx={ctx}
                    hit={hit}
                    note={hit.symbol ? "Declaration, observed" : "Indexed file"}
                    label={
                      hit.symbol
                        ? `Show line ${hit.symbol.span.line}`
                        : "Show the file"
                    }
                  />
                  {github && <GithubButton hit={hit} ctx={ctx} />}
                </li>
              ))}
            </ol>
            <p className="muted">
              At most eight matches. They say where something is, not what it
              does when it runs.
            </p>
            <Gemini
              key={question}
              ctx={ctx}
              question={question}
              showSource={showSource}
            />
          </>
        )}
      </section>
    </div>
  );
}

function Guidebook({
  index,
  folder,
  choose,
  graph,
}: {
  index: Index;
  folder?: string;
  choose: (folder: string) => void;
  graph: () => void;
}) {
  const { report } = index;
  const most = Math.max(1, ...index.packages.map(({ files }) => files));
  return (
    <>
      <h2 className="page-title">Repository guide</h2>
      <p>
        {plural(report.indexed, "file")} and{" "}
        {plural(report.symbols, "declaration")}. Choose a folder, then a file,
        to see what it declares, what it uses and which calls it makes.
      </p>
      <div className="row">
        <button disabled={!index.files.length} onClick={graph}>
          <Network aria-hidden="true" /> See the map
        </button>
      </div>
      {report.truncated && (
        <Caution title="Some files are missing.">
          The scan reached a limit.
        </Caution>
      )}
      <h2>Folders</h2>
      <table className="wiki-folders">
        <thead>
          <tr>
            <th scope="col">Folder</th>
            <th scope="col" className="num">
              Files
            </th>
          </tr>
        </thead>
        <tbody>
          {index.packages.map(({ path, files }) => (
            <tr key={path}>
              <th scope="row">
                <button
                  className="link"
                  aria-pressed={folder === path}
                  onClick={() => choose(path)}
                >
                  {path || "Top level"}
                </button>
              </th>
              <td className="num">
                <BarCell value={files} most={most} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {index.more_packages && (
        <p className="limit">Only the first 80 folders are listed.</p>
      )}
      <h2>What the guide can know</h2>
      <ul className="plain">
        {Object.entries(report.languages ?? {}).map(([language, stats]) => (
          <li key={language}>
            {language}: {plural(stats.files, "file")},{" "}
            {plural(stats.symbols, "declaration")},{" "}
            {plural(stats.syntax_errors, "syntax error")}
          </li>
        ))}
        <li>
          {plural(index.unresolved, "use")} could not be followed to a
          declaration.
        </li>
      </ul>
      <p className="muted">Made with {index.producer}.</p>
    </>
  );
}

function FilePage({
  ctx,
  file,
  tab,
  chooseTab,
  walk,
  graph,
  openFile,
  showSource,
  github,
}: {
  ctx: Context;
  file: Hit;
  tab: Tab;
  chooseTab: (tab: Tab) => void;
  walk: (hit: Hit) => void;
  graph: (hit: Hit) => void;
  openFile: (hit: Hit) => void;
  showSource: (hit: Hit) => ReactNode;
  github: boolean;
}) {
  const request = useRequest<Guide>(ctx.repo, "wiki_file", {
    snapshot: ctx.snapshot,
    file: file.file,
  });
  const guide = request.value;
  const folder = file.path.slice(0, -fileName(file.path).length);
  return (
    <>
      <h2 className="page-title">{fileName(file.path)}</h2>
      <p className="muted wiki-folder">{folder || "Top level"}</p>
      <div className="row">
        <button className="primary" onClick={() => openFile(file)}>
          <FileSearch aria-hidden="true" /> Read source
        </button>
        <button onClick={() => graph(file)}>
          <Network aria-hidden="true" /> Show on the map
        </button>
        {github && <GithubButton hit={file} ctx={ctx} text />}
      </div>
      <div className="segments wiki-tabs" role="group" aria-label="Part">
        {tabs.map((item) => (
          <button
            key={item}
            aria-pressed={item === tab}
            onClick={() => chooseTab(item)}
          >
            {item}
          </button>
        ))}
      </div>
      {tab === "Walkthrough" &&
        (file.entity && file.path.endsWith(".rs") ? (
          <Walkthrough
            key={file.entity}
            ctx={ctx}
            entry={file}
            explore={openFile}
          />
        ) : file.path.endsWith(".rs") ? (
          <>
            <p>Choose a function to follow its calls step by step.</p>
            <ul className="wiki-pick">
              {guide?.declarations.filter(isCode).map((hit) => (
                <li key={hit.entity}>
                  <button className="link" onClick={() => walk(hit)}>
                    {hit.symbol!.qualified}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>Walkthroughs only work for Rust, where calls can be followed.</p>
        ))}
      <Status request={request} label="Opening the page…" />
      {guide && tab === "Reference" && (
        <Reference
          ctx={ctx}
          guide={guide}
          chosen={file.entity}
          walk={walk}
          github={github}
        />
      )}
      {guide && tab === "Types" && (
        <Types guide={guide} showSource={showSource} />
      )}
      {guide && tab === "Call paths" && <Calls ctx={ctx} guide={guide} />}
      {(guide?.more_declarations || guide?.more_links) &&
        tab !== "Walkthrough" && (
          <p className="limit">
            Only the first 100 declarations and uses of a file are listed.
          </p>
        )}
    </>
  );
}

function Reference({
  ctx,
  guide,
  chosen,
  walk,
  github,
}: {
  ctx: Context;
  guide: Guide;
  chosen?: number;
  walk: (hit: Hit) => void;
  github: boolean;
}) {
  const found = guide.links.filter(({ target_path }) => target_path);
  const lost = guide.links.filter(({ target_path }) => !target_path);
  return (
    <>
      <h2>
        Declarations{" "}
        <span className="muted">{count(guide.declarations.length)}</span>
      </h2>
      {guide.declarations.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Kind</th>
                <th scope="col" className="num">
                  Line
                </th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {guide.declarations.map((hit) => (
                <tr
                  key={hit.entity}
                  className={hit.entity === chosen ? "selected-row" : undefined}
                >
                  <th scope="row">
                    <SourceButton
                      ctx={ctx}
                      hit={hit}
                      note="Declaration, observed"
                      label={hit.symbol?.qualified}
                    />
                  </th>
                  <td>{kindOf(hit)}</td>
                  <td className="num">{hit.symbol?.span.line}</td>
                  <td className="wiki-row-actions">
                    {isCode(hit) && (
                      <button
                        className="link"
                        aria-label={`Walk through ${hit.symbol?.name}`}
                        onClick={() => walk(hit)}
                      >
                        Walk through
                      </button>
                    )}
                    {github && <GithubButton hit={hit} ctx={ctx} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>The scan found no declarations in this file.</p>
      )}
      <h2>
        What it uses <span className="muted">{count(found.length)}</span>
      </h2>
      {found.length ? (
        <Uses ctx={ctx} links={found} />
      ) : (
        <p className="muted">No use was followed to a declaration.</p>
      )}
      {!!lost.length && (
        <details className="fold">
          <summary>
            Uses that could not be followed{" "}
            <span className="muted">{count(lost.length)}</span>
          </summary>
          <Uses ctx={ctx} links={lost} />
        </details>
      )}
    </>
  );
}

function Uses({ ctx, links }: { ctx: Context; links: Link[] }) {
  return (
    <ul className="wiki-uses">
      {links.map(({ site, path, target_path }) => (
        <li key={site.id}>
          <Evidence site={site} path={path} ctx={ctx} label={nameOf(site)} />
          <span className="muted">
            {site.kind.toLowerCase()}
            {target_path
              ? `, in ${target_path}`
              : `, ${site.reason || site.status}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

const typeKinds = [
  "struct",
  "enum",
  "trait",
  "class",
  "interface",
  "type",
  "type_alias",
  "union",
];
function Types({
  guide,
  showSource,
}: {
  guide: Guide;
  showSource: (hit: Hit) => ReactNode;
}) {
  const types = guide.declarations.filter((hit) =>
    typeKinds.includes(hit.symbol?.kind ?? ""),
  );
  return (
    <>
      {types.map((hit) => {
        const inside = guide.declarations.filter((child) =>
          child.symbol?.qualified.startsWith(`${hit.symbol?.qualified}::`),
        );
        return (
          <section key={hit.entity} className="wiki-type">
            <h2>
              {showSource(hit)} <span className="muted">{kindOf(hit)}</span>
            </h2>
            {inside.length ? (
              <ul className="wiki-uses">
                {inside.slice(0, 12).map((child) => (
                  <li key={child.entity}>
                    {showSource(child)}
                    <span className="muted">{kindOf(child)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Nothing is declared inside it.</p>
            )}
            {inside.length > 12 && (
              <p className="limit">
                Showing the first 12 of {count(inside.length)}.
              </p>
            )}
          </section>
        );
      })}
      {!types.length && <p>The scan found no types in this file.</p>}
      <p className="muted">
        Only declared types and what is written inside them. Inheritance and
        calls chosen at run time depend on the language.
      </p>
    </>
  );
}

function Calls({ ctx, guide }: { ctx: Context; guide: Guide }) {
  const found = guide.call_paths.filter(({ steps }) => steps[0].target_path);
  const lost = guide.call_paths.filter(({ steps }) => !steps[0].target_path);
  return (
    <>
      <p className="muted">
        Calls this file could make, followed into other files. A path stops at a
        branch, a loop, an unknown target or after four calls. The order at run
        time is not known.
      </p>
      {found.map(({ steps, stop }) => (
        <section key={steps[0].site.id} className="wiki-path">
          <h3>
            <code>{steps[0].site.owner || "The file itself"}</code>
          </h3>
          <ol>
            {steps.map(({ site, path, target_path }) => (
              <li key={site.id}>
                <ArrowRight aria-hidden="true" />
                <Evidence
                  site={site}
                  path={path}
                  ctx={ctx}
                  label={nameOf(site)}
                />
                <span className="muted">
                  {target_path ? `in ${target_path}` : "unresolved"}
                </span>
              </li>
            ))}
          </ol>
          <p className="muted">{stop}</p>
        </section>
      ))}
      {!guide.call_paths.length ? (
        <p>The scan found no calls in this file.</p>
      ) : (
        !found.length && <p>None of the listed calls could be followed.</p>
      )}
      {!!lost.length && (
        <details className="fold" open={!found.length}>
          <summary>
            Calls that could not be followed{" "}
            <span className="muted">{count(lost.length)}</span>
          </summary>
          <Uses ctx={ctx} links={lost.map(({ steps }) => steps[0])} />
        </details>
      )}
      {guide.links.filter(({ site }) => site.kind === "Calls").length > 12 && (
        <p className="limit">Only the first 12 calls are followed.</p>
      )}
    </>
  );
}
