import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from "d3-force";

export type LayoutInput = {
  overview: boolean;
  ids: number[];
  links: [number, number][];
};

export function repositoryPositions({ ids, links }: LayoutInput) {
  const nodes = ids.map((id) => ({ id, x: 0, y: 0, vx: 0, vy: 0 }));
  // Initial positions form a deterministic spiral with a little extra width.
  nodes.forEach((node, index) => {
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    const radius = 18 * Math.sqrt(index);
    node.x = Math.cos(angle) * radius * 1.5;
    node.y = Math.sin(angle) * radius;
  });
  const pairs = new Set<string>();
  const edges = links.flatMap(([source, target]) => {
    const pair =
      source < target ? `${source}:${target}` : `${target}:${source}`;
    if (source === target || pairs.has(pair)) return [];
    pairs.add(pair);
    return [{ source, target }];
  });
  forceSimulation(nodes)
    .stop()
    .force("center", forceCenter(320, 210))
    .force(
      "links",
      forceLink<(typeof nodes)[number], (typeof edges)[number]>(edges)
        .id((node) => node.id)
        .distance(45),
    )
    .force("repel", forceManyBody().strength(-72))
    .force("collide", forceCollide(13))
    .force("x", forceX(320).strength(0.024))
    .force("y", forceY(210).strength(0.048))
    .tick(135);
  return nodes.map(({ x, y }) => ({ x, y }));
}
