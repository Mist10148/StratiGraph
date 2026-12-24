import type { CSSProperties } from "react";
import { languageClass } from "./core";
import "./charts.css";

type Category = { label: string; value: number | null };
type Categories = {
  items: Category[];
  unit: string;
  selected?: string;
  select?: (label: string) => void;
};

const number = (value: number | null) =>
  value === null
    ? "Unavailable"
    : value.toLocaleString(undefined, { maximumFractionDigits: 2 });

export function DonutChart({ items, unit, selected, select }: Categories) {
  const total = items.reduce((sum, { value }) => sum + (value ?? 0), 0);
  let start = 0;
  if (!total) return <p>No measured {unit} in this scope.</p>;
  return (
    <div className="donut-chart">
      <svg viewBox="0 0 110 110" aria-hidden="true">
        {items.map(({ label, value }) => {
          if (!value) return null;
          const length = (100 * value) / total;
          const offset = -start;
          start += length;
          return (
            <circle
              key={label}
              cx="55"
              cy="55"
              r="43"
              pathLength="100"
              transform="rotate(-90 55 55)"
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={offset}
              className={`${languageClass(label)}${select ? " chart-interactive" : ""}`}
              data-muted={!!selected && selected !== label}
              onClick={select ? () => select(label) : undefined}
            >
              <title>
                {label} · {number(value)} {unit}
              </title>
            </circle>
          );
        })}
        <text x="55" y="54" className="donut-total">
          {number(total)}
        </text>
        <text x="55" y="67">
          {unit}
        </text>
      </svg>
      <ul
        className="chart-legend"
        aria-label={`Distribution of ${unit}, ${number(total)} total`}
      >
        {items.map(({ label, value }) => {
          const content = (
            <>
              <i aria-hidden="true" className={languageClass(label)} />
              <span>{label}</span>
              <strong>{number(value)}</strong>
              <span>
                {value === null ? "—" : `${number((100 * value) / total)}%`}
              </span>
            </>
          );
          return (
            <li key={label}>
              {select ? (
                <button
                  className="legend-entry"
                  aria-pressed={selected === label}
                  onClick={() => select(label)}
                >
                  {content}
                </button>
              ) : (
                <span className="legend-entry">{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function BarChart({ items, unit, selected, select }: Categories) {
  if (!items.length) return <p>No measurements in this scope.</p>;
  const maximum = Math.max(1, ...items.map(({ value }) => value ?? 0));
  return (
    <ul className="bar-chart" aria-label={unit}>
      {items.map(({ label, value }) => {
        const content = (
          <>
            <span className="bar-label">{label}</span>
            <span
              className="bar-value"
              style={
                {
                  "--bar-size": `${((value ?? 0) / maximum) * 100}%`,
                } as CSSProperties
              }
            >
              {number(value)}
            </span>
          </>
        );
        return (
          <li key={label}>
            {select ? (
              <button
                className="bar-entry"
                aria-pressed={selected === label}
                onClick={() => select(label)}
              >
                {content}
              </button>
            ) : (
              <span className="bar-entry">{content}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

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
  if (!values.length) return <p>No comparable measurements to plot.</p>;
  const quarter = Math.max(0.01, ...values) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(quarter));
  const step = Math.max(0.01, Math.ceil(quarter / magnitude) * magnitude);
  const ceiling = step * 4;
  const coordinates = items.map(({ value }, index) => ({
    x: items.length === 1 ? 300 : 62 + (516 * index) / (items.length - 1),
    y: value === null ? null : 134 - (114 * value) / ceiling,
  }));
  return (
    <svg className="line-chart" viewBox="0 0 600 158" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((level) => {
        const y = 134 - (114 * level) / 4;
        return (
          <g key={level} className="chart-axis">
            <line x1="62" x2="578" y1={y} y2={y} />
            <text x="55" y={y + 4} textAnchor="end">
              {number(level * step)}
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
              onClick={select ? () => select(index) : undefined}
            >
              <title>
                {items[index].label} · {number(items[index].value)} {unit}
              </title>
            </circle>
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
    </svg>
  );
}
