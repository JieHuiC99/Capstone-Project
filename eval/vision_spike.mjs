// Camera-AR detector spike (ADR-016, NFR-PERF-04 groundwork).
//
// For each candidate model x input size x WebAssembly thread count, in a fresh Node process:
//   load time, decode time of a 640x480 JPEG, p50/p90 inference over N runs, process RSS.
// System memory in use is sampled while the ASR service and Ollama (qwen2.5:1.5b) are loaded
// (L-17). Optional accuracy smoke test on the developer's own photos in eval/raw/ (git-ignored):
//   eval/raw/ar_photos/*.jpg  and  eval/raw/ar_labels.csv  with columns  file,classes
//   (classes = COCO names separated by ';', e.g. "cup;book"; "potted plant|vase" means either
//   name counts; leave classes empty for a photo with no COCO object, which tests false alarms).
//   Person detections never count as extras: the app never labels people.
// Only the aggregate CSV eval/results/ar_detector_spike.csv is written (no per-photo rows).
//
// Usage (from the repo root):  node eval/vision_spike.mjs [--runs 50]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VISION = path.join(HERE, "..", "services", "vision");
const { COCO80, loadDetector, MODELS } = await import(pathToFileURL(path.join(VISION, "detect.mjs")).href);
const { decodeJpeg } = await import(pathToFileURL(path.join(VISION, "image.mjs")).href);
const jpeg = (await import(pathToFileURL(path.join(VISION, "node_modules", "jpeg-js", "index.js")).href)).default;

const LICENCES = {
  "yolox-nano": "Apache-2.0 (code+weights, Megvii)",
  "yolox-tiny": "Apache-2.0 (code+weights, Megvii)",
  "ssd-mobilenet-v1": "Apache-2.0 (ONNX Model Zoo / TF OD API)",
  "ssd-mobilenet-v1-int8": "Apache-2.0 (ONNX Model Zoo / TF OD API)",
};
const PHOTOS = path.join(HERE, "raw", "ar_photos");
const LABELS = path.join(HERE, "raw", "ar_labels.csv");
const OUT = path.join(HERE, "results", "ar_detector_spike.csv");

const pct = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};

/** A 640x480 noisy test frame, similar in size to a quality-0.5 phone snapshot. */
function testFrame() {
  const width = 640;
  const height = 480;
  const data = Buffer.alloc(width * height * 4);
  let seed = 42;
  for (let i = 0; i < width * height; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const v = 60 + ((seed >>> 16) % 140);
    data.set([v, (v + 40) % 256, (v + 90) % 256, 255], i * 4);
  }
  return new Uint8Array(jpeg.encode({ width, height, data }, 50).data);
}

function readLabels() {
  if (!fs.existsSync(LABELS) || !fs.existsSync(PHOTOS)) return [];
  const rows = fs.readFileSync(LABELS, "utf8").split(/\r?\n/).slice(1).filter(Boolean);
  return rows.map((row) => {
    const [file, classes = ""] = row.split(",");
    const groups = classes.split(";").map((c) => c.trim()).filter(Boolean).map((group) =>
      group.split("|").map((c) => {
        const id = COCO80.indexOf(c.trim());
        if (id < 0) throw new Error(`${LABELS}: unknown COCO class "${c.trim()}"`);
        return id;
      }),
    );
    return { file: path.join(PHOTOS, file.trim()), groups };
  });
}

/** Child mode: measure one configuration and print JSON. */
async function measureOne(model, size, threads, runs) {
  const started = performance.now();
  const detector = await loadDetector(model, { threads });
  const loadMs = performance.now() - started;

  const frame = testFrame();
  const decodeTimes = [];
  let image;
  for (let i = 0; i < 10; i++) {
    const t = performance.now();
    image = decodeJpeg(frame);
    decodeTimes.push(performance.now() - t);
  }
  for (let i = 0; i < 3; i++) await detector.detect(image, { size }); // warm-up
  const infer = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await detector.detect(image, { size });
    infer.push(performance.now() - t);
  }
  const rss = process.memoryUsage().rss;
  const systemUsed = os.totalmem() - os.freemem();

  const accuracy = {};
  const labels = readLabels();
  if (labels.length) {
    for (const threshold of [0.4, 0.5]) accuracy[threshold] = { hits: 0, wanted: 0, extra: 0 };
    for (const { file, groups } of labels) {
      const { detections } = await detector.detect(decodeJpeg(new Uint8Array(fs.readFileSync(file))), {
        size,
        minScore: 0.3,
      });
      for (const threshold of [0.4, 0.5]) {
        const found = new Set(detections.filter((d) => d.score >= threshold).map((d) => d.class_id));
        const a = accuracy[threshold];
        const allowed = new Set(groups.flat());
        a.wanted += groups.length;
        a.hits += groups.filter((g) => g.some((id) => found.has(id))).length;
        a.extra += [...found].filter((id) => id !== 0 && !allowed.has(id)).length;
      }
    }
  }
  console.log(
    JSON.stringify({
      loadMs,
      decodeP50: pct(decodeTimes, 50),
      p50: pct(infer, 50),
      p90: pct(infer, 90),
      rss,
      systemUsed,
      photos: labels.length,
      accuracy,
    }),
  );
}

