import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Braces,
  Clock3,
  FileCode2,
  Files,
  ScanLine,
  SkipForward,
} from "lucide-react";
import { fileName, type Project } from "./core";
import { GraphPerformance, ScanCharts } from "./diagnostics";
import { Summary } from "./structure";
import { Title } from "./ui";

export function Overview({
  p,
  scan,
  explore,
}: {
  p: Project;
  scan: ReactNode;
  explore: () => void;
}) {
  const s = p.snapshot,
    r = s?.report;
  const skips = Object.entries(r?.skipped ?? {});
  return (
    <section className="scroll">
      <small>Project overview</small>
      <Title>{p.remote?.label ?? fileName(p.root)}</Title>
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
