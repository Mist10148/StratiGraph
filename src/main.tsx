import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { Architecture } from "./architecture";
import { api, type Hit, type Job, type Project } from "./core";
import { Evolution } from "./evolution";
import { Findings } from "./findings";
import { Explorer } from "./explorer";
import { Notes } from "./notes";
import { Metrics } from "./metrics";
import { ModelLab } from "./model-lab";
import { Overview } from "./overview";
import { Settings } from "./settings";
import {
  busy,
  GithubDialog,
  Header,
  NeedsScan,
  NoFiles,
  Palette,
  Rail,
  scanLabel,
  screenDisabled,
  StatusBar,
  TabBar,
  Welcome,
  type Screen,
} from "./shell";

import { OpenInExplorer } from "./source";
import { Problem, Title } from "./ui";
import { Wiki } from "./wiki";
import "./theme.css";
import "./base.css";
import "./shell.css";

/** Everything opened in one snapshot, so Back returns to the same place. */
type Trail = { repo: string; snapshot: number; items: Hit[]; at: number };
const same = (a?: Hit, b?: Hit) =>
  a?.file === b?.file &&
  a?.entity === b?.entity &&
  a?.reference?.id === b?.reference?.id;

function App() {
  const [p, set] = useState<Project>();
  const [trail, setTrail] = useState<Trail>();
  const [selectionStatus, setSelectionStatus] = useState("");
  const [revision, setRevision] = useState<string>();
  const [composing, compose] = useState(false);
  const composed = useCallback(() => compose(false), []);
  const [screen, setScreen] = useState<Screen>("Overview");
  const [light, setLight] = useState(localStorage.theme !== "dark");
  const [roomy, setRoomy] = useState(localStorage.density === "roomy");
  const [error, warn] = useState("");
  const [dismissedJob, dismissJob] = useState<number>();
  const [pending, wait] = useState(false);
  const version = useRef(0);
  const github = useRef<HTMLDialogElement>(null);
  const palette = useRef<HTMLDialogElement>(null);
  const focusView = useRef(false);
  const go = useCallback((next: Screen) => {
    focusView.current = true;
    setScreen(next);
    requestAnimationFrame(() => {
      // The screen may already be open, so the effect below will not run.
      if (!focusView.current) return;
      focusView.current = false;
      document.getElementById("workspace-view")?.focus();
    });
  }, []);
  useLayoutEffect(() => {
    if (!focusView.current) return;
    focusView.current = false;
    document.getElementById("workspace-view")?.focus({ preventScroll: true });
  }, [screen]);
  const job = p?.event;
  const snap = p?.snapshot;
  const running = busy(job);
  const disabled = pending || running;
  const jobError = job?.job !== dismissedJob ? job?.error : undefined;
  const repo = p?.repo;
  const snapshot = snap?.id;
  const inPlace = trail?.repo === repo && trail?.snapshot === snapshot;
  const anchor = inPlace ? trail?.items[trail.at] : undefined;
  const select = useCallback(
    (hit?: Hit) => {
      setSelectionStatus("");
      if (!repo || !snapshot) return setTrail(undefined);
      setTrail((old) => {
        const current =
          old?.repo === repo && old.snapshot === snapshot ? old : undefined;
        if (!hit) return undefined;
        const items = current?.items.slice(0, current.at + 1) ?? [];
        if (same(items.at(-1), hit)) return current;
        const next = [...items, hit].slice(-50);
        return { repo, snapshot, items: next, at: next.length - 1 };
      });
    },
    [repo, snapshot],
  );
  const step = useCallback(
    (by: number) =>
      setTrail(
        (old) =>
          old && {
            ...old,
            at: Math.max(0, Math.min(old.items.length - 1, old.at + by)),
          },
      ),
    [],
  );
  const read = useCallback(
    (hit: Hit) => {
      select(hit);
      go("Explorer");
    },
    [select, go],
  );
  useEffect(() => {
    if (!trail || trail.repo !== repo || !snapshot || inPlace) return;
    let active = true;
    const { path, symbol, reference } = trail.items[trail.at];
    setSelectionStatus("Finding your selection in the new scan…");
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
        setTrail(hit ? { repo, snapshot, items: [hit], at: 0 } : undefined);
        setSelectionStatus(
          !hit
            ? `${path} is not in the new scan.`
            : (symbol && !hit.symbol) || reference
              ? "The exact place you had selected was not found in the new scan. Showing its file."
              : "",
        );
      },
      () => {
        if (!active) return;
        setTrail(undefined);
        setSelectionStatus(
          "Your selection could not be found in the new scan.",
        );
      },
    );
    return () => {
      active = false;
    };
  }, [repo, snapshot, trail, inPlace]);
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
      if (op === "pick" && next.repo !== p?.repo) go("Overview");
      if (op === "open_github") go("Wiki");
      if (op === "disconnect_github") go("Overview");
      if (next.repo !== p?.repo || !next.snapshot) {
        setTrail(undefined);
        setSelectionStatus("");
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
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("light", light);
    localStorage.theme = light ? "light" : "dark";
  }, [light]);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("roomy", roomy);
    localStorage.density = roomy ? "roomy" : "compact";
  }, [roomy]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        if (!document.querySelector("dialog[open]"))
          palette.current?.showModal();
      } else if (
        e.altKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [step]);
  const scan = { p, disabled, act };
  const openGithub = () => github.current?.showModal();
  const nav = {
    p,
    current: screen,
    go,
  };
  const failed = error || jobError;
  const nothing =
    snap?.report.indexed === 0 &&
    ["Explorer", "Wiki", "Architecture", "Findings", "Metrics"].includes(
      screen,
    );
  const page = () => {
    if (screen === "ML Lab")
      return <ModelLab repo={p?.repo} snapshot={snap?.id} />;
    if (!p?.repo) return <Welcome {...scan} openGithub={openGithub} />;
    if (screen === "Settings")
      return (
        <Settings
          p={p}
          disabled={disabled}
          act={act}
          light={light}
          setLight={setLight}
          roomy={roomy}
          setRoomy={setRoomy}
        />
      );
    if (screen === "History")
      return (
        <Evolution
          key={p.repo + ":" + revision}
          initialRevision={revision}
          selectedPath={anchor?.path}
          repo={p.repo}
          reloadKey={job?.historical}
          disabled={disabled}
          index={(revision) => void act("index_revision", { revision })}
        />
      );
    if (screen === "Notes")
      return (
        <Notes
          key={p.repo}
          repo={p.repo}
          snapshot={snap?.id}
          anchor={anchor}
          compose={composing}
          composed={composed}
        />
      );
    if (!snap) return <NeedsScan {...scan} what={screen} />;
    if (nothing) return <NoFiles overview={() => go("Overview")} />;
    const ctx = { repo: p.repo, snapshot: snap.id };
    switch (screen) {
      case "Overview":
        return (
          <Overview
            key={snap.id}
            p={p}
            disabled={disabled}
            explore={() => go("Explorer")}
            read={read}
            rescan={() => void act("start")}
            findings={() => go("Findings")}
            history={() => go("History")}
          />
        );
      case "Explorer":
        return (
          <Explorer
            {...ctx}
            key={snap.id}
            hit={anchor}
            choose={select}
            languages={Object.keys(snap.report.languages ?? {})}
            wiki={() => go("Wiki")}
            note={() => {
              compose(true);
              go("Notes");
            }}
            graph={() => go("Architecture")}
            reloadKey={job?.historical}
            back={trail && trail.at > 0 ? () => step(-1) : undefined}
            forward={
              trail && trail.at < trail.items.length - 1
                ? () => step(1)
                : undefined
            }
          />
        );
      case "Architecture":
        return (
          <Architecture
            {...ctx}
            key={snap.id}
            anchor={anchor}
            select={select}
            openFile={read}
          />
        );
      case "Findings":
        return <Findings {...ctx} key={snap.id} />;
      case "Wiki":
        return (
          <Wiki
            {...ctx}
            key={snap.id}
            updating={running}
            file={anchor}
            chooseFile={select}
            openFile={read}
            remote={p.remote?.url}
            graph={(hit) => {
              if (hit) select(hit);
              go("Architecture");
            }}
          />
        );
      case "Metrics":
        return (
          <Metrics
            {...ctx}
            anchor={anchor}
            select={select}
            open={read}
            history={() => go("History")}
            revision={(sha) => {
              setRevision(sha);
              if (!screenDisabled("History", p)) go("History");
            }}
          />
        );
    }
  };
  return (
    <OpenInExplorer value={{ snapshot, open: read }}>
      <div className="app">
        <a className="skip-workspace" href="#workspace">
          Skip to {screen}
        </a>
        <Rail {...nav} />
        <Header
          {...scan}
          light={light}
          setLight={setLight}
          openGithub={openGithub}
          find={() => palette.current?.showModal()}
        />
        <main id="workspace" tabIndex={-1} aria-label={screen}>
          {failed && (
            <Problem
              key={failed}
              error={failed}
              title={
                error
                  ? undefined
                  : job?.revision
                    ? "The commit was not indexed"
                    : snap
                      ? "The rescan did not finish"
                      : "The scan did not finish"
              }
            >
              {error ? (
                <button
                  onClick={() => {
                    warn("");
                    void act("status");
                  }}
                >
                  Reload
                </button>
              ) : (
                !job?.revision && (
                  <button
                    className="primary"
                    disabled={disabled}
                    onClick={() => void act("start")}
                  >
                    {snap ? "Try again" : scanLabel(p)}
                  </button>
                )
              )}
              {!p?.remote && !error && !job?.revision && (
                <button disabled={disabled} onClick={() => void act("pick")}>
                  Choose the folder
                </button>
              )}
              <button
                onClick={() => {
                  warn("");
                  dismissJob(job?.job);
                }}
              >
                Hide
              </button>
            </Problem>
          )}
          {selectionStatus && (
            <p className="notice" role="status">
              {selectionStatus}
            </p>
          )}
          {p?.repo &&
            (snap || screen === "Notes") &&
            !nothing &&
            ["Explorer", "Architecture", "Wiki", "Notes"].includes(screen) && (
              <Title hidden>{screen}</Title>
            )}
          <Fragment key={p?.repo}>{page()}</Fragment>
        </main>
        <StatusBar {...scan} />
        <TabBar {...nav} />
        <GithubDialog {...scan} dialog={github} error={error} />
        <Palette
          {...scan}
          dialog={palette}
          go={go}
          open={read}
          light={light}
          setLight={setLight}
        />
      </div>
    </OpenInExplorer>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
