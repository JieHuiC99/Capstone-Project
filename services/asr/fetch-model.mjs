// Download Whisper base (int8 ONNX, sherpa-onnx export, ~160 MB) to the user cache, never the repo.
// Each file is checked against the SHA-256 used in the ADR-008 measurements.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { defaultModelDir } from "./server.mjs";

const BASE = "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-base/resolve/main";
const FILES = {
  "base-encoder.int8.onnx": "0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11",
  "base-decoder.int8.onnx": "9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d",
  "base-tokens.txt": "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126",
};

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const dir = defaultModelDir();
fs.mkdirSync(dir, { recursive: true });
for (const [name, expected] of Object.entries(FILES)) {
  const file = path.join(dir, name);
  if (fs.existsSync(file) && sha256(file) === expected) {
    console.log(`${name}: already present`);
    continue;
  }
  console.log(`${name}: downloading...`);
  const response = await fetch(`${BASE}/${name}`);
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  if (sha256(file) !== expected) {
    fs.rmSync(file);
    throw new Error(`${name}: checksum mismatch, file removed`);
  }
  console.log(`${name}: ok`);
}
console.log(`Model ready in ${dir}`);
