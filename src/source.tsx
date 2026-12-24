import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, type Hit } from "./core";
import { splitSource } from "./span";
import { highlightLines } from "./syntax";
import { Problem } from "./ui";

/** Must equal the line height of .code and .line in style.css. */
const LINE = 23;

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
  if (text === undefined) return <p className="loading">Loading source…</p>;
  const first = Math.max(0, Math.floor(scroll / LINE) - 10),
    start = parts[0].length,
    end = start + parts[1].length;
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
      onScroll={(e) => offset(e.currentTarget.scrollTop)}
    >
      <div style={{ height: lines.length * LINE, paddingTop: first * LINE }}>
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
