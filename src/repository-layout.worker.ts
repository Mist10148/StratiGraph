import { repositoryPositions, type LayoutInput } from "./repository-layout";

self.onmessage = (event: MessageEvent<LayoutInput>) => {
  self.postMessage(repositoryPositions(event.data));
};
