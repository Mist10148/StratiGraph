import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { invoke } from "@tauri-apps/api/core";

export type Config = {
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
export type Job = {
  job: number;
  repo: string;
  state: string;
  error?: string;
  report: Report;
  historical?: number;
  revision?: string;
};
export type Snapshot = {
  id: number;
  created: number;
  config: Config;
  grammar: string;
  report: Report;
};
export type Project = {
  repo: string;
  root: string;
  config: Config;
  snapshot?: Snapshot;
  event?: Job;
  defaults: Config;
  remote?: { url: string; label: string; branch: string };
};
export type Span = { line: number; column: number; start: number; end: number };
export type Site = {
  id: number;
  source: number;
  /** The declaration that contains the reference, when known. */
  owner?: string;
  target: number | null;
  kind: string;
  name: string;
  status: string;
  rule: string;
  reason: string;
  span: Span;
  candidates: { file: number; symbol: string; span: Span }[];
};
export type Hit = {
  file: number;
  entity?: number;
  reference?: Site;
  path: string;
  symbol?: { name: string; kind: string; qualified: string; span: Span };
};
export type Context = { repo: string; snapshot: number };

export function api<T>(
  repo: string | undefined,
  op: string,
  data: object = {},
) {
  return invoke<T>("request", { repo: repo ?? null, action: { op, ...data } });
}

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
export const count = (value: number) => value.toLocaleString("en-US");
export const percent = (part: number, whole: number) => {
  const share = (100 * part) / whole;
  return share > 0 && share < 1 ? "under 1%" : `${Math.round(share)}%`;
};
export const plural = (value: number, one: string, many = one + "s") =>
  `${count(value)} ${value === 1 ? one : many}`;
/** A missing measurement is a word, never a zero. */
export const measured = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "Unavailable"
    : value.toLocaleString("en-US", { maximumFractionDigits: 2 });

const languages = ["rust", "typescript", "python", "javascript"];
export function languageClass(language: string) {
  const name = language.toLowerCase();
  return "lang-" + (languages.includes(name) ? name : "other");
}

type Advice = { title: string; help: string };
const advice: [RegExp, Advice][] = [
  [
    /disk is full|disk I\/O error|os error 112\b/i,
    {
      title: "The disk is full or not responding",
      help: "Free some space on the drive that holds your Windows user folder, then try again. Your last saved results are still available.",
    },
  ],
  [
    /os error [23]\b|cannot find the (file|path)|Folder (unavailable|is not readable)/i,
    {
      title: "The file or folder could not be found",
      help: "It may have been moved, renamed or disconnected. Saved results are still available. Put it back and try again, or open the folder from its new place.",
    },
  ],
  [
    /os error 5\b|access is denied/i,
    {
      title: "Windows did not allow access",
      help: "Check that you can open this file or folder, then try again.",
    },
  ],
  [
    /Stale source|Source unavailable or changed|Source span changed|Path changed/i,
    {
      title: "This file changed after the scan",
      help: "Nothing is highlighted, because the saved position may be wrong. Rescan to read the file as it is now.",
    },
  ],
  [
    /Target file is absent/i,
    {
      title: "This file is not in the chosen snapshot",
      help: "It may have been added later, renamed or skipped by the scan. Choose another snapshot or another file.",
    },
  ],
  [
    /snapshot.*(expired|changed)|expired.*snapshot|No snapshot|(Finding|File|scope) expired/i,
    {
      title: "This scan is no longer available",
      help: "A newer scan replaced it. Reload, or rescan the project.",
    },
  ],
  [
    /Investigation was changed or removed/i,
    {
      title: "This note changed somewhere else",
      help: "Open it again to see the latest version before you edit it.",
    },
  ],
  [
    /Local Git history|No local Git history|no commits/i,
    {
      title: "Local Git history is not available",
      help: "This folder has no commits that StratiGraph can read. Everything from the scan still works.",
    },
  ],
  [
    /existing files are kept|new writable file|export filename|export folder/i,
    {
      title: "The file was not saved",
      help: "Choose a new file name in a folder you can write to. StratiGraph does not replace existing files.",
    },
  ],
  [
    /GitHub (credentials|returned HTTP (401|403|404))/i,
    {
      title: "GitHub did not allow access",
      help: "Check the address. For a private repository, the token needs Contents read access and may have expired.",
    },
  ],
  [
    /GitHub/i,
    {
      title: "GitHub could not be reached",
      help: "Check the address and your connection, then try again. Saved results are still available.",
    },
  ],
  [
    /API key|model access/i,
    {
      title: "Google did not accept the API key",
      help: "Nothing was answered. Your local results are unchanged.",
    },
  ],
  [
    /STRATIGRAPH_GEMINI_API_KEY/,
    {
      title: "Gemini is not set up",
      help: "Everything else works without it. To use it, set STRATIGRAPH_GEMINI_API_KEY before you start StratiGraph.",
    },
  ],
  [
    /Gemini request limit/i,
    {
      title: "The Gemini request limit was reached",
      help: "Try again later. Your local results are unchanged.",
    },
  ],
  [
    /Gemini/i,
    {
      title: "Gemini did not give a usable answer",
      help: "Your local results are unchanged. You can prepare a new request.",
    },
  ],
];
/** Says what happened and what to do next. The original text stays available. */
export function explain(error: string): Advice {
  return (
    advice.find(([pattern]) => pattern.test(error))?.[1] ?? {
      title: "That did not work",
      help: "Your saved results are unchanged. Try again, and see the details if it happens twice.",
    }
  );
}

export function useRequest<T>(
  repo: string,
  op: string,
  data: object | null,
  version?: number,
) {
  const key = data && JSON.stringify(data);
  const [retry, retryRequest] = useState(0);
  const request = JSON.stringify([repo, op, key, version, retry]);
  const [answer, setAnswer] = useState<{
    request: string;
    value?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (key === null) return;
    let active = true;
    api<T>(repo, op, JSON.parse(key))
      .then((value) => {
        if (active) setAnswer({ request, value });
      })
      .catch((error) => {
        if (active) setAnswer({ request, error: String(error) });
      });
    return () => {
      active = false;
    };
  }, [repo, op, key, request]);
  const current = answer?.request === request ? answer : undefined;
  return {
    value: current?.value,
    error: current?.error,
    loading: key !== null && !current,
    reload: () => retryRequest((n) => n + 1),
  };
}

