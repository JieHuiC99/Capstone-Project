// "What's this?" (FR-AR-04, ADR-017) without loading CLIP: stubbed identifier, synthetic tokenizer.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import jpeg from "jpeg-js";

import { promptsFor } from "../build-concepts.mjs";
import { clipInput, cropImage, CropError, loadConcepts, normalise, rank, SIZE, writeConcepts } from "../clip.mjs";
import { createServer, MAX_FRAME_BYTES, parseCrop } from "../server.mjs";
import { bytesToUnicode, createTokenizer, END, START } from "../tokenizer.mjs";

function solidJpeg(width, height) {
  const data = Buffer.alloc(width * height * 4, 128);
  return new Uint8Array(jpeg.encode({ width, height, data }, 80).data);
}

let server;
let base;
let loads = 0;
const crops = [];

before(async () => {
  const detector = { name: "stub-detector", detect: async () => ({ detections: [], infer_ms: 1 }) };
  const identifier = {
    name: "stub-clip",
    identify: async (image, crop) => {
      crops.push([image.width, image.height, crop]);
      return { concepts: [{ id: "tablet", score: 0.7 }, { id: "cell_phone", score: 0.2 }], infer_ms: 9 };
    },
  };
  server = createServer(detector, async () => {
    loads += 1;
    return identifier;
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test("identify returns ranked concepts and timings", async () => {
  const response = await fetch(`${base}/identify`, { method: "POST", body: solidJpeg(40, 30) });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.model, "stub-clip");
  assert.deepEqual(body.concepts.map((c) => c.id), ["tablet", "cell_phone"]);
  assert.equal(body.timings.infer_ms, 9);
  assert.deepEqual(crops.at(-1), [40, 30, null]);
});

test("identify passes a normalised crop", async () => {
  const response = await fetch(`${base}/identify?x=0.25&y=0.5&w=0.5&h=0.25`, {
    method: "POST",
    body: solidJpeg(40, 30),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(crops.at(-1)[2], { x: 0.25, y: 0.5, w: 0.5, h: 0.25 });
});

test("identify rejects an incomplete crop, a non-JPEG and an oversized body", async () => {
  const partial = await fetch(`${base}/identify?x=0.1&y=0.1`, { method: "POST", body: solidJpeg(8, 8) });
  assert.equal(partial.status, 400);
  assert.equal((await fetch(`${base}/identify`, { method: "POST", body: "text" })).status, 422);
  const big = new Uint8Array(MAX_FRAME_BYTES + 1);
  big.set([0xff, 0xd8, 0xff]);
  assert.equal((await fetch(`${base}/identify`, { method: "POST", body: big })).status, 413);
});

test("the identifier is requested per call (the real server caches it after the first load)", () => {
  assert.ok(loads >= 2);
});

test("identify without an identifier is 503", async () => {
  const bare = createServer({ name: "d", detect: async () => ({ detections: [], infer_ms: 0 }) });
  await new Promise((resolve) => bare.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${bare.address().port}/identify`;
  assert.equal((await fetch(url, { method: "POST", body: solidJpeg(8, 8) })).status, 503);
  bare.close();
});

test("crop parsing and bounds", () => {
  assert.equal(parseCrop(new URLSearchParams("")), null);
  assert.throws(() => parseCrop(new URLSearchParams("x=1")), CropError);
  const image = { width: 10, height: 10, data: new Uint8Array(300).map((_, i) => i % 256) };
  const crop = cropImage(image, { x: 0.2, y: 0.3, w: 0.5, h: 0.4 });
  assert.deepEqual([crop.width, crop.height], [5, 4]);
  assert.equal(crop.data[0], image.data[(3 * 10 + 2) * 3]);
  assert.throws(() => cropImage(image, { x: 0.8, y: 0, w: 0.5, h: 0.5 }), CropError);
  assert.throws(() => cropImage(image, { x: 0, y: 0, w: 0, h: 0.5 }), CropError);
});

test("CLIP input is 3x224x224, normalised with CLIP's mean and std", () => {
  const grey = { width: 300, height: 200, data: new Uint8Array(300 * 200 * 3).fill(128) };
  const tensor = clipInput(grey);
  assert.equal(tensor.length, 3 * SIZE * SIZE);
  assert.ok(Math.abs(tensor[0] - (128 / 255 - 0.48145466) / 0.26862954) < 1e-5);
});

test("ranking is a softmax over cosine similarity", () => {
  const table = { ids: ["a", "b"], dim: 2, vectors: Float32Array.from([1, 0, 0, 1]) };
  const ranked = rank([0.9, 0.1], table, 2);
  assert.deepEqual(ranked.map((r) => r.id), ["a", "b"]);
  assert.ok(Math.abs(ranked[0].score + ranked[1].score - 1) < 1e-9);
  assert.deepEqual([...normalise([3, 4])].map((v) => +v.toFixed(3)), [0.6, 0.8]);
});

test("concept table round-trips through concepts.bin", () => {
  const file = path.join(os.tmpdir(), `concepts-${process.pid}.bin`);
  writeConcepts(file, { ids: ["x", "y"], dim: 2, sha: "abc" }, Float32Array.from([1, 0, 0, 1]));
  const table = loadConcepts(file);
  fs.rmSync(file);
  assert.deepEqual(table.ids, ["x", "y"]);
  assert.equal(table.sha, "abc");
  assert.deepEqual([...table.vectors], [1, 0, 0, 1]);
});

test("prompts cover the English term and every extra name", () => {
  const prompts = promptsFor({ en: "tablet", names: ["iPad"] });
  assert.ok(prompts.includes("a photo of a tablet."));
  assert.ok(prompts.includes("a photo of a iPad."));
  assert.equal(prompts.length, 6);
});

test("tokenizer applies BPE merges in rank order with start and end markers", () => {
  const b = bytesToUnicode();
  assert.equal(b.size, 256);
  const vocab = { "c": 1, "a": 2, "t</w>": 3, "ca": 4, "cat</w>": 5, "a</w>": 6 };
  const merges = "#version: 0.2\nc a\nca t</w>\n";
  const encode = createTokenizer(vocab, merges);
  assert.deepEqual(encode("Cat"), [START, 5, END]);
  assert.deepEqual(encode("a  CAT"), [START, 6, 5, END]);
});

// Optional: the real CLIP vocabulary, when fetch-model has put it in the user cache.
const real = path.join(os.homedir(), ".cache", "capstone", "vision", "clip-vit-b32");
test(
  "tokenizer matches CLIP's own ids for 'a photo of a cat'",
  { skip: !fs.existsSync(path.join(real, "vocab.json")) && "CLIP vocabulary not fetched" },
  () => {
    const encode = createTokenizer(
      fs.readFileSync(path.join(real, "vocab.json"), "utf8"),
      fs.readFileSync(path.join(real, "merges.txt"), "utf8"),
    );
    assert.deepEqual(encode("a photo of a cat"), [49406, 320, 1125, 539, 320, 2368, 49407]);
  },
);
