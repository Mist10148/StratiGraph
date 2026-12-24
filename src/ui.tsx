import type { ReactNode } from "react";
import {
  Check,
  CircleHelp,
  Info,
  Sigma,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { count, explain, fileName } from "./core";

/** The one main heading of a screen. It takes the focus when a screen opens. */
export function Title({
  hidden,
  children,
}: {
  hidden?: boolean;
  children: ReactNode;
}) {
  return (
    <h1
      id="workspace-view"
      tabIndex={-1}
      className={hidden ? "visually-hidden" : undefined}
    >
      {children}
    </h1>
  );
}

/** The file name first, so it stays readable when the folder is cut off. */
export function Path({ path }: { path: string }) {
  const name = fileName(path);
  const folder = path.slice(0, path.length - name.length);
  return (
    <span className="path-name" title={path}>
      <b>{name}</b>
      {folder && <span>{folder}</span>}
    </span>
  );
}

const kinds = {
  observed: Check,
  derived: Sigma,
  inferred: CircleHelp,
  predicted: Sparkles,
  unresolved: CircleHelp,
};
/** How a result is known. Always a word, with an icon and color to help. */
export function Known({
  as,
  children,
}: {
  as: keyof typeof kinds;
  children?: ReactNode;
}) {
  const Icon = kinds[as];
  return (
    <span className={"tag " + as}>
      <Icon aria-hidden="true" />
      {children ?? as[0].toUpperCase() + as.slice(1)}
    </span>
  );
}

export function Caution({
  title,
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <p className="caution">
      <Info aria-hidden="true" />
      <span>
        {title && <b>{title} </b>}
        {children}
      </span>
    </p>
  );
}

export function Incomplete({
  unresolved,
  total,
}: {
  unresolved: number;
  total?: number;
}) {
  if (!unresolved) return null;
  return (
    <Caution title="May be incomplete.">
      {count(unresolved)}
      {total !== undefined && ` of ${count(total)}`} references in this scan are
      unresolved.
    </Caution>
  );
}

export function Problem({
  error,
  title: what,
  children,
}: {
  error: string;
  /** What was being done, when the cause alone would not say it. */
  title?: string;
  children?: ReactNode;
}) {
  const { title, help } = explain(error);
  return (
    <div className="problem" role="alert">
      <TriangleAlert aria-hidden="true" />
      <div>
        <strong>{what ?? title}</strong>
        <p>
          {what && `${title}. `}
          {help}
        </p>
        {children && <div className="row">{children}</div>}
        <details>
          <summary>Details</summary>
          <code>{error}</code>
        </details>
      </div>
    </div>
  );
}

/** One symbol traced down through the layers that depend on it. */
export function Strata() {
  return (
    <svg className="strata" viewBox="0 0 136 88" aria-hidden="true">
      <path className="slab" d="M20.5 6.5h110v18h-110z" />
      <path className="slab on" d="M4.5 34.5h110v18h-110z" />
      <path className="slab" d="M20.5 62.5h110v18h-110z" />
      <path className="trace" d="M46 15.5v28H88v28" />
      <circle cx="46" cy="15.5" r="4" />
      <circle cx="46" cy="43.5" r="3" />
      <circle cx="88" cy="71.5" r="4" />
    </svg>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="empty">
      <Strata />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </section>
  );
}

export function Status({
  request,
  label,
}: {
  request: { error?: string; loading: boolean; reload: () => void };
  label: string;
}) {
  if (request.error)
    return (
      <Problem error={request.error}>
        <button onClick={request.reload}>Try again</button>
      </Problem>
    );
  return request.loading ? (
    <p role="status" className="muted">
      {label}
    </p>
  ) : null;
}
