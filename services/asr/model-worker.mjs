// Runs Whisper in its own worker thread (../shared/worker.mjs), so server.mjs can end the worker
// when idle and get its WebAssembly memory back (412 -> 59 MB, probe 23 Nov). Audio stays in
// memory only (NFR-PRIV-01).
import { isMainThread, workerData } from "node:worker_threads";

import { serveWorker, spawnWorker } from "../shared/worker.mjs";

/** Main thread: start the recogniser worker; resolves when the model is loaded. */
export function spawnRecognizer() {
  return spawnWorker(new URL(import.meta.url), { kind: "whisper" });
}

async function load() {
  const { loadRecognizer, MODEL_NAME } = await import("./recognizer.mjs");
  const transcribe = loadRecognizer();
  return { name: MODEL_NAME, run: ({ pcm, language }) => transcribe(pcm, language) };
}

if (!isMainThread && workerData?.kind === "whisper") await serveWorker(load);
