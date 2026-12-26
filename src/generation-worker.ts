import { generateBuilds, type Brief, type Catalogue } from "./generator";
import type { Atlas } from "./tree-model";

type Request = { catalogue: Catalogue; atlas: Atlas; brief: Brief };
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    self.postMessage({
      candidates: generateBuilds(data.catalogue, data.atlas, data.brief),
    });
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
