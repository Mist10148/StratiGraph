import { layered, type LayoutInput } from "./layout";

self.onmessage = (event: MessageEvent<LayoutInput>) => {
  const start = performance.now();
  const layout = layered(event.data);
  self.postMessage({ layout, elapsedMs: performance.now() - start });
};
