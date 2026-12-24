export type LayoutInput = { ids: number[]; links: [number, number][] };
export type Placed = { id: number; x: number; y: number };
export type Route = {
  from: number;
  to: number;
  /** An SVG path in the same units as the files. */
  d: string;
  /** This link closes a loop, so it runs against the reading direction. */
  loop: boolean;
};
export type MapLayout = {
  files: Placed[];
  routes: Route[];
  alone: number[];
  width: number;
  height: number;
};

/** Size of one file on the map. x and y are its top left corner. */
export const box = { width: 128, height: 28 };
const gap = 42;
const row = 40;
/** A link that passes a column takes less room there than a file does. */
const lane = 0.55;

type Slot = { file?: number; to?: number; y: number; column: number };

/**
 * Files that use others stand on the left, the files they use on the right.
 * Files without links are returned apart. The same input always gives the
 * same map.
 */
export function layered({ ids, links }: LayoutInput): MapLayout {
  const known = new Set(ids);
  const targets = new Map<number, number[]>();
  const pairs: [number, number][] = [];
  const linked = new Set<number>();
  for (const [from, to] of links) {
    // A file that uses itself is not a dependency between files.
    if (from === to || !known.has(from) || !known.has(to)) continue;
    const list = targets.get(from) ?? [];
    if (list.includes(to)) continue;
    targets.set(from, [...list, to]);
    pairs.push([from, to]);
    linked.add(from).add(to);
  }
  const files = ids.filter((id) => linked.has(id));
  const alone = ids.filter((id) => !linked.has(id));

  // A link to a file that is still being visited closes a loop.
  const loops = new Set<string>();
  const state = new Map<number, "open" | "done">();
  const rank = new Map<number, number>();
  const visit = (id: number) => {
    state.set(id, "open");
    let steps = 0;
    for (const to of targets.get(id) ?? []) {
      if (state.get(to) === "open") loops.add(`${id}:${to}`);
      else {
        if (!state.has(to)) visit(to);
        steps = Math.max(steps, rank.get(to)! + 1);
      }
    }
    state.set(id, "done");
    rank.set(id, steps);
  };
  files.forEach((id) => state.has(id) || visit(id));

  const last = Math.max(0, ...rank.values());
  const columns: Slot[][] = Array.from({ length: last + 1 }, () => []);
  const at = new Map<number, Slot>();
  for (const file of files) {
    const column = last - rank.get(file)!;
    const slot = { file, column, y: 0 };
    at.set(file, slot);
    columns[column].push(slot);
  }
  const near = new Map<Slot, Slot[]>();
  const join = (a: Slot, b: Slot) => {
    near.set(a, [...(near.get(a) ?? []), b]);
    near.set(b, [...(near.get(b) ?? []), a]);
  };
  const paths = pairs.map(([from, to]) => {
    const start = at.get(from)!;
    const end = at.get(to)!;
    if (loops.has(`${from}:${to}`)) return { from, to };
    const stops = [start];
    for (let k = start.column + 1; k < end.column; k++) {
      // Links to the same file share a lane.
      let slot = columns[k].find((other) => other.to === to);
      if (!slot) columns[k].push((slot = { to, column: k, y: 0 }));
      stops.push(slot);
    }
    stops.push(end);
    stops.slice(1).forEach((stop, i) => join(stops[i], stop));
    return { from, to, stops };
  });

  const room = (slot: Slot) => (slot.file === undefined ? lane : 1);
  const total = (column: Slot[]) =>
    column.reduce((sum, slot) => sum + room(slot), 0);
  const height = Math.max(6, ...columns.map(total)) * row;
  const spread = () =>
    columns.forEach((column) => {
      const unit = height / (total(column) || 1);
      let y = 0;
      for (const slot of column) {
        slot.y = (y + room(slot) / 2) * unit;
        y += room(slot);
      }
    });
  spread();
  const pull = (slot: Slot) => {
    const list = near.get(slot);
    return list
      ? list.reduce((sum, other) => sum + other.y, 0) / list.length
      : height / 2;
  };
  // Move each file toward the files it is linked to, to reduce crossings.
  for (let round = 0; round < 24; round++) {
    columns.forEach((column) => {
      const order = new Map(column.map((slot) => [slot, pull(slot)]));
      column.sort((a, b) => order.get(a)! - order.get(b)!);
    });
    spread();
  }

  const left = (slot: Slot) => slot.column * (box.width + gap);
  const n = (value: number) => Math.round(value * 10) / 10;
  const routes = paths.map(({ from, to, stops }): Route => {
    const a = at.get(from)!;
    const b = at.get(to)!;
    if (!stops) {
      const half = box.width / 2;
      const down = box.height / 2;
      const depth = 46;
      return {
        from,
        to,
        loop: true,
        d: `M${n(left(a) + half)} ${n(a.y + down)}C${n(left(a) + half)} ${n(a.y + down + depth)} ${n(left(b) + half)} ${n(b.y + down + depth)} ${n(left(b) + half)} ${n(b.y + down + 3)}`,
      };
    }
    let x = left(a) + box.width;
    let y = a.y;
    let d = `M${n(x)} ${n(y)}`;
    stops.slice(1).forEach((stop) => {
      const end = left(stop) - (stop === b ? 3 : 0);
      const middle = (x + end) / 2;
      d += `C${n(middle)} ${n(y)} ${n(middle)} ${n(stop.y)} ${n(end)} ${n(stop.y)}`;
      x = end;
      y = stop.y;
      if (stop !== b) d += `H${n((x = left(stop) + box.width))}`;
    });
    return { from, to, loop: false, d };
  });
  return {
    files: files.map((id) => {
      const slot = at.get(id)!;
      return { id, x: left(slot), y: n(slot.y - box.height / 2) };
    }),
    routes,
    alone,
    width: columns.length * (box.width + gap) - gap,
    height,
  };
}

export type View = { z: number; x: number; y: number };
/** The view that shows the whole map in a panel of this size. */
export function fit(
  map: { width: number; height: number },
  panel: { width: number; height: number },
  margin = 20,
): View {
  const z = Math.max(
    0.1,
    Math.min(
      1.25,
      (panel.width - 2 * margin) / (map.width || 1),
      (panel.height - 2 * margin) / (map.height || 1),
    ),
  );
  return {
    z,
    x: (panel.width - map.width * z) / 2,
    y: (panel.height - map.height * z) / 2,
  };
}
