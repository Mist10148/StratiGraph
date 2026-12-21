import { test, expect } from "vitest";
import { fitGraph, positions } from "./layout";
import { repositoryPositions } from "./repository-layout";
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

test("repository layout is deterministic and fits connected and isolated files", () => {
  const input = {
    overview: true,
    ids: [1, 2, 3, 4, 5],
    links: [
      [1, 2],
      [1, 2],
      [2, 1],
      [3, 4],
      [5, 5],
    ] as [number, number][],
  };
  const points = repositoryPositions(input);
  expect(points).toEqual(repositoryPositions(input));
  expect(points).toEqual(
    repositoryPositions({
      ...input,
      links: [
        [1, 2],
        [3, 4],
      ],
    }),
  );
  expect(new Set(points.map(({ x, y }) => `${x},${y}`)).size).toBe(
    input.ids.length,
  );
  const { z, x, y } = fitGraph(points, true);
  for (const point of points) {
    expect(Math.abs((point.x - 320) * z + x)).toBeLessThan(300);
    expect(Math.abs((point.y - 210) * z + y)).toBeLessThan(160);
  }
});
