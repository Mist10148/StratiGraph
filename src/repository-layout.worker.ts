import { repositoryPositions, type LayoutInput } from "./repository-layout";
import { positions } from "./layout";

self.onmessage = (event: MessageEvent<LayoutInput>) => {
  const start = performance.now();
  const points = event.data.overview
    ? repositoryPositions(event.data)
    : positions(event.data.ids.length);
  self.postMessage({ points, elapsedMs: performance.now() - start });
};
