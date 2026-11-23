// Whisper base (int8 ONNX) in WebAssembly via sherpa-onnx (ADR-008).
//
// One recogniser serves every language: setConfig switches Whisper's language in about 1 ms
// with the same output as a second recogniser, which cost 1.5 s and about 120 MB more
// (probe, 23 Nov). So a ja + zh session holds one copy of the model (RAM budget, Workstream R).
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

import { SAMPLE_RATE } from "./audio.mjs";

const require = createRequire(import.meta.url);

export const MODEL_NAME = "sherpa-onnx-wasm:whisper-base-int8";
export const LANGUAGES = ["ja", "zh"]; // Whisper language codes this service accepts

export function defaultModelDir() {
  return (
    process.env.ASR_MODEL_DIR ||
    path.join(os.homedir(), ".cache", "capstone", "sherpa-onnx-whisper-base")
  );
}

export function recognizerConfig(modelDir, language) {
  return {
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
  };
}

/**
 * Wrap a recogniser so each call can name its language; the config is switched only when the
 * language changes. `create(config)` is injectable so tests need no model.
 */
export function multiLanguage(create, modelDir = defaultModelDir(), first = "ja") {
  const recognizer = create(recognizerConfig(modelDir, first));
  let current = first;
  return (samples, language = first) => {
    if (language !== current) {
      recognizer.setConfig(recognizerConfig(modelDir, language));
      current = language;
    }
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

/** Load Whisper once; returns transcribe(Float32Array, language) -> string. */
export function loadRecognizer(modelDir = defaultModelDir()) {
  const sherpa = require("sherpa-onnx");
  return multiLanguage((config) => sherpa.createOfflineRecognizer(config), modelDir);
}
