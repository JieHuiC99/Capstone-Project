// Download the candidate detectors (ADR-016) to the user cache, never the repo.
// Every file is checked against a pinned SHA-256 and its published size; a mismatch deletes it.
//   - SSD-MobileNetV1: hashes are the Git LFS sha256 published by the ONNX Model Zoo.
//   - YOLOX: the GitHub release publishes no digest, so the hash was fixed at the first download
//     on 23 Nov 2026 (size matches the release asset) and is used for every later download.
// Usage: node fetch-model.mjs [model ...]   (default: all candidates)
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

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(MODELS);
const dir = defaultModelDir();
fs.mkdirSync(dir, { recursive: true });
for (const model of names) {
  if (!MODELS[model]) throw new Error(`unknown model ${model}`);
  const name = MODELS[model].file;
  const { url, size, sha256: expected } = FILES[name];
  const file = path.join(dir, name);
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