/** The last loaded value, so a screen does not go blank while it reloads. */
export function useLatest<T>(value: T | undefined, scope: string) {
  const last = useRef<{ scope: string; value: T }>(undefined);
  if (value !== undefined) last.current = { scope, value };
  return value ?? (last.current?.scope === scope ? last.current.value : value);
}

/** Screen state that survives leaving the screen, for this app session. */
const kept = new Map<string, unknown>();
export function useKept<T>(key: string, initial: T) {
  const [state, setState] = useState<{ key: string; value: T }>(() => ({
    key,
    value: kept.has(key) ? (kept.get(key) as T) : initial,
  }));
  let value = state.value;
  if (state.key !== key) {
    value = kept.has(key) ? (kept.get(key) as T) : initial;
    setState({ key, value });
  }
  const set = useCallback(
    (next: T | ((old: T) => T)) =>
      setState((old) => {
        const before = old.key === key ? old.value : initial;
        const value =
          typeof next === "function" ? (next as (old: T) => T)(before) : next;
        kept.set(key, value);
        return { key, value };
      }),
    // The initial value only matters on first use of a key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [value, set] as const;
}
/** Restores the scroll position once the content is tall enough. */
export function useKeptScroll<T extends HTMLElement>(
  key: string,
  ready: boolean,
) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !ready) return;
    node.scrollTop = (kept.get("scroll:" + key) as number | undefined) ?? 0;
    const save = () => kept.set("scroll:" + key, node.scrollTop);
    node.addEventListener("scroll", save, { passive: true });
    return () => node.removeEventListener("scroll", save);
  }, [key, ready]);
  return ref;
}
