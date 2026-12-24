import { expect, test } from "vitest";
import { box, fit, layered } from "./layout";

const link = (...pairs: string[]) =>
  pairs.map((p) => p.split(">").map(Number) as [number, number]);
const at = (map: ReturnType<typeof layered>, id: number) =>
  map.files.find((file) => file.id === id)!;

test("a file stands left of every file it uses", () => {
  const map = layered({
    ids: [1, 2, 3, 4, 5],
    links: link("1>2", "2>3", "1>3", "4>3"),
  });
  for (const [from, to] of link("1>2", "2>3", "1>3", "4>3"))
    expect(at(map, from).x).toBeLessThan(at(map, to).x);
  expect(map.alone).toEqual([5]);
  expect(map.routes).toHaveLength(4);
  expect(map.routes.some(({ loop }) => loop)).toBe(false);
});

test("loops are drawn once per direction and never hang the layout", () => {
  const map = layered({
    ids: [1, 2, 3],
    links: link("1>2", "2>3", "3>1", "2>2", "1>2"),
  });
  expect(map.files).toHaveLength(3);
  expect(map.routes).toHaveLength(3);
  expect(
    map.routes.filter(({ loop }) => loop).map(({ from, to }) => [from, to]),
  ).toEqual([[3, 1]]);
});

test("the largest map keeps files apart, repeatable and inside its size", () => {
  // Eighty files with a fixed spread of 150 links, some of them loops.
  const ids = Array.from({ length: 80 }, (_, i) => i + 1);
  const links = Array.from(
    { length: 150 },
    (_, i) =>
      [((i * 37) % 80) + 1, ((i * 53 + 7) % 80) + 1] as [number, number],
  );
  const map = layered({ ids, links });
  expect(map).toEqual(layered({ ids, links }));
  expect(map.files.length + map.alone.length).toBe(80);
  map.files.forEach((a, i) => {
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x + box.width).toBeLessThanOrEqual(map.width);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.y + box.height).toBeLessThanOrEqual(map.height);
    for (const b of map.files.slice(0, i))
      expect(
        Math.abs(a.x - b.x) >= box.width || Math.abs(a.y - b.y) >= box.height,
      ).toBe(true);
  });
});

test("links to files outside the view are ignored, and empty input works", () => {
  expect(layered({ ids: [1], links: link("1>9") }).alone).toEqual([1]);
  expect(layered({ ids: [], links: [] }).files).toEqual([]);
});

test("the whole map fits its panel with a margin", () => {
  const map = { width: 1600, height: 400 };
  const view = fit(map, { width: 800, height: 600 });
  expect(view.x).toBeCloseTo(20);
  expect(view.x + map.width * view.z).toBeCloseTo(780);
  expect(view.y).toBeGreaterThan(20);
});
