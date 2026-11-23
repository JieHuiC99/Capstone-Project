// Runs one vision model (the detector or CLIP) in its own worker thread (../shared/worker.mjs),
// so server.mjs can end the worker when idle and get its WebAssembly memory back.
import { isMainThread, workerData } from "node:worker_threads";

import { serveWorker, spawnWorker } from "../shared/worker.mjs";
import { CropError } from "./clip.mjs";

/** Main thread: start a worker for `kind` ("detector" or "identifier"); resolves when loaded. */
export function spawnModel(kind, options = {}) {
  return spawnWorker(new URL(import.meta.url), { kind, options }, { errorTypes: { CropError } });
}

async function loadInWorker({ kind, options }) {
  if (kind === "detector") {
    const { loadDetector } = await import("./detect.mjs");
    const loaded = await loadDetector(options.model, { threads: options.threads });
    const run = ({ image }) =>
      loaded.detect(image, { size: options.size, minScore: options.minScore });
    await run({ image: { width: 64, height: 64, data: new Uint8Array(64 * 64 * 3) } }); // warm up
    return { name: `onnxruntime-web-wasm:${options.model}@${options.size}`, run };
  }
  if (kind === "identifier") {
    const { loadIdentifier } = await import("./clip.mjs");
    const loaded = await loadIdentifier({ threads: options.threads });
    return { name: loaded.name, run: ({ image, crop }) => loaded.identify(image, crop) };
  }
  throw new Error(`unknown model kind ${kind}`);
}

if (!isMainThread && workerData?.kind) await serveWorker(loadInWorker);
