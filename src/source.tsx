import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FileSearch, X } from "lucide-react";
import { api, type Context, type Hit, type Site } from "./core";
import { splitSource } from "./span";
import { highlightLines } from "./syntax";
import { Path, Problem } from "./ui";
import "./source.css";

/** Must equal the line height of .code and .line in source.css. */
const LINE = 23;

export function Source({
  repo,
  snapshot,
  hit,
  onState,
}: {
  repo: string;
  snapshot: number;
  hit: Hit;
  /** True once the bytes match the scan, false when they cannot be shown. */
  onState?: (matches: boolean | undefined) => void;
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
  useEffect(() => {
    onState?.(error ? false : text === undefined ? undefined : true);
  }, [onState, error, text]);
  const span = hit.reference?.span ?? hit.symbol?.span;
  const parts = useMemo(
    () => splitSource(text ?? "", text ? span : undefined),
    [text, span],
  );
  const syntax = useMemo(
    () => highlightLines(text ?? "", hit.path),
    [text, hit.path],
  );
  const lines = useMemo(() => {
    if (text === undefined) return [];
    const starts = [0];
    for (let i = 0; i < text.length; i++)
      if (text[i] === "\n") starts.push(i + 1);
    return starts;
  }, [text]);
  useLayoutEffect(() => {
    if (ref.current)
      ref.current.scrollTop = Math.max(0, ((span?.line ?? 1) - 5) * LINE);
  }, [text, span]);
  if (error) return <Problem error={error} />;
  if (text === undefined)
    return (
      <p className="loading" role="status">
        Loading source…
      </p>
    );
  const first = Math.max(0, Math.floor(scroll / LINE) - 10),
    start = parts[0].length,
    end = start + parts[1].length,
    // Whole lines are already tinted. Part of one line needs its own mark.
    exact = !parts[1].includes("\n");
  function paint(line: number, from: number, to: number) {
    const chunks: ReactNode[] = [];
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
      role="region"
      aria-label={`Source of ${hit.path}`}
      onScroll={(e) => offset(e.currentTarget.scrollTop)}
    >
      <div style={{ height: lines.length * LINE, paddingTop: first * LINE }}>
        {lines.slice(first, first + 180).map((from, i) => {
          const index = i + first,
            to = (lines[index + 1] ?? text.length + 1) - 1;
          const a = Math.max(from, Math.min(to, start)),
            b = Math.max(a, Math.min(to, end));
          return (
            <div className={a < b ? "line picked" : "line"} key={index}>
              <i>{index + 1}</i>
              {paint(index, from, a)}
              {a < b && (
                <mark className={exact ? "exact" : undefined}>
                  {paint(index, a, b)}
                </mark>
              )}
              {paint(index, b, to)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Set by the app, so a source dialog can continue in Explorer. */
export const OpenInExplorer = createContext<
  { snapshot?: number; open: (hit: Hit) => void } | undefined
>(undefined);

/** Shows the exact source behind one result, without leaving the screen. */
export function SourceButton({
  ctx,
  hit,
  label,
  note,
  className = "link",
}: {
  ctx: Context;
  hit: Hit;
  label?: ReactNode;
  /** How this result is known, shown above the source. */
  note?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className={className}
        title={`Show the source in ${hit.path}`}
        onClick={() => setOpen(true)}
      >
        {label ?? hit.path}
      </button>
      {open && (
        <SourceDialog
          ctx={ctx}
          hit={hit}
          note={note}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function SourceDialog({
  ctx,
  hit,
  note,
  close,
}: {
  ctx: Context;
  hit: Hit;
  note?: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const explorer = useContext(OpenInExplorer);
  useLayoutEffect(() => dialog.current?.showModal(), []);
  const span = hit.reference?.span ?? hit.symbol?.span;
  return (
    <dialog
      ref={dialog}
      className="source-dialog"
      aria-label={`Source of ${hit.path}`}
      onClose={close}
    >
      <div className="pane-head">
        <Path path={hit.path} />
        {span && <span className="muted">line {span.line}</span>}
        <span className="spacer" />
        {explorer && explorer.snapshot === ctx.snapshot && (
          <button
            onClick={() => {
              dialog.current?.close();
              explorer.open(hit);
            }}
          >
            <FileSearch aria-hidden="true" /> Open in Explorer
          </button>
        )}
        <button
          className="quiet icon"
          aria-label="Close source"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <Source {...ctx} hit={hit} />
      <p className="source-note muted">
        {note && `${note}. `}Snapshot #{ctx.snapshot}
        {span && `, bytes [${span.start}, ${span.end})`}
      </p>
    </dialog>
  );
}

export function Evidence({
  site,
  path,
  ctx,
  label,
  className,
}: {
  site: Pick<Site, "source" | "name" | "kind" | "rule" | "status"> & {
    span?: Site["span"];
  };
  path: string;
  ctx: Context;
  label?: string;
  className?: string;
}) {
  return (
    <SourceButton
      ctx={ctx}
      className={className}
      note={`${site.kind}, ${site.status.toLowerCase()}, rule ${site.rule}`}
      label={
        <span>
          {label ?? path}
          {site.span && <span className="muted"> line {site.span.line}</span>}
        </span>
      }
      hit={{
        file: site.source,
        path,
        symbol: site.span && {
          name: site.name,
          qualified: site.name,
          kind: site.kind,
          span: site.span,
        },
      }}
    />
  );
}
