// Object detectors for camera AR (ADR-016). Every model runs in onnxruntime-web's WebAssembly
// backend inside the signed node.exe, so there is no native code for Smart App Control to block.
//
// Output is the same for every model: COCO-80 class index (0-79), score 0-1 and a box
// [x, y, w, h] in pixels of the upright input image.
import os from "node:os";
import path from "node:path";

import { fitLongSide, letterbox } from "./image.mjs";

export const COCO80 = [
  "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat",
  "traffic light", "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat", "dog",
  "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "backpack", "umbrella",
  "handbag", "tie", "suitcase", "frisbee", "skis", "snowboard", "sports ball", "kite",
  "baseball bat", "baseball glove", "skateboard", "surfboard", "tennis racket", "bottle",
  "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple", "sandwich", "orange",
  "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair", "couch", "potted plant",
  "bed", "dining table", "toilet", "tv", "laptop", "mouse", "remote", "keyboard", "cell phone",
  "microwave", "oven", "toaster", "sink", "refrigerator", "book", "clock", "vase", "scissors",
  "teddy bear", "hair drier", "toothbrush",
]; // fmt: skip

// COCO category ids (1-90, with gaps) as used by TensorFlow SSD models, in COCO-80 order.
const COCO91_IDS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28,
  31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55,
  56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 67, 70, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 84,
  85, 86, 87, 88, 89, 90,
];
const COCO91_TO_80 = new Map(COCO91_IDS.map((id, index) => [id, index]));

/** Candidate models. Licences are recorded in ADR-016. */
export const MODELS = {
  "yolox-nano": { file: "yolox_nano.onnx", family: "yolox", sizes: [416] },
  "yolox-tiny": { file: "yolox_tiny.onnx", family: "yolox", sizes: [416] },
  "ssd-mobilenet-v1": { file: "ssd_mobilenet_v1_12.onnx", family: "ssd", sizes: [320, 416] },
  "ssd-mobilenet-v1-int8": { file: "ssd_mobilenet_v1_12-int8.onnx", family: "ssd", sizes: [320, 416] },
};

export function defaultModelDir() {
  return process.env.VISION_MODEL_DIR || path.join(os.homedir(), ".cache", "capstone", "vision");
}

export const iou = (a, b) => {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a[2] * a[3] + b[2] * b[3] - inter;
  return union > 0 ? inter / union : 0;
};

/** Class-wise non-maximum suppression; returns detections sorted by score. */
export function nms(detections, threshold = 0.45) {
  const kept = [];
  for (const d of [...detections].sort((a, b) => b.score - a.score)) {
    if (!kept.some((k) => k.class_id === d.class_id && iou(k.box, d.box) > threshold)) kept.push(d);
  }
  return kept;
}

/** Clamp a box to the image and round to whole pixels. */
function clampBox([x, y, w, h], width, height) {
  const x1 = Math.max(0, Math.min(width, x));
  const y1 = Math.max(0, Math.min(height, y));
  const x2 = Math.max(0, Math.min(width, x + w));
  const y2 = Math.max(0, Math.min(height, y + h));
  return [Math.round(x1), Math.round(y1), Math.round(x2 - x1), Math.round(y2 - y1)];
}

/** YOLOX input: letterboxed, BGR, CHW float32 in 0-255 (the official ONNX export). */
export function yoloxInput(image, size) {
  const { image: boxed, ratio } = letterbox(image, size);
  const plane = size * size;
  const tensor = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    tensor[i] = boxed.data[i * 3 + 2]; // B
    tensor[plane + i] = boxed.data[i * 3 + 1]; // G
    tensor[2 * plane + i] = boxed.data[i * 3]; // R
  }
  return { tensor, ratio };
}

/**
 * Decode YOLOX's raw head output [1, N, 85] (box offsets, sigmoid objectness, sigmoid class
 * scores) over strides 8/16/32 into detections in original-image pixels.
 */
export function yoloxDecode(output, size, ratio, width, height, minScore) {
  const found = [];
  let row = 0;
  for (const stride of [8, 16, 32]) {
    const cells = size / stride;
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++, row++) {
        const o = row * 85;
        const objectness = output[o + 4];
        if (objectness < minScore) continue;
        let best = 0;
        let classId = 0;
        for (let c = 0; c < 80; c++) {
          if (output[o + 5 + c] > best) [best, classId] = [output[o + 5 + c], c];
        }
        const score = objectness * best;
        if (score < minScore) continue;
        const cx = (output[o] + gx) * stride;
        const cy = (output[o + 1] + gy) * stride;
        const w = Math.exp(output[o + 2]) * stride;
        const h = Math.exp(output[o + 3]) * stride;
        const box = [(cx - w / 2) / ratio, (cy - h / 2) / ratio, w / ratio, h / ratio];
        found.push({ class_id: classId, score, box: clampBox(box, width, height) });
      }
    }
  }
  return found;
}

/** SSD outputs: boxes [ymin, xmin, ymax, xmax] normalised, COCO-91 class ids, scores. */
export function ssdDecode({ boxes, classes, scores, count }, width, height, minScore) {
  const found = [];
  for (let i = 0; i < count; i++) {
    const classId = COCO91_TO_80.get(Math.round(classes[i]));
    if (classId === undefined || scores[i] < minScore) continue;
    const [ymin, xmin, ymax, xmax] = boxes.slice(i * 4, i * 4 + 4);
    const box = [xmin * width, ymin * height, (xmax - xmin) * width, (ymax - ymin) * height];
    found.push({ class_id: classId, score: scores[i], box: clampBox(box, width, height) });
  }
  return found;
}

/**
 * Load one model; returns detect(image, {size, minScore}) -> {detections, infer_ms}.
 * `image` is upright RGB from image.mjs.
 */
export async function loadDetector(name, { modelDir = defaultModelDir(), threads = 1 } = {}) {
  const spec = MODELS[name];
  if (!spec) throw new Error(`unknown model ${name}`);
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = threads;
  const session = await ort.InferenceSession.create(path.join(modelDir, spec.file), {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  const inputName = session.inputNames[0];

  async function detect(image, { size = spec.sizes.at(-1), minScore = 0.3 } = {}) {
    if (!spec.sizes.includes(size)) throw new Error(`${name} does not support input ${size}`);
    const started = performance.now();
    let detections;
    if (spec.family === "yolox") {
      const { tensor, ratio } = yoloxInput(image, size);
      const feeds = { [inputName]: new ort.Tensor("float32", tensor, [1, 3, size, size]) };
      const out = await session.run(feeds);
      const raw = out[session.outputNames[0]].data;
      detections = yoloxDecode(raw, size, ratio, image.width, image.height, minScore);
    } else {
      const { image: small } = fitLongSide(image, size);
      const feeds = {
        [inputName]: new ort.Tensor("uint8", small.data, [1, small.height, small.width, 3]),
      };
      const out = await session.run(feeds);
      detections = ssdDecode(
        {
          boxes: out.detection_boxes.data,
          classes: out.detection_classes.data,
          scores: out.detection_scores.data,
          count: Number(out.num_detections.data[0]),
        },
        image.width,
        image.height,
        minScore,
      );
    }
    return { detections: nms(detections), infer_ms: Math.round(performance.now() - started) };
  }

  return { name, spec, detect, release: () => session.release() };
}
