import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";

/**
 * A panel edge. Drag it, use the arrow keys, or click it to step through
 * three widths, so no dragging is ever needed.
 */
export function Splitter({
  label,
  name,
  frame,
  side,
  initial,
  min,
  max,
}: {
  label: string;
  /** The CSS variable on the frame, and the saved setting. */
  name: string;
  frame: RefObject<HTMLElement | null>;
  side: "left" | "right";
  initial: number;
  min: number;
  max: number;
}) {
  const key = "width:" + name;
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem(key));
    return saved >= min && saved <= max ? saved : initial;
  });
  const drag = useRef<{ x: number; width: number; moved: boolean }>(null);
  const set = (next: number) => {
    const value = Math.round(Math.max(min, Math.min(max, next)));
    setWidth(value);
    localStorage.setItem(key, String(value));
  };
  const grow = side === "left" ? 1 : -1;
  function move(e: PointerEvent) {
    const from = drag.current;
    if (!from) return;
    const by = (e.clientX - from.x) * grow;
    if (Math.abs(by) > 3) from.moved = true;
    if (from.moved) set(from.width + by);
  }
  function press(e: KeyboardEvent) {
    const to = {
      ArrowLeft: width - 16 * grow,
      ArrowRight: width + 16 * grow,
      Home: min,
      End: max,
      Enter: initial,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  }
  const presets = [initial, max, min];
  return (
    <div
      ref={() => frame.current?.style.setProperty("--" + name, width + "px")}
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag, use the arrow keys, or click to change the width"
      tabIndex={0}
      onKeyDown={press}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, width, moved: false };
      }}
      onPointerMove={move}
      onPointerUp={() => {
        if (drag.current && !drag.current.moved)
          set(presets[(presets.indexOf(width) + 1) % presets.length]);
        drag.current = null;
      }}
      onPointerCancel={() => (drag.current = null)}
    />
  );
}

/** Buttons that choose one panel when the window has no room for all. */
export function PaneTabs<T extends string>({
  panes,
  value,
  onChange,
}: {
  panes: readonly (readonly [T, string])[];
  value: T;
  onChange: (pane: T) => void;
}) {
  return (
    <div className="pane-tabs segments" role="group" aria-label="Panel">
      {panes.map(([pane, label]) => (
        <button
          key={pane}
          data-tab={pane}
          aria-pressed={value === pane}
          onClick={() => onChange(pane)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
