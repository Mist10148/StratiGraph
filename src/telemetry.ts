import { useSyncExternalStore } from "react";
import type { Context } from "./structure";

export type GraphMode = "Repository" | "Neighborhood";
export type Timing = {
  mode: GraphMode;
  stage: "Graph load" | "Graph layout";
  elapsedMs: number | null;
  outcome: "Completed" | "Failed";
  files?: number;
  links?: number;
};

type Sample = Context & Timing & { id: number };
const limit = 80;
let samples: Sample[] = [];
let nextSample = 0;
const subscribers = new Set<() => void>();

function subscribe(listener: () => void) {
  subscribers.add(listener);
  return () => subscribers.delete(listener);
}

function snapshot() {
  return samples;
}

export function recordTiming(ctx: Context, timing: Timing) {
  samples = [
    ...samples.slice(-(limit - 1)),
    { ...ctx, ...timing, id: ++nextSample },
  ];
  subscribers.forEach((listener) => listener());
}

export function useTimings({ repo, snapshot: id }: Context) {
  return useSyncExternalStore(subscribe, snapshot).filter(
    (sample) => sample.repo === repo && sample.snapshot === id,
  );
}
