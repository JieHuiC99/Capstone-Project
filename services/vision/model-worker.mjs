// Runs one model (the detector or CLIP) in its own worker thread.
//
// onnxruntime-web's WebAssembly memory only grows: releasing a session in the main thread kept
// about 700 MB of CLIP's 1.3 GB (probe, 23 Nov). Terminating the worker that owns the wasm
// instance returns all of it, so each model lives in a worker that server.mjs ends when idle.
// Frames are handled in memory only, as in server.mjs (NFR-PRIV-02).
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

import { CropError } from "./clip.mjs";

/** Main thread: start a worker for `kind` and resolve once its model is loaded. */
export function spawnModel(kind, options = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { kind, options } });
    const pending = new Map();
    let nextId = 0;
    let ready = false;

    const failAll = (error) => {
      for (const { reject: fail } of pending.values()) fail(error);
      pending.clear();
    };
    worker.on("message", (message) => {
      if (message.type === "ready") {
        ready = true;
        resolve({
          name: message.name,
          call(payload) {
            return new Promise((res, rej) => {
              const id = nextId++;
              pending.set(id, { resolve: res, reject: rej });
              worker.postMessage({ id, ...payload });
            });
          },
          terminate: () => worker.terminate(),
        });
        return;
      }
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error) {
        const ErrorType = message.error === "CropError" ? CropError : Error;
        entry.reject(new ErrorType(message.error));
      } else {
        entry.resolve(message.result);
      }
    });
    worker.on("error", (error) => {
      if (!ready) reject(error);
      failAll(error);
    });
    worker.on("exit", () => {
      const error = new Error("model worker stopped");
      if (!ready) reject(error);
      failAll(error);
    });
  });
}

async function loadInWorker(kind, options) {
  if (kind === "detector") {
    const { loadDetector } = await import("./detect.mjs");
    const loaded = await loadDetector(options.model, { threads: options.threads });
    const name = `onnxruntime-web-wasm:${options.model}@${options.size}`;
    const run = ({ image }) =>
      loaded.detect(image, { size: options.size, minScore: options.minScore });
    await run({ image: { width: 64, height: 64, data: new Uint8Array(64 * 64 * 3) } }); // warm up
    return { name, run };
  }
  if (kind === "identifier") {
    const { loadIdentifier } = await import("./clip.mjs");
    const loaded = await loadIdentifier({ threads: options.threads });
    return { name: loaded.name, run: ({ image, crop }) => loaded.identify(image, crop) };
  }
  throw new Error(`unknown model kind ${kind}`);
}

if (!isMainThread && workerData?.kind) {
  const model = await loadInWorker(workerData.kind, workerData.options);
  parentPort.on("message", async ({ id, ...payload }) => {
    try {
      parentPort.postMessage({ id, result: await model.run(payload) });
    } catch (error) {
      parentPort.postMessage({ id, error: error instanceof CropError ? "CropError" : error.name });
    }
  });
  parentPort.postMessage({ type: "ready", name: model.name });
}