/** "battery", "mains" or "unknown": laptop CPUs run far slower on battery (23 Nov: ~8x). */
function powerSource() {
  if (process.platform !== "win32") return "unknown";
  try {
    const out = execFileSync(
      "powershell",
      ["-NoProfile", "-Command", "(Get-CimInstance Win32_Battery).BatteryStatus"],
      { encoding: "utf8" },
    ).trim();
    if (!out) return "mains"; // no battery
    return out === "1" ? "battery" : "mains"; // 1 = discharging
  } catch {
    return "unknown";
  }
}

async function asrLoaded() {
  try {
    return (await fetch("http://127.0.0.1:8002/health")).ok;
  } catch {
    return false;
  }
}

async function llmLoaded() {
  try {
    const body = await (await fetch("http://127.0.0.1:11434/api/ps")).json();
    return (body.models || []).some((m) => m.name.startsWith("qwen2.5:1.5b"));
  } catch {
    return false;
  }
}

/**
 * "What's this?" spike (ADR-017): CLIP load, p50/p90 per identify, RSS, and top-1/top-3 on the
 * developer's photos labelled with concept ids in eval/raw/ar_concepts.csv (file,concepts; "a|b"
 * means either counts). Writes eval/results/ar_clip_spike.csv (aggregate only).
 */
async function measureClip(runs, threads) {
  const { loadIdentifier } = await import(pathToFileURL(path.join(VISION, "clip.mjs")).href);
  const started = performance.now();
  const clip = await loadIdentifier({ threads });
  const loadMs = performance.now() - started;
  const image = decodeJpeg(testFrame());
  for (let i = 0; i < 2; i++) await clip.identify(image);
  const times = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await clip.identify(image, { x: 0.3, y: 0.3, w: 0.4, h: 0.4 });
    times.push(performance.now() - t);
  }
  const rss = process.memoryUsage().rss;
  const systemUsed = os.totalmem() - os.freemem();
  const labelsFile = path.join(HERE, "raw", "ar_concepts.csv");
  let n = 0;
  let top1 = 0;
  let top3 = 0;
  if (fs.existsSync(labelsFile)) {
    for (const row of fs.readFileSync(labelsFile, "utf8").split(/\r?\n/).slice(1).filter(Boolean)) {
      const [file, wanted = ""] = row.split(",");
      const ok = new Set(wanted.split("|").map((s) => s.trim()).filter(Boolean));
      const unknown = [...ok].filter((id) => !clip.table.ids.includes(id));
      if (unknown.length) throw new Error(`${labelsFile}: unknown concept ${unknown.join(", ")}`);
      const photo = decodeJpeg(new Uint8Array(fs.readFileSync(path.join(PHOTOS, file.trim()))));
      const { concepts } = await clip.identify(photo, null, 3);
      n += 1;
      if (ok.has(concepts[0].id)) top1 += 1;
      if (concepts.some((c) => ok.has(c.id))) top3 += 1;
    }
  }
  return { loadMs, p50: pct(times, 50), p90: pct(times, 90), rss, systemUsed, n, top1, top3, concepts: clip.table.ids.length };
}

