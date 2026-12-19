import { test, expect } from "vitest";
import { positions } from "./layout";
test("bounded maps give every file a distinct selectable rectangle", () => {
  for (let n = 1; n <= 80; n++) {
    const p = positions(n);
    expect(p).toHaveLength(n);
    expect(p[0]).toEqual({ x: 320, y: 210 });
    for (let i = 1; i < n; i++)
      if (
        p
          .slice(0, i)
          .some(
            (q) => Math.abs(q.x - p[i].x) < 150 && Math.abs(q.y - p[i].y) < 52,
          )
      )
        throw Error("Overlap at " + n);
  }
});
