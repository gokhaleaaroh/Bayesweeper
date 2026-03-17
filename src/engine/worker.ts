import type { WorkerRequest, WorkerResponse } from "./types.ts";
import { computeProbabilities } from "./probability.ts";
import { sampleConfiguration } from "./sampler.ts";

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const request = e.data;

  switch (request.type) {
    case "computeProbabilities": {
      const result = computeProbabilities(request.board);
      const response: WorkerResponse = { type: "probabilities", result };
      self.postMessage(response);
      break;
    }
    case "sampleConfiguration": {
      const mineMap = sampleConfiguration(request.board, request.safeCell);
      const response: WorkerResponse = { type: "configuration", mineMap };
      self.postMessage(response);
      break;
    }
  }
};
