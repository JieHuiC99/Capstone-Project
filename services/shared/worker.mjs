// Run a model in its own worker thread, so ending the worker returns all of its memory.
//
// WebAssembly memory only grows: freeing a model inside a running process keeps most of its
// RAM (probes, 23 Nov: onnxruntime-web CLIP kept 700 of 1,301 MB; ending a worker that held
// CLIP or Whisper went back to about 60 MB). The vision and speech services therefore load each
// model in a worker on first use and end it when idle (lazy.mjs). Inputs (frames, audio) are
// passed in memory only and never written to disk or logged (NFR-PRIV-01, NFR-PRIV-02).
import { Worker, parentPort, workerData } from "node:worker_threads";

/**
 * Main thread: start `url` as a worker with `data` and resolve once its model is loaded, as
 * {name, call(payload) -> Promise<result>, terminate()}. An error thrown in the worker is
 * re-created from its class name using `errorTypes` (e.g. {CropError}), otherwise as Error.
 */
export function spawnWorker(url, data, { errorTypes = {} } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(url, { workerData: data });
    const pending = new Map();
    let nextId = 0;
    let ready = false;

    const failAll = (error) => {
      for (const entry of pending.values()) entry.reject(error);
      pending.clear();
    };
    worker.on("message", (message) => {
      if (message.type === "ready") {
        ready = true;
        resolve({
          name: message.name,
          call: (payload) =>
            new Promise((res, rej) => {
              const id = nextId++;
              pending.set(id, { resolve: res, reject: rej });
              worker.postMessage({ id, payload });
            }),
          terminate: () => worker.terminate(),
        });
        return;
      }
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error) {
        const ErrorType = errorTypes[message.error.type] ?? Error;
        entry.reject(new ErrorType(message.error.message));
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

/**
 * Worker thread: `load(workerData)` returns {name, run(payload)}; then answer each call.
 * Only the error's class name and message cross back, never the input.
 */
export async function serveWorker(load) {
  const model = await load(workerData);
  parentPort.on("message", async ({ id, payload }) => {
    try {
      parentPort.postMessage({ id, result: await model.run(payload) });
    } catch (error) {
      const type = error?.constructor?.name ?? "Error";
      parentPort.postMessage({ id, error: { type, message: String(error?.message ?? error) } });
    }
  });
  parentPort.postMessage({ type: "ready", name: model.name });
}
