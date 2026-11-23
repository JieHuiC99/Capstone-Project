// Download the candidate detectors (ADR-016) to the user cache, never the repo.
// Every file is checked against a pinned SHA-256 and its published size; a mismatch deletes it.
//   - SSD-MobileNetV1: hashes are the Git LFS sha256 published by the ONNX Model Zoo.
//   - YOLOX: the GitHub release publishes no digest, so the hash was fixed at the first download
//     on 23 Nov 2026 (size matches the release asset) and is used for every later download.
//   - CLIP ViT-B/32 (ADR-017, "What's this?"): the ONNX hashes are the Git LFS sha256 of the
//     Qdrant exports (MIT); vocab.json and merges.txt were hashed at the first download (23 Nov).
//     The text model is used only by build-concepts.mjs; the running service loads the image model.
// Usage: node fetch-model.mjs [model ...]   (default: all detectors and clip)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { defaultModelDir, MODELS } from "./detect.mjs";

const YOLOX = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0";
const ZOO =
  "https://github.com/onnx/models/raw/main/validated/vision/object_detection_segmentation/ssd-mobilenetv1/model";

export const FILES = {
  "yolox_nano.onnx": {
    url: `${YOLOX}/yolox_nano.onnx`,
    size: 3659407,
    sha256: "c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d",
  },
  "yolox_tiny.onnx": {
    url: `${YOLOX}/yolox_tiny.onnx`,
    size: 20219662,
    sha256: "427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7",
  },
  "ssd_mobilenet_v1_12.onnx": {
    url: `${ZOO}/ssd_mobilenet_v1_12.onnx`,
    size: 29461455,
    sha256: "b8fba5e404077d4048d27fcd1667e85e27e192eb9bf51e696c46a3acd7d21058",
  },
  "ssd_mobilenet_v1_12-int8.onnx": {
    url: `${ZOO}/ssd_mobilenet_v1_12-int8.onnx`,
    size: 9540809,
    sha256: "2b79e6a7fb1ec6a33f332b9b10d82d9de4b7b49dcd26b5946921bb356895c954",
  },
};

const QDRANT = "https://huggingface.co/Qdrant";
const CLIP_FILES = {
  "clip-vit-b32/vision_model.onnx": {
    url: `${QDRANT}/clip-ViT-B-32-vision/resolve/main/model.onnx`,
    size: 351686194,
    sha256: "c68d3d9a200ddd2a8c8a5510b576d4c94d1ae383bf8b36dd8c084f94e1fb4d63",
  },
  "clip-vit-b32/text_model.onnx": {
    url: `${QDRANT}/clip-ViT-B-32-text/resolve/main/model.onnx`,
    size: 254102519,
    sha256: "4dbe762b11e36488304471e439cde89da053ad7acaddbf9e096745d142ec8d8b",
  },
  "clip-vit-b32/vocab.json": {
    url: `${QDRANT}/clip-ViT-B-32-text/resolve/main/vocab.json`,
    size: 862328,
    sha256: "5047b556ce86ccaf6aa22b3ffccfc52d391ea4accdab9c2f2407da5b742d4363",
  },
  "clip-vit-b32/merges.txt": {
    url: `${QDRANT}/clip-ViT-B-32-text/resolve/main/merges.txt`,
    size: 524619,
    sha256: "9fd691f7c8039210e0fced15865466c65820d09b63988b0174bfe25de299051a",
  },
};

/** Files per model name: each detector is one file; "clip" is the four CLIP files. */
export function filesFor(model) {
  if (model === "clip") return Object.entries(CLIP_FILES);
  if (!MODELS[model]) throw new Error(`unknown model ${model}`);
  return [[MODELS[model].file, FILES[MODELS[model].file]]];
}

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : [...Object.keys(MODELS), "clip"];
const dir = defaultModelDir();
for (const [name, { url, size, sha256: expected }] of names.flatMap(filesFor)) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file) && sha256(file) === expected) {
    console.log(`${name}: already present`);
    continue;
  }
  console.log(`${name}: downloading...`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  if (fs.statSync(file).size !== size || sha256(file) !== expected) {
    fs.rmSync(file);
    throw new Error(`${name}: checksum mismatch, file removed`);
  }
  console.log(`${name}: ok`);
}
console.log(`Models ready in ${dir}`);
