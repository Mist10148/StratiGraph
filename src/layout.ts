// Six first neighbors fit the initial viewport. Outer rings add six slots each.
export function positions(count: number) {
  const points = [{ x: 320, y: 210 }];
  for (let ring = 1; points.length < count; ring++) {
    const size = Math.min(6 * ring, count - points.length);
    for (let slot = 0; slot < size; slot++) {
      const angle = (slot * 2 * Math.PI) / size;
      points.push({
        x: 320 + ring * 225 * Math.cos(angle),
        y: 210 + ring * 143 * Math.sin(angle),
      });
    }
  }
  return points.slice(0, count);
}

export const graphCenter = { x: 320, y: 210 };

export function fitGraph(points: { x: number; y: number }[], compact: boolean) {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const z = Math.min(
    compact ? 1.65 : 1,
    570 / (right - left + 160),
    285 / (bottom - top + 65),
  );
  return {
    z,
    x: (graphCenter.x - (left + right) / 2) * z,
    y: (graphCenter.y - (top + bottom) / 2) * z,
  };
}
