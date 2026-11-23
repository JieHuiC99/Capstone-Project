// Local object-detection service for camera AR (ADR-016), built like services/asr (ADR-008).
//
// The detector runs in WebAssembly (onnxruntime-web) and JPEGs are decoded in pure JavaScript, so
// the only native code is the signed node.exe (ADR-006). It listens on 127.0.0.1 only, so no
// firewall rule is involved. Frames are processed in memory and are never written to disk or
// logged (NFR-PRIV-02).
//
//   GET  /health   -> {status, model}
//   POST /detect   body: JPEG bytes (<= 500 KB)
//                  -> {width, height, model, detections:[{class_id, score, box:[x,y,w,h]}],
//                      timings:{decode_ms, infer_ms}}
//
// Usage: node server.mjs [port]
//   env VISION_PORT, VISION_MODEL, VISION_INPUT, VISION_THREADS (default 4), VISION_MODEL_DIR
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadDetector } from "./detect.mjs";
import { decodeJpeg, ImageError } from "./image.mjs";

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

/**
 * The HTTP handler. `detector` is {name, detect(image) -> {detections, infer_ms}} and is
 * injectable, so tests need no model.
 */
export function createServer(detector) {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/health") {
        return json(res, 200, { status: "ok", model: detector.name });
      }
      if (req.method === "POST" && req.url === "/detect") {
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
  const started = performance.now();
  const threads = Number(process.env.VISION_THREADS || 4); // 4 halves latency (spike, ADR-016)
  const loaded = await loadDetector(model, { threads });
  const detector = {
    name: `onnxruntime-web-wasm:${model}@${size}`,
    threads,
    detect: (image) => loaded.detect(image, { size, minScore: MIN_SCORE }),
  };
  await detector.detect({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 3) }); // warm up
  createServer(detector).listen(port, "127.0.0.1", () => {
    const ms = Math.round(performance.now() - started);
    console.log(`Vision (${detector.name}) on 127.0.0.1:${port} (localhost only), ready in ${ms} ms.`);
  });
}
