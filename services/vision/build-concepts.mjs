// Encode the concept list (backend/content/concepts.json) with CLIP's text tower, once (ADR-017).
// Each concept gets the mean of several prompt embeddings ("a photo of a {name}."), L2-normalised.
// Output: <clip dir>/concepts.bin (JSON header with ids + float32 vectors). It is rebuilt only when
// concepts.json changes (its SHA-256 is stored in the header). The text model is not needed at run
// time, so the running service never loads it.
//
// Usage: node build-concepts.mjs [path/to/concepts.json]
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { clipDir, normalise, writeConcepts } from "./clip.mjs";
import { loadTokenizer } from "./tokenizer.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = ["a photo of a {}.", "a photo of the {}.", "a close-up photo of a {}."];

export function promptsFor(concept) {
  const names = [concept.en, ...(concept.names ?? [])];
  return names.flatMap((name) => TEMPLATES.map((t) => t.replace("{}", name)));
}

async function main() {
  const source = process.argv[2] || path.join(HERE, "..", "..", "backend", "content", "concepts.json");
  const raw = fs.readFileSync(source);
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  const dir = clipDir();
  const out = path.join(dir, "concepts.bin");
  if (fs.existsSync(out)) {
    const length = fs.readFileSync(out).readUInt32LE(0);
    const header = JSON.parse(fs.readFileSync(out).subarray(4, 4 + length).toString("utf8"));
    if (header.sha === sha) {
      console.log(`concepts.bin is up to date (${header.ids.length} concepts)`);
      return;
    }
  }
  const { concepts } = JSON.parse(raw.toString("utf8"));
  const encode = loadTokenizer(path.join(dir, "vocab.json"), path.join(dir, "merges.txt"));
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = 4;
  const session = await ort.InferenceSession.create(path.join(dir, "text_model.onnx"));
  const dim = 512;
  const vectors = new Float32Array(concepts.length * dim);
  const started = performance.now();
  for (const [i, concept] of concepts.entries()) {
    const sum = new Float32Array(dim);
    const prompts = promptsFor(concept);
    for (const prompt of prompts) {
      const ids = encode(prompt);
      const feeds = {
        input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
        attention_mask: new ort.Tensor("int64", BigInt64Array.from(ids, () => 1n), [1, ids.length]),
      };
      const embedding = normalise((await session.run(feeds)).text_embeds.data);
      for (let d = 0; d < dim; d++) sum[d] += embedding[d];
    }
    vectors.set(normalise(sum), i * dim);
  }
  writeConcepts(out, { ids: concepts.map((c) => c.id), dim, sha }, vectors);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`Wrote ${out}: ${concepts.length} concepts in ${seconds} s`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await main();
  process.exit(0);
}
