import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  BookOpen,
  Boxes,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  Ellipsis,
  FileSearch,
  Folder,
  FolderOpen,
  GitBranch,
  GitCompare,
  LayoutDashboard,
  ListChecks,
  LoaderCircle,
  Moon,
  Network,
  NotebookPen,
  RefreshCw,
  Search,
  Settings2,
  Square,
  Sun,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { api, count, fileName, type Hit, type Job, type Project } from "./core";
import { useView, type StructureReport } from "./structure";
import { Path, Problem, Strata, Title } from "./ui";

export type Screen =
  | "Overview"
  | "Explorer"
  | "Wiki"
  | "Architecture"
  | "Findings"
  | "Metrics"
  | "History"
  | "Notes"
  | "ML Lab"
  | "Settings";

const groups: { name?: string; screens: [Screen, LucideIcon][] }[] = [
  { screens: [["Overview", LayoutDashboard]] },
  {
    name: "Read",
    screens: [
      ["Explorer", FileSearch],
      ["Wiki", BookOpen],
    ],
  },
  {
    name: "Structure",
    screens: [
      ["Architecture", Network],
      ["Findings", ListChecks],
    ],
  },
  {
    name: "Measure",
    screens: [
      ["Metrics", ChartNoAxesColumn],
      ["History", GitCompare],
    ],
  },
  { name: "Keep", screens: [["Notes", NotebookPen]] },
  {
    screens: [
      ["ML Lab", Boxes],
      ["Settings", Settings2],
    ],
  },
];
const phone: Screen[] = ["Overview", "Explorer", "Architecture", "Notes"];

