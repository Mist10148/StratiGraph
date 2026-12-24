import { useState, type CSSProperties } from "react";
import { count, languageClass, measured, percent } from "./core";
import "./charts.css";

type Category = { label: string; value: number | null };

/** What a whole is made of. Lengths are easier to compare than angles. */
export function StackedBar({
  items,
  unit,
  selected,
  select,
}: {
  items: { label: string; value: number }[];
  unit: string;
  selected?: string;
  select?: (label: string) => void;
}) {
  const rows = items
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value);
  const total = rows.reduce((sum, { value }) => sum + value, 0);
  if (!total) return <p className="muted">No {unit} here.</p>;
  return (
    <div className="stacked">
      <div className="stacked-bar" aria-hidden="true">
        {rows.map(({ label, value }) => (
          <i
            key={label}
            className={languageClass(label)}
            data-muted={!!selected && selected !== label}
            style={{ flexGrow: value }}
          />
        ))}
      </div>
      <ul aria-label={`${count(total)} ${unit}`}>
        {rows.map(({ label, value }) => {
          const content = (
            <>
              <i className={languageClass(label)} aria-hidden="true" />
              {label} <b>{count(value)}</b>{" "}
              <span className="muted">{percent(value, total)}</span>
            </>
          );
          return (
            <li key={label}>
              {select ? (
                <button
                  className="quiet"
                  aria-pressed={selected === label}
                  onClick={() => select(label)}
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A number with its bar, for one cell of a ranked table. */
export function BarCell({
  value,
  most,
  digits,
}: {
  value: number | null;
  most: number;
  digits?: number;
}) {
  return (
    <span className="bar-cell">
      <i
        aria-hidden="true"
        className={value === null ? "hatch" : undefined}
        style={
          {
            "--bar":
              value === null ? "100%" : `${(100 * value) / (most || 1)}%`,
          } as CSSProperties
        }
      />
      <span>
        {digits && value !== null ? value.toFixed(digits) : measured(value)}
      </span>
    </span>
  );
}

/** Values over time. A missing value leaves a gap, never a zero. */
export function LineChart({
  items,
  unit,
  select,
}: {
  items: Category[];
  unit: string;
  select?: (index: number) => void;
}) {
  const values = items.flatMap(({ value }) => (value === null ? [] : [value]));
  const [at, setAt] = useState<number>();
  if (!values.length)
    return <p className="muted">There are no comparable values to draw.</p>;
  const quarter = Math.max(0.01, ...values) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(quarter));
  const step = Math.max(0.01, Math.ceil(quarter / magnitude) * magnitude);
  const ceiling = step * 4;
  const coordinates = items.map(({ value }, index) => ({
    x: items.length === 1 ? 300 : 62 + (516 * index) / (items.length - 1),
    y: value === null ? null : 134 - (114 * value) / ceiling,
  }));
  return (
    <svg
      className="line-chart"
      viewBox="0 0 600 158"
      role="group"
      aria-label={`${unit}, ${items.length} points`}
      onPointerLeave={() => setAt(undefined)}
    >
      {[0, 1, 2, 3, 4].map((level) => {
        const y = 134 - (114 * level) / 4;
        return (
          <g key={level} className="chart-axis">
            <line x1="62" x2="578" y1={y} y2={y} />
            <text x="55" y={y + 4} textAnchor="end">
              {measured(level * step)}
            </text>
          </g>
        );
      })}
      {coordinates.map(({ x, y }, index) => {
        if (y === null) return null;
        const previous = coordinates[index - 1];
        return (
          <g key={index}>
            {previous && previous.y !== null && (
              <line
                className="trend-line"
                x1={previous.x}
                y1={previous.y}
                x2={x}
                y2={y}
              />
            )}
            <circle
              cx={x}
              cy={y}
              r="4.5"
              className={select ? "chart-interactive" : ""}
            />
            <circle
              cx={x}
              cy={y}
              r="14"
              className="chart-hit"
              tabIndex={0}
              role={select ? "button" : "img"}
              aria-label={`${items[index].label}, ${measured(items[index].value)} ${unit}`}
              onPointerEnter={() => setAt(index)}
              onFocus={() => setAt(index)}
              onBlur={() => setAt(undefined)}
              onClick={select ? () => select(index) : undefined}
              onKeyDown={(e) => {
                if (!select || (e.key !== "Enter" && e.key !== " ")) return;
                e.preventDefault();
                select(index);
              }}
            />
          </g>
        );
      })}
      {coordinates.map(
        ({ x }, index) =>
          (items.length <= 8 || index === 0 || index === items.length - 1) && (
            <text key={index} x={x} y="153" textAnchor="middle">
              {items[index].label}
            </text>
          ),
      )}
      {at !== undefined && coordinates[at] && coordinates[at].y !== null && (
        <text
          className="chart-value"
          x={Math.max(90, Math.min(510, coordinates[at].x))}
          y={Math.max(14, coordinates[at].y - 12)}
          textAnchor="middle"
        >
          {measured(items[at].value)}
        </text>
      )}
    </svg>
  );
}
