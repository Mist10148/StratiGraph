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