/** Three layers, the middle one shifted: the strata in the name. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 4h12v4H8zM8 16h12v4H8z" />
      <path className="logo-shift" d="M4 10h12v4H4z" />
    </svg>
  );
}

export const busy = (job?: Job) =>
  !!job && ["scanning", "cancelling", "publishing"].includes(job.state);

export function screenDisabled(screen: Screen, p?: Project) {
  if (!p?.repo) return screen !== "Overview" && screen !== "ML Lab";
  return !!p.remote && screen === "History";
}

/** A button with a small list of actions. The browser handles Escape and outside clicks. */
export function Menu({
  label,
  className,
  trigger,
  children,
}: {
  label: string;
  className?: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  function place() {
    const from = button.current?.getBoundingClientRect();
    const box = panel.current;
    if (!from || !box) return;
    const { offsetWidth: width, offsetHeight: height } = box;
    const below = from.bottom + 4 + height <= innerHeight;
    box.style.left = `${Math.max(8, Math.min(from.left, innerWidth - width - 8))}px`;
    box.style.top = `${Math.max(8, below ? from.bottom + 4 : from.top - height - 4)}px`;
  }
  return (
    <>
      <button
        ref={button}
        className={className}
        aria-label={label}
        title={label}
        aria-expanded={open}
        popoverTarget={id}
      >
        {trigger}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        className="menu"
        onToggle={(e) => {
          setOpen(e.newState === "open");
          if (e.newState === "open") place();
        }}
        // Closes first, so a dialog opened here returns focus to the menu button.
        onClickCapture={(e) => {
          if (!(e.target as Element).closest("button")) return;
          panel.current?.hidePopover();
          button.current?.focus();
        }}
      >
        {children}
      </div>
    </>
  );
}

type Go = (screen: Screen) => void;

function ScreenButton({
  screen,
  Icon,
  current,
  p,
  go,
}: {
  screen: Screen;
  Icon: LucideIcon;
  current: Screen;
  p?: Project;
  go: Go;
}) {
  const disabled = screenDisabled(screen, p);
  return (
    <button
      className="quiet"
      disabled={disabled}
      title={
        disabled && p?.remote
          ? "History needs a local folder. This project is tracked from GitHub."
          : screen
      }
      aria-current={current === screen ? "page" : undefined}
      onClick={() => go(screen)}
    >
      <Icon aria-hidden="true" />
      <span>{screen}</span>
    </button>
  );
}

export function Rail(props: { current: Screen; p?: Project; go: Go }) {
  return (
    <nav className="rail" aria-label="Screens">
      <div className="brand">
        <Logo />
        <span>StratiGraph</span>
      </div>
      {groups.map(({ name, screens }, i) => (
        <div
          className="rail-group"
          key={i}
          role="group"
          aria-label={name ?? (i ? "Tools" : "Project")}
        >
          {name && <span aria-hidden="true">{name}</span>}
          {screens.map(([screen, Icon]) => (
            <ScreenButton key={screen} screen={screen} Icon={Icon} {...props} />
          ))}
        </div>
      ))}
    </nav>
  );
}

export function TabBar(props: { current: Screen; p?: Project; go: Go }) {
  const all = groups.flatMap(({ screens }) => screens);
  const more = all.filter(([screen]) => !phone.includes(screen));
  return (
    <nav className="tabbar" aria-label="Screens">
      {all
        .filter(([screen]) => phone.includes(screen))
        .map(([screen, Icon]) => (
          <ScreenButton key={screen} screen={screen} Icon={Icon} {...props} />
        ))}
      <Menu
        label="More screens"
        className={
          "quiet" + (phone.includes(props.current) ? "" : " tabbar-current")
        }
        trigger={
          <>
            <Ellipsis aria-hidden="true" />
            <span>
              {phone.includes(props.current) ? "More" : props.current}
            </span>
          </>
        }
      >
        {more.map(([screen, Icon]) => (
          <ScreenButton key={screen} screen={screen} Icon={Icon} {...props} />
        ))}
      </Menu>
    </nav>
  );
}

export type ScanProps = {
  p?: Project;
  disabled: boolean;
  act: (op: string, data?: object) => Promise<boolean>;
};
export const scanLabel = (p?: Project) =>
  p?.remote ? "Sync branch" : p?.snapshot ? "Rescan" : "Start scan";

export function Header({
  p,
  disabled,
  act,
  light,
  setLight,
  openGithub,
  find,
}: ScanProps & {
  light: boolean;
  setLight: (light: boolean) => void;
  openGithub: () => void;
  find: () => void;
}) {
  const name = p?.remote?.label ?? (p?.root ? fileName(p.root) : "No project");
  const theme = light ? "Switch to dark theme" : "Switch to light theme";
  return (
    <header className="top">
      <Menu
        label={`Project: ${name}`}
        className="quiet project"
        trigger={
          <>
            <Folder aria-hidden="true" />
            <strong>{name}</strong>
            {p?.snapshot && (
              <span className="muted">Snapshot #{p.snapshot.id}</span>
            )}
            <ChevronDown aria-hidden="true" />
          </>
        }
      >
        {p?.repo && (
          <p className="menu-note">
            {p.remote
              ? `${p.remote.url}, ${p.remote.branch || "default branch"}`
              : p.root}
          </p>
        )}
        <button
          className="quiet"
          disabled={disabled}
          onClick={() => void act("pick")}
        >
          <FolderOpen aria-hidden="true" /> Open folder
        </button>
        <button className="quiet" disabled={disabled} onClick={openGithub}>
          <GitBranch aria-hidden="true" /> Track a GitHub repository
        </button>
      </Menu>
      <button className="find" onClick={find}>
        <Search aria-hidden="true" />
        <span>{p?.snapshot ? "Find a symbol or file" : "Find a command"}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="top-actions">
        {p?.repo && (
          <button
            className="quiet scan"
            disabled={disabled}
            title={scanLabel(p)}
            onClick={() => void act("start")}
          >
            <RefreshCw aria-hidden="true" />
            <span>{scanLabel(p)}</span>
          </button>
        )}
        {p?.snapshot && !p.remote && (
          <Menu
            label="More ways to scan"
            className="quiet icon"
            trigger={<ChevronDown aria-hidden="true" />}
          >
            <button
              className="quiet two-line"
              disabled={disabled}
              onClick={() => void act("refresh")}
            >
              <b>Refresh</b>
              <span>Checks every file, reads only the changed ones</span>
            </button>
            <button
              className="quiet two-line"
              disabled={disabled}
              onClick={() => void act("start")}
            >
              <b>Rescan</b>
              <span>Reads every file again</span>
            </button>
          </Menu>
        )}
        <button
          className="quiet icon"
          aria-label={theme}
          title={theme}
          onClick={() => setLight(!light)}
        >
          {light ? <Moon /> : <Sun />}
        </button>
      </div>
    </header>
  );
}

function jobText(p?: Project) {
  const job = p?.event;
  const what = p?.remote ? "Sync" : p?.snapshot ? "Rescan" : "Scan";
  switch (job?.state) {
    case "scanning":
      return job.revision
        ? `Indexing commit ${job.revision.slice(0, 10)}`
        : p?.snapshot
          ? "Rescanning, earlier results still work"
          : "Scanning";
    case "cancelling":
      return "Stopping the scan";
    case "publishing":
      return "Saving the results";
    case "cancelled":
      return p?.snapshot
        ? "Scan stopped. Earlier results still work"
        : "Scan stopped";
  }
  if (job?.error) return `${job.revision ? "Indexing" : what} failed`;
  if (p?.snapshot) return "Scan complete";
  return p?.repo ? "Not scanned yet" : "No project open";
}

export function StatusBar({ p, act }: ScanProps) {
  const job = p?.event;
  const running = busy(job);
  const snap = p?.snapshot;
  const Icon = running ? LoaderCircle : job?.error ? TriangleAlert : Check;
  return (
    <footer
      className={"status" + (!running && job?.error ? " failed" : "")}
      aria-label="Scan status"
    >
      <span className="status-state">
        {(running || job?.error || snap) && (
          <Icon aria-hidden="true" className={running ? "spin" : undefined} />
        )}
        <span role="status">{jobText(p)}</span>
      </span>
      {running && job ? (
        <>
          <span>
            {count(job.report.indexed)} read, {count(job.report.discovered)}{" "}
            found
          </span>
          <button
            disabled={job.state !== "scanning"}
            onClick={() => void act("cancel", { job: job.job })}
          >
            <Square aria-hidden="true" /> Cancel
          </button>
        </>
      ) : (
        snap && (
          <>
            {job?.error && <span>Showing snapshot #{snap.id}</span>}
            <span>
              {count(snap.report.indexed)} of {count(snap.report.discovered)}{" "}
              entries indexed
            </span>
            <Resolved repo={p.repo} snapshot={snap.id} />
          </>
        )
      )}
      <span className="spacer" />
      {snap && (
        <span className="status-time">
          Scanned{" "}
          {new Date(snap.created * 1000).toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}
        </span>
      )}
    </footer>
  );
}

function Resolved(ctx: { repo: string; snapshot: number }) {
  const { result } = useView<StructureReport>(ctx, {});
  if (!result) return null;
  return (
    <span className="status-resolved">
      {count(result.total - result.unresolved)} of {count(result.total)}{" "}
      references resolved
    </span>
  );
}

/** What a project screen shows before the first scan has finished. */
export function NeedsScan({
  what,
  p,
  disabled,
  act,
}: ScanProps & { what: string }) {
  const job = p?.event;
  return busy(job) ? (
    <section className="empty">
      <LoaderCircle className="spin" aria-hidden="true" />
      <Title>
        {job?.state === "publishing" ? "Saving the results" : "Scanning"}
      </Title>
      <p>
        {count(job!.report.indexed)} files read so far. {what} opens when the
        scan is finished.
      </p>
    </section>
  ) : (
    <section className="empty">
      <Strata />
      <Title>Scan this project first</Title>
      <p>
        {what} needs one scan. StratiGraph only reads your files. It never
        changes or runs them.
      </p>
      <button
        className="primary"
        disabled={disabled}
        onClick={() => void act("start")}
      >
        <RefreshCw aria-hidden="true" /> {scanLabel(p)}
      </button>
    </section>
  );
}

/** A finished scan that found nothing to read, so every list would be empty. */
export function NoFiles({ overview }: { overview: () => void }) {
  return (
    <section className="empty">
      <Strata />
      <Title>No source files were found</Title>
      <p>
        StratiGraph reads Rust, Python, JavaScript and TypeScript. Overview says
        what was skipped and why.
      </p>
      <button onClick={overview}>Open Overview</button>
    </section>
  );
}

export function Welcome({
  p,
  disabled,
  act,
  openGithub,
}: ScanProps & { openGithub: () => void }) {
  return (
    <section className="empty welcome">
      <Strata />
      <Title>Open a project to read</Title>
      <p>
        Find a symbol, read its exact source and see what depends on it.
        Everything stays on this computer.
      </p>
      <div className="row">
        <button
          className="primary"
          disabled={disabled}
          onClick={() => void act("pick")}
        >
          <FolderOpen aria-hidden="true" /> Open folder
        </button>
        <button disabled={disabled} onClick={openGithub}>
          <GitBranch aria-hidden="true" /> Track a GitHub repository
        </button>
      </div>
      <small>
        Reads Rust, Python, JavaScript and TypeScript
        {p?.defaults.bytes
          ? `, up to ${count(p.defaults.bytes / 1048576)} MiB per file`
          : ""}
        . Never changes or runs your code.
      </small>
    </section>
  );
}

export function GithubDialog({
  dialog,
  disabled,
  error,
  act,
}: ScanProps & {
  dialog: RefObject<HTMLDialogElement | null>;
  error?: string;
}) {
  return (
    <dialog
      ref={dialog}
      className="narrow"
      onClose={(e) => {
        const token = e.currentTarget.querySelector<HTMLInputElement>(
          'input[name="token"]',
        );
        if (token) token.value = "";
      }}
      aria-labelledby="github-title"
    >
      <h2 id="github-title">Track a GitHub repository</h2>
      <p className="muted">
        StratiGraph downloads one branch and reads it here. It never writes to
        GitHub.
      </p>
      <form
        className="stack"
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
            dialog.current?.close();
        }}
      >
        <label className="field">
          Repository address
          <input
            name="url"
            type="url"
            placeholder="https://github.com/owner/repository"
            required
            maxLength={250}
          />
        </label>
        <label className="field">
          Branch
          <input name="branch" placeholder="Default branch" maxLength={200} />
        </label>
        <label className="field">
          Token, only for a private repository
          <input
            name="token"
            type="password"
            autoComplete="off"
            maxLength={256}
            aria-describedby="github-token-note"
          />
          <small id="github-token-note">
            Use a fine-grained token for this repository with Contents read
            access. It is saved in Windows Credential Manager.
          </small>
        </label>
        {error && <Problem error={error} />}
        <div className="row end">
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="primary" type="submit" disabled={disabled}>
            Start tracking
          </button>
        </div>
      </form>
    </dialog>
  );
}

