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
  children,
}: {
  error: string;
  children?: ReactNode;
}) {
  const { title, help } = explain(error);
  return (
    <div className="problem" role="alert">
      <TriangleAlert aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{help}</p>
        {children && <div className="row">{children}</div>}
        <details>
          <summary>Details</summary>
          <code>{error}</code>
        </details>
      </div>
    </div>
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
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </section>
  );
}
