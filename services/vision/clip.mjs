// "What's this?" (FR-AR-04, ADR-017): zero-shot identification with OpenAI CLIP ViT-B/32 (MIT) in
// onnxruntime-web's WebAssembly backend. The image tower embeds a crop; the result is compared with
// precomputed text embeddings of the concept list (backend/content/concepts.json), built once by
// build-concepts.mjs. Pixels are processed in memory only (NFR-PRIV-02).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { resize } from "./image.mjs";

export const SIZE = 224;
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const STD = [0.26862954, 0.26130258, 0.27577711];
const LOGIT_SCALE = 100; // CLIP's learned temperature for ViT-B/32

export function clipDir() {
  return process.env.VISION_CLIP_DIR || path.join(os.homedir(), ".cache", "capstone", "vision", "clip-vit-b32");
}

export class CropError extends Error {}

/** Cut a normalised crop {x, y, w, h} (0-1) out of an RGB image; null means the whole image. */
export function cropImage(image, crop) {
  if (!crop) return image;
  const { x, y, w, h } = crop;
  const ok = [x, y, w, h].every((v) => Number.isFinite(v)) && x >= 0 && y >= 0 && w > 0 && h > 0;
  if (!ok || x + w > 1.0001 || y + h > 1.0001) throw new CropError("crop must lie inside 0-1");
  const left = Math.floor(x * image.width);
  const top = Math.floor(y * image.height);
  const width = Math.max(1, Math.min(image.width - left, Math.round(w * image.width)));
  const height = Math.max(1, Math.min(image.height - top, Math.round(h * image.height)));
  const out = new Uint8Array(width * height * 3);
  for (let row = 0; row < height; row++) {
    const from = ((top + row) * image.width + left) * 3;
    out.set(image.data.subarray(from, from + width * 3), row * width * 3);
  }
  return { width, height, data: out };
}

/** CLIP preprocessing: shortest side to 224, centre crop 224x224, CLIP mean/std, CHW float32. */
export function clipInput(image) {
  const scale = SIZE / Math.min(image.width, image.height);
  const w = Math.max(SIZE, Math.round(image.width * scale));
  const h = Math.max(SIZE, Math.round(image.height * scale));
  const scaled = resize(image, w, h);
  const left = Math.floor((w - SIZE) / 2);
  const top = Math.floor((h - SIZE) / 2);
  const plane = SIZE * SIZE;
  const tensor = new Float32Array(3 * plane);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const from = ((top + y) * w + left + x) * 3;
      const to = y * SIZE + x;
      for (let c = 0; c < 3; c++) tensor[c * plane + to] = (scaled.data[from + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  return tensor;
}

export function normalise(vector) {
  let norm = 0;
  for (const v of vector) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return Float32Array.from(vector, (v) => v / norm);
}

/**
 * Rank concepts for one image embedding: cosine similarity x 100, softmax over all concepts.
 * `table` is {ids: string[], dim, vectors: Float32Array (ids.length x dim, each L2-normalised)}.
 */
export function rank(imageEmbedding, table, top = 5) {
  const image = normalise(imageEmbedding);
  const logits = table.ids.map((_, i) => {
    let dot = 0;
    for (let d = 0; d < table.dim; d++) dot += image[d] * table.vectors[i * table.dim + d];
    return LOGIT_SCALE * dot;
  });
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return table.ids
    .map((id, i) => ({ id, score: exps[i] / sum }))
    .sort((a, b) => b.score - a.score)
    .slice(0, top);
}

/** Read the concept table written by build-concepts.mjs (JSON header + float32 body). */
export function loadConcepts(file = path.join(clipDir(), "concepts.bin")) {
  const buffer = fs.readFileSync(file);
  const headerLength = buffer.readUInt32LE(0);
  const header = JSON.parse(buffer.subarray(4, 4 + headerLength).toString("utf8"));
  const body = buffer.subarray(4 + headerLength);
  const vectors = new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.length));
  return { ...header, vectors };
}

export function writeConcepts(file, { ids, dim, sha }, vectors) {
  const header = Buffer.from(JSON.stringify({ ids, dim, sha }), "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  fs.writeFileSync(file, Buffer.concat([length, header, Buffer.from(vectors.buffer)]));
}

/** Load the CLIP image tower once; returns identify(image, crop?) -> {concepts, infer_ms}. */
export async function loadIdentifier({ dir = clipDir(), threads = 4, concepts } = {}) {
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = threads;
  const session = await ort.InferenceSession.create(path.join(dir, "vision_model.onnx"), {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  const table = concepts ?? loadConcepts(path.join(dir, "concepts.bin"));

  async function identify(image, crop = null, top = 5) {
    const started = performance.now();
    const input = clipInput(cropImage(image, crop));
    const out = await session.run({ pixel_values: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) });
    return { concepts: rank(out.image_embeds.data, table, top), infer_ms: Math.round(performance.now() - started) };
  }

  return { name: "onnxruntime-web-wasm:clip-vit-b32", identify, table };
}