type Row = {
  id: string;
  group: string;
  label: ReactNode;
  text: string;
  run: () => void;
};
/**
 * Opens screens, symbols and files, and starts a scan. It deliberately has no
 * command that deletes or sends anything.
 */
export function Palette({
  dialog,
  p,
  disabled,
  act,
  go,
  open,
  light,
  setLight,
}: ScanProps & {
  dialog: RefObject<HTMLDialogElement | null>;
  go: Go;
  open: (hit: Hit) => void;
  light: boolean;
  setLight: (light: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [found, setFound] = useState<{ query: string; hits: Hit[] }>();
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const repo = p?.repo;
  const snapshot = p?.snapshot?.id;
  const term = query.trim();
  useEffect(() => {
    if (!repo || !snapshot || !term) return;
    let live = true;
    const timer = setTimeout(
      () =>
        api<{ hit: Hit }[]>(repo, "workspace_search", {
          snapshot,
          filter: {
            query: term,
            page: 0,
            mode: "matches",
            path: "",
            kind: "",
            language: "",
          },
        }).then(
          (rows) =>
            live &&
            setFound({
              query: term,
              hits: rows.slice(0, 12).map(({ hit }) => hit),
            }),
          () => live && setFound({ query: term, hits: [] }),
        ),
      120,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [repo, snapshot, term]);
  const current = found?.query === term ? found.hits : undefined;
  const rows = useMemo(() => {
    const commands: Row[] = groups
      .flatMap(({ screens }) => screens)
      .filter(([screen]) => !screenDisabled(screen, p))
      .map(([screen, Icon]) => ({
        id: screen,
        group: "Screens",
        text: screen,
        label: (
          <>
            <Icon aria-hidden="true" /> {screen}
          </>
        ),
        run: () => go(screen),
      }));
    if (p?.repo && !disabled)
      commands.push({
        id: "scan",
        group: "Actions",
        text: `${scanLabel(p)} scan`,
        label: (
          <>
            <RefreshCw aria-hidden="true" /> {scanLabel(p)}
          </>
        ),
        run: () => void act("start"),
      });
    commands.push({
      id: "theme",
      group: "Actions",
      text: "Switch theme light dark",
      label: (
        <>
          {light ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}{" "}
          {light ? "Switch to dark theme" : "Switch to light theme"}
        </>
      ),
      run: () => setLight(!light),
    });
    const hits: Row[] = (term ? (current ?? []) : []).map((hit) => ({
      id: `hit-${hit.file}-${hit.entity ?? "file"}`,
      group: "Symbols and files",
      text: hit.path,
      label: hit.symbol ? (
        <>
          <b className="mono">{hit.symbol.qualified}</b>
          <span className="muted">{hit.symbol.kind}</span>
          <Path path={hit.path} />
        </>
      ) : (
        <Path path={hit.path} />
      ),
      run: () => open(hit),
    }));
    const wanted = term.toLowerCase();
    return [
      ...hits,
      ...commands.filter((row) => row.text.toLowerCase().includes(wanted)),
    ];
  }, [p, disabled, act, go, open, light, setLight, term, current]);
  const active = Math.min(at, rows.length - 1);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active, rows]);
  function choose(row?: Row) {
    if (!row) return;
    dialog.current?.close();
    row.run();
  }
  const searching = !!term && !!snapshot && !current;
  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Find a symbol, file or screen"
      onClose={() => {
        setQuery("");
        setAt(0);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="search">
        <Search aria-hidden="true" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Find a symbol, file or screen"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={
            rows[active] ? `${id}-${rows[active].id}` : undefined
          }
          placeholder={snapshot ? "Symbol, file or screen" : "Screen or action"}
          maxLength={128}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              if (rows.length)
                setAt((active + step + rows.length) % rows.length);
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!searching) choose(rows[active]);
            }
          }}
        />
      </div>
      <ul id={id} role="listbox" aria-label="Results" ref={list}>
        {rows.map((row, i) => (
          <li key={row.id} role="presentation">
            {rows[i - 1]?.group !== row.group && (
              <h3 role="presentation">{row.group}</h3>
            )}
            <div
              id={`${id}-${row.id}`}
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setAt(i)}
              onClick={() => choose(row)}
            >
              {row.label}
            </div>
          </li>
        ))}
      </ul>
      <p role="status" className="muted">
        {searching
          ? "Searching…"
          : rows.length
            ? "Enter opens the marked line. Up and Down move it."
            : `Nothing matches “${term}” in this scan.`}
      </p>
    </dialog>
  );
}
