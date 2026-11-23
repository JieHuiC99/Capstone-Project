// Tests for the vision service without loading a model (the detector is a stub).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import jpeg from "jpeg-js";

import { COCO80, iou, nms, ssdDecode, yoloxDecode, yoloxInput } from "../detect.mjs";
import {
  applyOrientation,
  decodeJpeg,
  exifOrientation,
  fitLongSide,
  isJpeg,
  letterbox,
  resize,
} from "../image.mjs";
import { createServer, MAX_FRAME_BYTES } from "../server.mjs";

function solidJpeg(width, height, [r, g, b] = [200, 40, 40]) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([r, g, b, 255], i * 4);
  return new Uint8Array(jpeg.encode({ width, height, data }, 80).data);
}

/** Insert a minimal big-endian EXIF APP1 segment holding one Orientation tag. */
function withOrientation(bytes, orientation) {
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0, 0, 0];
  const payload = [...Buffer.from("Exif\0\0"), ...tiff];
  const length = payload.length + 2;
  const app1 = [0xff, 0xe1, length >> 8, length & 0xff, ...payload];
  return new Uint8Array([...bytes.slice(0, 2), ...app1, ...bytes.slice(2)]);
} // fmt: skip

let server;
let base;
const seen = [];

before(async () => {
  server = createServer({
    name: "stub",
    detect: async (image) => {
      seen.push([image.width, image.height]);
      return { detections: [{ class_id: 41, score: 0.9, box: [1, 2, 3, 4] }], infer_ms: 5 };
    },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test("health reports the model", async () => {
  const body = await (await fetch(`${base}/health`)).json();
  assert.deepEqual(body, { status: "ok", model: "stub" });
});

test("JPEG frame returns detections with image size and timings", async () => {
  const response = await fetch(`${base}/detect`, { method: "POST", body: solidJpeg(64, 48) });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.width, 64);
  assert.equal(body.height, 48);
  assert.equal(body.model, "stub");
  assert.deepEqual(body.detections, [{ class_id: 41, score: 0.9, box: [1, 2, 3, 4] }]);
  assert.equal(body.timings.infer_ms, 5);
  assert.ok(body.timings.decode_ms >= 0);
});

test("non-JPEG body gives 422", async () => {
  const response = await fetch(`${base}/detect`, { method: "POST", body: "not an image" });
  assert.equal(response.status, 422);
});

test("frame over 500 KB gives 413", async () => {
  const big = new Uint8Array(MAX_FRAME_BYTES + 1);
  big.set([0xff, 0xd8, 0xff]);
  const response = await fetch(`${base}/detect`, { method: "POST", body: big });
  assert.equal(response.status, 413);
});

test("unknown route gives 404", async () => {
  assert.equal((await fetch(`${base}/nope`)).status, 404);
});

test("JPEG magic check", () => {
  assert.ok(isJpeg(solidJpeg(8, 8)));
  assert.ok(!isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47])));
});

test("EXIF orientation 6 (rotated phone photo) is read and applied", () => {
  const bytes = withOrientation(solidJpeg(40, 20), 6);
  assert.equal(exifOrientation(bytes), 6);
  const image = decodeJpeg(bytes);
  assert.deepEqual([image.width, image.height], [20, 40]);
  assert.equal(exifOrientation(solidJpeg(8, 8)), 1);
});

test("orientation maps pixels correctly", () => {
  // 2x1 image: red, blue. Orientation 6 (rotate 90 CW) gives 1x2: red on top, blue below.
  const image = { width: 2, height: 1, data: new Uint8Array([255, 0, 0, 0, 0, 255]) };
  const rotated = applyOrientation(image, 6);
  assert.deepEqual([rotated.width, rotated.height], [1, 2]);
  assert.deepEqual([...rotated.data], [255, 0, 0, 0, 0, 255]);
  const flipped = applyOrientation(image, 2);
  assert.deepEqual([...flipped.data], [0, 0, 255, 255, 0, 0]);
});

test("resize keeps a solid colour", () => {
  const image = { width: 4, height: 4, data: new Uint8Array(48).fill(77) };
  const out = resize(image, 3, 2);
  assert.deepEqual([out.width, out.height], [3, 2]);
  assert.ok(out.data.every((v) => v === 77));
});

test("letterbox scales by min ratio and pads with 114 at the right/bottom", () => {
  const image = { width: 800, height: 600, data: new Uint8Array(800 * 600 * 3).fill(10) };
  const { image: boxed, ratio } = letterbox(image, 416);
  assert.equal(ratio, 416 / 800);
  assert.equal(boxed.data[0], 10); // top-left is image
  const lastRow = (416 * 416 - 1) * 3; // bottom-right is padding (image height is 312)
  assert.equal(boxed.data[lastRow], 114);
});

test("fitLongSide never upscales", () => {
  const image = { width: 200, height: 100, data: new Uint8Array(200 * 100 * 3) };
  assert.equal(fitLongSide(image, 416).ratio, 1);
  const { image: small, ratio } = fitLongSide(image, 100);
  assert.equal(ratio, 0.5);
  assert.deepEqual([small.width, small.height], [100, 50]);
});

test("YOLOX input is BGR planar float", () => {
  const image = { width: 1, height: 1, data: new Uint8Array([1, 2, 3]) };
  const { tensor } = yoloxInput(image, 32);
  assert.deepEqual([tensor[0], tensor[32 * 32], tensor[2 * 32 * 32]], [3, 2, 1]);
});

test("YOLOX decode maps a grid cell back to original pixels", () => {
  const size = 32; // strides 8/16/32 -> 16 + 4 + 1 = 21 rows
  const out = new Float32Array(21 * 85);
  const row = 1 * 4 + 2; // stride 8, gy=1, gx=2
  out.set([0.5, 0.5, Math.log(2), Math.log(4), 0.9], row * 85);
  out[row * 85 + 5 + 41] = 0.8; // cup
  const [d] = yoloxDecode(out, size, 0.5, 100, 100, 0.3);
  assert.equal(d.class_id, 41);
  assert.ok(Math.abs(d.score - 0.72) < 1e-6);
  // centre (2.5*8, 1.5*8) = (20, 12); size 16x32 in letterbox pixels; / ratio 0.5
  assert.deepEqual(d.box, [24, 0, 32, 56]);
});

test("SSD decode converts COCO-91 ids and normalised boxes", () => {
  const found = ssdDecode(
    {
      boxes: [0.1, 0.2, 0.5, 0.6, 0, 0, 1, 1],
      classes: [47, 12], // 47 = cup; 12 is an unused COCO id
      scores: [0.8, 0.9],
      count: 2,
    },
    200,
    100,
    0.3,
  );
  assert.equal(found.length, 1);
  assert.equal(COCO80[found[0].class_id], "cup");
  assert.deepEqual(found[0].box, [40, 10, 80, 40]);
});

test("NMS keeps the best of overlapping boxes per class only", () => {
  const kept = nms([
    { class_id: 1, score: 0.6, box: [0, 0, 10, 10] },
    { class_id: 1, score: 0.9, box: [1, 1, 10, 10] },
    { class_id: 2, score: 0.5, box: [1, 1, 10, 10] },
  ]);
  assert.deepEqual(kept.map((d) => d.score), [0.9, 0.5]);
  assert.equal(iou([0, 0, 10, 10], [20, 20, 5, 5]), 0);
});

test("COCO-80 list has 80 classes", () => {
  assert.equal(COCO80.length, 80);
  assert.equal(COCO80[0], "person");
});
