import { useEffect, useState } from "react";
import { api, type Context } from "./core";
import type { Finding } from "./findings";
import { recordTiming, type GraphMode } from "./telemetry";
export type StructureReport = {
  total: number;
  cycles: number;
  similarity_available: boolean;
  unresolved: number;
  definitions: string;
  projection: string;
  limitations: string;
  findings: Finding[];
  count: number;
};
export function useView<T>(
  { repo, snapshot }: Context,
  filter: object,
  graphMode?: GraphMode,
) {
  const [version, refresh] = useState(0);
  const key = JSON.stringify(filter);
  const request = JSON.stringify([repo, snapshot, key, version]);
  const [answer, set] = useState<{
    request: string;
    result?: T;
    error?: string;
  }>();
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const start = performance.now();
      const timed = (outcome: "Completed" | "Failed", result?: T) => {
        if (!graphMode) return;
        const graph = result as
          { nodes?: unknown[]; edges?: unknown[] } | undefined;
        recordTiming(
          { repo, snapshot },
          {
            mode: graphMode,
            stage: "Graph load",
            elapsedMs: performance.now() - start,
            outcome,
            files: graph?.nodes?.length,
            links: graph?.edges?.length,
          },
        );
      };
      void api<T>(repo, "structure", { snapshot, filter: JSON.parse(key) })
        .then((v) => {
          if (!active) return;
          timed("Completed", v);
          set({ request, result: v });
        })
        .catch((e) => {
          if (!active) return;
          timed("Failed");
          set({ request, error: String(e) });
        });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [repo, snapshot, key, request, graphMode]);
  return {
    result: answer?.request === request ? answer.result : undefined,
    error: answer?.request === request ? answer.error : undefined,
    reload: () => refresh((v) => v + 1),
  };
}
export function Summary(props: Context) {
  const { result: r, error } = useView<StructureReport>(props, {});
  return (
    <p>
      {error ||
        (r ? (
          <>
            {r.cycles} import {r.cycles === 1 ? "cycle" : "cycles"} ·{" "}
            {r.unresolved} unresolved of {r.total} sites · Review in Analysis
          </>
        ) : (
          "Loading structure…"
        ))}
    </p>
  );
}
