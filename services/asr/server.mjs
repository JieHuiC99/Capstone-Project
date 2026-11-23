// Local speech-recognition service for the Django backend (ADR-008).
//
// Whisper base (int8 ONNX) runs in WebAssembly via sherpa-onnx, and AAC is decoded by FAAD2
// compiled to WebAssembly, so the only native code is the signed node.exe: Smart App Control
// has nothing to block (ADR-006). It listens on 127.0.0.1 only, like Ollama, so no firewall
// rule is involved. Audio is processed in memory and never written to disk (NFR-PRIV-01).
//
//   GET  /health      -> {status, model}
//   POST /decode      body: upload bytes (m4a/AAC or WAV) -> float32 LE PCM, 16 kHz mono
//   POST /transcribe  body: float32 LE PCM, 16 kHz mono  -> {text, model, language}
//                     ?language=ja|zh (default ja). Each language's recogniser is loaded on its
//                     first request, so a Japanese-only demo pays no extra RAM (L-27, ADR-016).
//
// Usage: node server.mjs [port]   (env ASR_MODEL_DIR, default ~/.cache/capstone/sherpa-onnx-whisper-base)
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { AudioError, decodeToSamples, SAMPLE_RATE } from "./audio.mjs";

const require = createRequire(import.meta.url);

export const MODEL_NAME = "sherpa-onnx-wasm:whisper-base-int8";
const MAX_UPLOAD_BYTES = 2_000_000; // same limit as VOICE_MAX_UPLOAD_BYTES
const MAX_PCM_BYTES = SAMPLE_RATE * 4 * 31; // 31 s of float32, above VOICE_MAX_SECONDS
export const LANGUAGES = ["ja", "zh"]; // Whisper language codes this service accepts

export function defaultModelDir() {
  return (
    process.env.ASR_MODEL_DIR ||
    path.join(os.homedir(), ".cache", "capstone", "sherpa-onnx-whisper-base")
  );
}

/** Load Whisper once for one language; returns transcribe(Float32Array) -> string. */
export function loadRecognizer(modelDir = defaultModelDir(), language = "ja") {
  const sherpa = require("sherpa-onnx");
  const recognizer = sherpa.createOfflineRecognizer({
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      whisper: {
        encoder: path.join(modelDir, "base-encoder.int8.onnx"),
        decoder: path.join(modelDir, "base-decoder.int8.onnx"),
        language,
        task: "transcribe",
        tailPaddings: -1,
      },
      tokens: path.join(modelDir, "base-tokens.txt"),
      numThreads: 1, // the WebAssembly build is single-threaded
      provider: "cpu",
      debug: 0,
    },
  });
  return (samples) => {
    const stream = recognizer.createStream();
    try {
      stream.acceptWaveform(SAMPLE_RATE, samples);
      recognizer.decode(stream);
      return recognizer.getResult(stream).text.trim();
    } finally {
      stream.free();
    }
  };
}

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

/** One recogniser per language, created on first use; returns transcribe(pcm, language). */
export function lazyRecognizers(load = loadRecognizer) {
  const loaded = new Map();
  return (pcm, language) => {
    if (!loaded.has(language)) loaded.set(language, load(defaultModelDir(), language));
    return loaded.get(language)(pcm);
  };
}

/** The HTTP handler; `transcribe(pcm, language)` is injectable so tests need no model. */
export function createServer(transcribe) {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/health") {
        return json(res, 200, { status: "ok", model: MODEL_NAME });
      }
      if (req.method === "POST" && req.url === "/decode") {
        const samples = await decodeToSamples(new Uint8Array(await readBody(req, MAX_UPLOAD_BYTES)));
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        return res.end(Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
      }
      const url = new URL(req.url, "http://localhost");
      if (req.method === "POST" && url.pathname === "/transcribe") {
        const language = url.searchParams.get("language") || "ja";
        const body = await readBody(req, MAX_PCM_BYTES);
        if (!LANGUAGES.includes(language)) return json(res, 400, { error: "unsupported language" });
        if (!body.length || body.length % 4) return json(res, 400, { error: "expected float32 PCM" });
        const pcm = new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.length));
        return json(res, 200, { text: transcribe(pcm, language), model: MODEL_NAME, language });
      }
      return json(res, 404, { error: "not found" });
    } catch (error) {
      if (error instanceof AudioError) return json(res, 422, { error: error.message });
      if (error.status === 413) return json(res, 413, { error: "too large" });
      console.error("asr error:", error.message);
      return json(res, 500, { error: "internal error" });
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = Number(process.argv[2] || process.env.ASR_PORT || 8002);
  const started = performance.now();
  const transcribe = lazyRecognizers();
  transcribe(new Float32Array(SAMPLE_RATE), "ja"); // load Japanese and warm up on 1 s of silence
  createServer(transcribe).listen(port, "127.0.0.1", () => {
    const ms = Math.round(performance.now() - started);
    console.log(`ASR (${MODEL_NAME}) on 127.0.0.1:${port} (localhost only), ready in ${ms} ms.`);
  });
}
