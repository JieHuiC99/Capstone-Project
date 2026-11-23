// Local object-detection service for camera AR (ADR-016), built like services/asr (ADR-008).
//
// The detector runs in WebAssembly (onnxruntime-web) and JPEGs are decoded in pure JavaScript, so
// the only native code is the signed node.exe (ADR-006). It listens on 127.0.0.1 only, so no
// firewall rule is involved. Frames are processed in memory and are never written to disk or
// logged (NFR-PRIV-02).
//
//   GET  /health   -> {status, model, loaded:{detector, clip}}
//   POST /detect   body: JPEG bytes (<= 500 KB)
//                  -> {width, height, model, detections:[{class_id, score, box:[x,y,w,h]}],
//                      timings:{decode_ms, infer_ms}}
//   POST /identify?x=&y=&w=&h=   body: JPEG (<= 500 KB); optional crop, normalised 0-1
//                  -> {model, concepts:[{id, score}] (top 5), timings:{decode_ms, infer_ms}}
//                  CLIP (ADR-017) is loaded on the first /identify only, so it costs no RAM
//                  until "What's this?" is used.
// Both models load on first use, each in its own worker thread, and are unloaded after
// VISION_IDLE_MIN idle minutes (RAM budget, Workstream R); the next request loads them again.
//
// Usage: node server.mjs [port]
//   env VISION_PORT, VISION_MODEL, VISION_INPUT, VISION_THREADS (default 4), VISION_MODEL_DIR,
//       VISION_IDLE_MIN (default 5; 0 keeps models loaded)
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CropError } from "./clip.mjs";
import { MODELS } from "./detect.mjs";
import { decodeJpeg, ImageError } from "./image.mjs";
import { createLazy } from "../shared/lazy.mjs";
import { spawnModel } from "./model-worker.mjs";

export const MAX_FRAME_BYTES = 500_000; // same limit as AR_MAX_FRAME_BYTES in Django
export const MIN_SCORE = 0.3; // Django applies the app's own (higher) threshold

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk); // over the limit: keep draining, answer 413 at the end
    });
    req.on("end", () =>
      size > limit
        ? reject(Object.assign(new Error("too large"), { status: 413 }))
        : resolve(Buffer.concat(chunks)),
    );
    req.on("error", reject);
  });
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

/** "x=..&y=..&w=..&h=.." -> {x, y, w, h}, or null when no crop is given. */
export function parseCrop(params) {
  const keys = ["x", "y", "w", "h"];
  if (!keys.some((k) => params.has(k))) return null;
  if (!keys.every((k) => params.has(k))) throw new CropError("crop needs x, y, w and h");
  return Object.fromEntries(keys.map((k) => [k, Number(params.get(k))]));
}

/**
 * The HTTP handler. `detector` is {name, detect(image) -> {detections, infer_ms}};
 * `getIdentifier` returns (a promise of) {name, identify(image, crop) -> {concepts, infer_ms}}.
 * Both are injectable, so tests need no model.
 */
export function createServer(detector, getIdentifier = null) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (req.method === "GET" && url.pathname === "/health") {
        const body = { status: "ok", model: detector.name };
        if (detector.loaded) body.loaded = detector.loaded(); // which models hold RAM now
        return json(res, 200, body);
      }
      if (req.method === "POST" && url.pathname === "/identify") {
        if (!getIdentifier) return json(res, 503, { error: "identification not available" });
        const crop = parseCrop(url.searchParams);
        const started = performance.now();
        const image = decodeJpeg(new Uint8Array(await readBody(req, MAX_FRAME_BYTES)));
        const decodeMs = Math.round(performance.now() - started);
        const identifier = await getIdentifier();
        const { concepts, infer_ms } = await identifier.identify(image, crop);
        return json(res, 200, {
          model: identifier.name,
          concepts,
          timings: { decode_ms: decodeMs, infer_ms },
        });
      }
      if (req.method === "POST" && url.pathname === "/detect") {
        const started = performance.now();
        const image = decodeJpeg(new Uint8Array(await readBody(req, MAX_FRAME_BYTES)));
        const decodeMs = Math.round(performance.now() - started);
        const { detections, infer_ms } = await detector.detect(image);
        return json(res, 200, {
          width: image.width,
          height: image.height,
          model: detector.name,
          detections,
          timings: { decode_ms: decodeMs, infer_ms },
        });
      }
      return json(res, 404, { error: "not found" });
    } catch (error) {
      if (error instanceof ImageError) return json(res, 422, { error: "expected a JPEG image" });
      if (error instanceof CropError) return json(res, 400, { error: "bad crop" });
      if (error.status === 413) return json(res, 413, { error: "too large" });
      console.error("vision error:", error.name); // never the frame or its contents
      return json(res, 500, { error: "internal error" });
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = Number(process.argv[2] || process.env.VISION_PORT || 8003);
  const model = process.env.VISION_MODEL || "yolox-nano";
  const size = Number(process.env.VISION_INPUT || 416);
  const threads = Number(process.env.VISION_THREADS || 4); // 4 halves latency (spike, ADR-016)
  const idleMin = Number(process.env.VISION_IDLE_MIN ?? 5); // 0 = keep models loaded
  if (!MODELS[model]) throw new Error(`unknown model ${model}`);
  // Each model loads in its own worker on first use and the worker ends after idleMin
  // minutes without requests, which returns its WebAssembly memory (model-worker.mjs).
  const log = (what) => (event) => console.log(`${what} ${event}`);
  const lazyModel = (kind, options) =>
    createLazy({
      load: () => spawnModel(kind, options),
      unload: (worker) => worker.terminate(),
      idleMs: idleMin * 60_000,
      onChange: log(kind === "detector" ? `Detector (${model})` : "CLIP"),
    });
  const detectorModel = lazyModel("detector", { model, size, threads, minScore: MIN_SCORE });
  const clipModel = lazyModel("identifier", { threads }); // "What's this?" (ADR-017)
  const detector = {
    name: `onnxruntime-web-wasm:${model}@${size}`,
    detect: (image) => detectorModel.use((worker) => worker.call({ image })),
    loaded: () => ({ detector: detectorModel.isLoaded(), clip: clipModel.isLoaded() }),
  };
  const getIdentifier = () => ({
    name: "onnxruntime-web-wasm:clip-vit-b32",
    identify: (image, crop) => clipModel.use((worker) => worker.call({ image, crop })),
  });
  createServer(detector, getIdentifier).listen(port, "127.0.0.1", () => {
    const unload = idleMin > 0 ? `unloaded after ${idleMin} min idle` : "kept loaded";
    console.log(
      `Vision (${detector.name}) on 127.0.0.1:${port} (localhost only). ` +
        `Models load on first use and are ${unload}.`,
    );
  });
}
