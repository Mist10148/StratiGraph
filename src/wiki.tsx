import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  GitBranch,
  Network,
  Search,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type Hit, type Report } from "./main";
import { Evidence, type Context, type Site } from "./structure";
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
type Guide = {
  path: string;
  declarations: Hit[];
  links: Link[];
  more_declarations: boolean;
  more_links: boolean;
  call_paths: { steps: Link[]; stop: string }[];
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

function useWiki<T>(ctx: Context, operation: string, args: object | null) {
  const [value, set] = useState<T>();
  const [error, warn] = useState("");
  const signature = args === null ? null : JSON.stringify(args);
  const { repo, snapshot } = ctx;
  useEffect(() => {
    let active = true;
    set(undefined);
    warn("");
    if (signature !== null) {
      api<T>(repo, operation, { snapshot, ...JSON.parse(signature) }).then(
        (result) => {
          if (active) set(result);
        },
        (reason) => {
          if (active) warn(String(reason));
        },
      );
    }
    return () => {
      active = false;
    };
  }, [repo, snapshot, operation, signature]);
  return { value, error };
}

function SourceLink({
  hit,
  ctx,
  remote,
  revision,
}: {
  hit: Hit;
  ctx: Context;
  remote?: string;
  revision?: string;
}) {
  const symbol = hit.symbol;
  const [error, warn] = useState("");
  return (
    <span className="wiki-source">
      <Evidence
        ctx={ctx}
        path={hit.path}
        label={symbol?.qualified ?? "View file source"}
        site={{
          source: hit.file,
          name: symbol?.qualified ?? hit.path,
          kind: symbol?.kind ?? "File",
          span: hit.reference?.span ?? symbol?.span,
          rule: symbol ? "Declaration" : "Indexed file",
          status: "Observed",
        }}
      />
      {remote && revision && (
        <button
          onClick={() => {
            warn("");
            api(ctx.repo, "open_github_source", {
              snapshot: ctx.snapshot,
              file: hit.file,
              line: symbol?.span.line ?? null,
            }).catch((reason) => warn(String(reason)));
          }}
        >
          GitHub source
        </button>
      )}
      {error && <span role="alert">{error}</span>}
    </span>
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

  return (
    <div className="wiki-gemini">
      <button
        disabled={phase !== "idle" || (!!review && !answer)}
        onClick={() => void propose()}
      >
        Preview Gemini request
      </button>
      {phase === "preview" && <p role="status">Preparing source evidence…</p>}
      {error && <p role="alert">{error}</p>}
      {review && !answer && (
        <div className="gemini-review">
          <h3>Review before sending</h3>
          <p>{review.preview.model}</p>
          <p>{review.preview.destination}</p>
          <p>
            {new TextEncoder().encode(review.preview.body).length} of 12,000
            request bytes · {review.preview.evidence.length} declarations.
            File-only matches and sensitive paths are omitted. Signatures may be
            redacted. One request, 30-second timeout.
          </p>
          <pre tabIndex={0} aria-label="Exact request payload">
            {review.preview.body}
          </pre>
          <p>
            This sends the question and the source details shown above to
            Google.
          </p>
          <div className="row">
            <button onClick={cancel}>
              {phase === "sending" ? "Cancel request" : "Discard"}
            </button>
            <button
              className="primary"
              disabled={phase === "sending"}
              onClick={() => void send()}
            >
              Approve and send
            </button>
          </div>
          {phase === "sending" && <p role="status">Waiting for Gemini…</p>}
        </div>
      )}
      {answer && review && (
        <>
          <h3>Gemini answer</h3>
          <p>{review.preview.model} · Generated interpretation</p>
          {answer.claims.length ? (
            <ul>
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
            <p>Gemini could not answer from the supplied evidence.</p>
          )}
        </>
      )}
    </div>
  );
}

export function Wiki({
  graph,
  file,
  chooseFile,
  openFile,
  remote,
  updating,
  ...ctx
}: Context & {
  graph: (hit: Hit) => void;
  file?: Hit;
  chooseFile: (hit?: Hit) => void;
  openFile: (hit: Hit) => void;
  remote?: string;
  updating: boolean;
}) {
  const [packagePath, choosePackage] = useState<string>();
  const [page, move] = useState(0);
  const [tab, chooseTab] = useState<"Reference" | "Types" | "Sequence">(
    "Reference",
  );
  const [draft, write] = useState("");
  const [question, ask] = useState("");
  const index = useWiki<Index>(ctx, "wiki", {
    package: packagePath ?? null,
    page,
  });
  const guide = useWiki<Guide>(
    ctx,
    "wiki_file",
    file ? { file: file.file } : null,
  );
  const answers = useWiki<Hit[]>(
    ctx,
    "wiki_search",
    question ? { question } : null,
  );
  const revision = index.value?.revision;
  const report = index.value?.report;
  const declarations = guide.value?.declarations ?? [];
  const types = declarations.filter((hit) =>
    [
      "struct",
      "enum",
      "trait",
      "class",
      "interface",
      "type",
      "type_alias",
      "union",
    ].includes(hit.symbol?.kind ?? ""),
  );
  const showSource = (hit: Hit) => (
    <SourceLink
      key={`${hit.file}-${hit.entity}`}
      hit={hit}
      ctx={ctx}
      remote={remote}
      revision={revision}
    />
  );
  return (
    <div className="wiki">
      <nav className="wiki-index" aria-label="Wiki navigation">
        <button aria-pressed={!file} onClick={() => chooseFile(undefined)}>
          <BookOpen /> Repository guide
        </button>
        <label htmlFor="wiki-directory">Directory</label>
        <select
          id="wiki-directory"
          value={packagePath === undefined ? "*" : `/${packagePath}`}
          onChange={(e) => {
            choosePackage(
              e.target.value === "*" ? undefined : e.target.value.slice(1),
            );
            chooseFile(undefined);
            move(0);
          }}
        >
          <option value="*">All indexed files</option>
          {index.value?.packages.map(({ path, files }) => (
            <option key={path} value={`/${path}`}>
              {path || "Root"} ({files})
            </option>
          ))}
        </select>
        {index.value?.more_packages && (
          <small>Showing the first 80 directories.</small>
        )}
        <div className="wiki-files">
          {index.value?.files.map((hit) => (
            <button
              key={hit.file}
              title={hit.path}
              aria-pressed={file?.file === hit.file}
              onClick={() => {
                chooseFile(hit);
                chooseTab("Reference");
              }}
            >
              <FileCode2 />
              <span>{hit.path}</span>
            </button>
          ))}
        </div>
        <div className="wiki-pages">
          <button
            aria-label="Previous files"
            disabled={!page}
            onClick={() => move(page - 1)}
          >
            <ChevronLeft />
          </button>
          <span>Page {page + 1}</span>
          <button
            aria-label="Next files"
            disabled={!index.value?.more_files}
            onClick={() => move(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </nav>
      <article className="wiki-document">
        <p className="wiki-provenance">
          <GitBranch />{" "}
          {revision
            ? `Commit ${revision.slice(0, 12)}`
            : `Snapshot #${ctx.snapshot}`}{" "}
          {updating && "· Updating"}
        </p>
        {index.error && <p role="alert">{index.error}</p>}
        {!index.value && !index.error && (
          <p role="status">Loading repository guide…</p>
        )}
        {!file && report && (
          <>
            <h1>Repository guide</h1>
            <p>
              {report.indexed} indexed files · {report.symbols} declarations ·{" "}
              {index.value?.unresolved} unresolved reference sites
            </p>
            <p>
              Choose a directory or file to see its declarations, dependencies,
              and statically observed calls.
            </p>
            <h2>Coverage</h2>
            <ul>
              {Object.entries(report.languages ?? {}).map(
                ([language, stats]) => (
                  <li key={language}>
                    {language} · {stats.files} files · {stats.symbols}{" "}
                    declarations · {stats.syntax_errors} syntax errors
                  </li>
                ),
              )}
            </ul>
            {report.truncated && (
              <p>
                Index limits were reached. Some files are missing from this
                guide.
              </p>
            )}
            <p>{index.value?.producer}</p>
            <button
              disabled={!index.value?.files.length}
              onClick={() =>
                index.value?.files[0] && graph(index.value.files[0])
              }
            >
              <Network /> Browse architecture
            </button>
          </>
        )}
        {file && (
          <>
            <h1>{file.path.split("/").pop()}</h1>
            <p>{file.path}</p>
            <button onClick={() => graph(file)}>
              <Network /> Open architecture map
            </button>
            <div className="row">
              {showSource(file)}
              <button onClick={() => openFile(file)}>
                <FileCode2 /> Open in Explorer
              </button>
            </div>
            <div className="tabs wiki-tabs">
              {(["Reference", "Types", "Sequence"] as const).map((item) => (
                <button
                  key={item}
                  aria-pressed={item === tab}
                  onClick={() => chooseTab(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            {guide.error && <p role="alert">{guide.error}</p>}
            {!guide.value && !guide.error && (
              <p role="status">Loading file guide…</p>
            )}
            {guide.value && tab === "Reference" && (
              <>
                <h2>Declarations</h2>
                <div className="wiki-references">
                  {declarations.map((hit) => (
                    <div key={hit.entity}>
                      {showSource(hit)}
                      <button onClick={() => openFile(hit)}>
                        Inspect {hit.symbol?.name}
                      </button>
                    </div>
                  ))}
                </div>
                {!declarations.length && (
                  <p>No indexed declarations in this file.</p>
                )}
                <h2>References</h2>
                {guide.value.links.map(({ site, path, target_path }) => (
                  <div className="wiki-edge" key={site.id}>
                    <Evidence
                      site={site}
                      path={path}
                      ctx={ctx}
                      label={site.name}
                    />
                    <span>
                      {site.kind} → {target_path ?? site.status}
                    </span>
                  </div>
                ))}
                {!guide.value.links.length && (
                  <p>No indexed reference sites in this file.</p>
                )}
              </>
            )}
            {guide.value && tab === "Types" && (
              <>
                <h2>Type declarations</h2>
                <div className="wiki-types">
                  {types.map((hit) => (
                    <section key={hit.entity}>
                      <small>{hit.symbol?.kind}</small>
                      {showSource(hit)}
                      {declarations
                        .filter((child) =>
                          child.symbol?.qualified.startsWith(
                            `${hit.symbol?.qualified}::`,
                          ),
                        )
                        .slice(0, 12)
                        .map(showSource)}
                    </section>
                  ))}
                </div>
                {!types.length && (
                  <p>No indexed class or type declarations in this file.</p>
                )}
                <p>
                  Shows declared types and observed nesting. Inheritance and
                  dynamic dispatch coverage depend on the language adapter.
                </p>
              </>
            )}
            {guide.value && tab === "Sequence" && (
              <>
                <h2>Static call paths</h2>
                <p>
                  Follow resolved call sites across files. Paths stop at a
                  branch, cycle, unresolved target, or the four-step limit. This
                  view describes possible calls from source, with runtime order
                  unknown.
                </p>
                {guide.value.call_paths.map(({ steps, stop }) => (
                  <section className="wiki-call-path" key={steps[0].site.id}>
                    <ol>
                      {steps.map(({ site, path, target_path }) => (
                        <li className="wiki-edge" key={site.id}>
                          <strong>{site.owner || "File scope"}</strong>
                          <span aria-hidden="true">→</span>
                          <Evidence
                            site={site}
                            path={path}
                            ctx={ctx}
                            label={site.name}
                          />
                          <span>{target_path ?? site.status}</span>
                        </li>
                      ))}
                    </ol>
                    <small>{stop}</small>
                  </section>
                ))}
                {!guide.value.call_paths.length && (
                  <p>No indexed call sites in this file.</p>
                )}
                {guide.value.links.filter(({ site }) => site.kind === "Calls")
                  .length > 12 && <p>Showing the first 12 call paths.</p>}
              </>
            )}
            {(guide.value?.more_declarations || guide.value?.more_links) && (
              <p>Showing up to 100 declarations and references per file.</p>
            )}
          </>
        )}
      </article>
      <section className="wiki-ask" aria-label="Ask the wiki">
        <h2>Ask the wiki</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft.trim());
          }}
        >
          <label htmlFor="wiki-question">Question about this snapshot</label>
          <textarea
            id="wiki-question"
            value={draft}
            onChange={(e) => {
              write(e.target.value);
              if (e.target.value.trim() !== question) ask("");
            }}
            maxLength={300}
            placeholder="Where is the project indexed?"
          />
          <button type="submit" disabled={!draft.trim()}>
            <Search /> Find evidence
          </button>
        </form>
        {answers.error && <p role="alert">{answers.error}</p>}
        {question && !answers.value && !answers.error && (
          <p role="status">Looking for evidence…</p>
        )}
        {answers.value &&
          (answers.value.length ? (
            <>
              <p role="status">
                Snapshot #{ctx.snapshot} · Local search returned{" "}
                {answers.value.filter((hit) => hit.symbol).length} declaration
                matches and {answers.value.filter((hit) => !hit.symbol).length}{" "}
                path matches for “{question}”.
              </p>
              <p>
                Showing up to eight matches. These establish locations only.
                Runtime behavior is unknown.
              </p>
              <ul>
                {answers.value.map((hit, i) => (
                  <li key={`${hit.file}-${hit.entity}`}>
                    [{i + 1}]{" "}
                    {hit.symbol
                      ? `${hit.symbol.kind} at line ${hit.symbol.span.line}`
                      : "Indexed file"}{" "}
                    <button
                      onClick={() => {
                        chooseFile(hit);
                        chooseTab("Reference");
                      }}
                    >
                      {hit.path}
                    </button>
                    {showSource(hit)}
                  </li>
                ))}
              </ul>
              <Gemini
                key={question}
                ctx={ctx}
                question={question}
                showSource={showSource}
              />
            </>
          ) : (
            <p>
              No matching evidence in this snapshot. Try a file name or symbol.
            </p>
          ))}
      </section>
    </div>
  );
}