const args = process.argv.slice(2);
if (args[0] === "--one") {
  await measureOne(args[1], Number(args[2]), Number(args[3]), Number(args[4]));
} else if (args[0] === "--clip-one") {
  console.log(JSON.stringify(await measureClip(Number(args[1]), Number(args[2]))));
  process.exit(0);
} else if (args[0] === "--clip") {
  const runs = Number(args[args.indexOf("--runs") + 1]) || 30;
  const asr = await asrLoaded();
  const llm = await llmLoaded();
  const power = powerSource();
  console.log(`ASR loaded: ${asr}; qwen2.5:1.5b loaded: ${llm}; power: ${power}; runs: ${runs}`);
  const header = [
    "model", "threads", "runtime", "concepts", "load_ms", "identify_p50_ms", "identify_p90_ms",
    "runs", "process_rss_mb", "system_used_gb", "system_total_gb", "asr_loaded", "llm_loaded",
    "power", "photos", "top1", "top3", "licence",
  ]; // fmt: skip
  const rows = [header.join(",")];
  for (const threads of [1, 4]) {
    const out = execFileSync(
      process.execPath,
      [fileURLToPath(import.meta.url), "--clip-one", String(runs), String(threads)],
      { encoding: "utf8", maxBuffer: 1 << 20 },
    );
    const r = JSON.parse(out.trim().split("\n").at(-1));
    const row = [
      "clip-vit-b32 (Qdrant ONNX export)", threads, "onnxruntime-web 1.31.1 wasm", r.concepts,
      Math.round(r.loadMs), Math.round(r.p50), Math.round(r.p90), runs, Math.round(r.rss / 2 ** 20),
      (r.systemUsed / 2 ** 30).toFixed(2), (os.totalmem() / 2 ** 30).toFixed(2), asr, llm, power,
      r.n, r.n ? (r.top1 / r.n).toFixed(3) : "", r.n ? (r.top3 / r.n).toFixed(3) : "",
      '"MIT (OpenAI CLIP)"',
    ]; // fmt: skip
    rows.push(row.join(","));
    console.log(row.join(","), `(top-1 ${r.top1}/${r.n}, top-3 ${r.top3}/${r.n})`);
  }
  const out = path.join(HERE, "results", "ar_clip_spike.csv");
  fs.writeFileSync(out, `${rows.join("\n")}\n`);
  console.log(`Wrote ${path.relative(process.cwd(), out)}`);
} else {
  const runs = Number(args[args.indexOf("--runs") + 1]) || 50;
  const asr = await asrLoaded();
  const llm = await llmLoaded();
  const power = powerSource();
  console.log(`ASR loaded: ${asr}; qwen2.5:1.5b loaded: ${llm}; power: ${power}; runs: ${runs}`);
  const header = [
    "model", "input", "threads", "runtime", "load_ms", "decode_640x480_ms", "infer_p50_ms",
    "infer_p90_ms", "runs", "process_rss_mb", "system_used_gb", "system_total_gb", "asr_loaded",
    "llm_loaded", "power", "photos", "labels", "recall_at_0.4", "recall_at_0.5", "extra_classes_at_0.5",
    "licence",
  ]; // fmt: skip
  const rows = [header.join(",")];
  for (const [model, spec] of Object.entries(MODELS)) {
    for (const size of spec.sizes) {
      for (const threads of [1, 4]) {
        const out = execFileSync(
          process.execPath,
          [fileURLToPath(import.meta.url), "--one", model, String(size), String(threads), String(runs)],
          { encoding: "utf8", maxBuffer: 1 << 20 },
        );
        const r = JSON.parse(out.trim().split("\n").at(-1));
        const a4 = r.accuracy["0.4"];
        const a5 = r.accuracy["0.5"];
        const row = [
          model, size, threads, `onnxruntime-web 1.31.1 wasm`, Math.round(r.loadMs),
          r.decodeP50.toFixed(1), Math.round(r.p50), Math.round(r.p90), runs,
          Math.round(r.rss / 2 ** 20), (r.systemUsed / 2 ** 30).toFixed(2),
          (os.totalmem() / 2 ** 30).toFixed(2), asr, llm, power, r.photos, a5 ? a5.wanted : 0,
          a4 ? (a4.hits / a4.wanted).toFixed(3) : "", a5 ? (a5.hits / a5.wanted).toFixed(3) : "",
          a5 ? a5.extra : "", `"${LICENCES[model]}"`,
        ]; // fmt: skip
        rows.push(row.join(","));
        console.log(row.join(","));
      }
    }
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${rows.join("\n")}\n`);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
}
