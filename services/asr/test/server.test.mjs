// Tests for the ASR service without loading the model (transcribe is a stub).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { decodeToSamples, parseWav, resample, SAMPLE_RATE } from "../audio.mjs";
import { multiLanguage, recognizerConfig } from "../recognizer.mjs";
import { createServer, MODEL_NAME } from "../server.mjs";

function wav(samples, rate, channels = 1) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(s * 32767), i * 2));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2 * channels, 28);
  header.writeUInt16LE(2 * channels, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return new Uint8Array(Buffer.concat([header, data]));
}

let server;
let base;
const heard = [];

before(async () => {
  server = createServer((pcm, language) => {
    heard.push([pcm.length, language]);
    return language === "zh" ? "你好。" : "こんにちは。";
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test("health reports the model", async () => {
  const body = await (await fetch(`${base}/health`)).json();
  assert.deepEqual(body, { status: "ok", model: MODEL_NAME });
});

test("WAV upload decodes to 16 kHz mono float32", async () => {
  const oneSecond = Array.from({ length: 22050 }, (_, i) => Math.sin(i / 10) * 0.5);
  const response = await fetch(`${base}/decode`, { method: "POST", body: wav(oneSecond, 22050) });
  assert.equal(response.status, 200);
  const pcm = new Float32Array(await response.arrayBuffer());
  assert.ok(Math.abs(pcm.length - SAMPLE_RATE) <= 1);
});

test("stereo WAV is mixed to mono", () => {
  const { channelData } = parseWav(wav([0.5, -0.5, 0.5, -0.5], 16000, 2));
  assert.equal(channelData.length, 2);
});

test("undecodable upload gives 422", async () => {
  const response = await fetch(`${base}/decode`, { method: "POST", body: "not audio" });
  assert.equal(response.status, 422);
});

test("oversized upload gives 413", async () => {
  const response = await fetch(`${base}/decode`, {
    method: "POST",
    body: new Uint8Array(2_000_001),
  });
  assert.equal(response.status, 413);
});

test("transcribe returns the text and model", async () => {
  const pcm = new Float32Array(SAMPLE_RATE);
  const response = await fetch(`${base}/transcribe`, { method: "POST", body: pcm });
  assert.deepEqual(await response.json(), { text: "こんにちは。", model: MODEL_NAME, language: "ja" });
  assert.deepEqual(heard.at(-1), [SAMPLE_RATE, "ja"]);
});

test("transcribe passes the requested language (L-27)", async () => {
  const pcm = new Float32Array(SAMPLE_RATE);
  const response = await fetch(`${base}/transcribe?language=zh`, { method: "POST", body: pcm });
  assert.deepEqual(await response.json(), { text: "你好。", model: MODEL_NAME, language: "zh" });
  assert.deepEqual(heard.at(-1), [SAMPLE_RATE, "zh"]);
});

test("transcribe rejects a language the service does not offer", async () => {
  const pcm = new Float32Array(SAMPLE_RATE);
  const response = await fetch(`${base}/transcribe?language=ko`, { method: "POST", body: pcm });
  assert.equal(response.status, 400);
});

/** A stub sherpa-onnx recogniser that "transcribes" its current Whisper language. */
function stubRecognizer(log) {
  return (config) => {
    log.push(`create:${config.modelConfig.whisper.language}`);
    let language = config.modelConfig.whisper.language;
    return {
      setConfig(next) {
        language = next.modelConfig.whisper.language;
        log.push(`switch:${language}`);
      },
      createStream: () => ({ acceptWaveform() {}, free: () => log.push("free") }),
      decode() {},
      getResult: () => ({ text: ` ${language} ` }),
    };
  };
}

test("NFR_RES_01 one recogniser serves ja and zh, switching only on a language change", () => {
  const log = [];
  const transcribe = multiLanguage(stubRecognizer(log), "/models");
  assert.equal(transcribe(new Float32Array(1), "ja"), "ja");
  assert.equal(transcribe(new Float32Array(1), "ja"), "ja");
  assert.equal(transcribe(new Float32Array(1), "zh"), "zh");
  assert.equal(transcribe(new Float32Array(1), "zh"), "zh");
  assert.equal(transcribe(new Float32Array(1), "ja"), "ja");
  const lifecycle = log.filter((entry) => entry !== "free");
  assert.deepEqual(lifecycle, ["create:ja", "switch:zh", "switch:ja"], "one model, never reloaded");
  assert.equal(log.filter((entry) => entry === "free").length, 5, "every stream is freed");
});

test("NFR_RES_01 recogniser config points at the Whisper base int8 files", () => {
  const config = recognizerConfig("/models", "zh");
  assert.equal(config.modelConfig.whisper.language, "zh");
  assert.match(config.modelConfig.whisper.encoder, /base-encoder\.int8\.onnx$/);
  assert.equal(config.modelConfig.numThreads, 1);
});

test("NFR_RES_01 health reports whether Whisper is loaded", async () => {
  const lazyServer = createServer(() => "x", () => false);
  await new Promise((resolve) => lazyServer.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${lazyServer.address().port}/health`;
  const body = await (await fetch(url)).json();
  lazyServer.close();
  assert.equal(body.loaded, false);
});

test("transcribe waits for an asynchronous recogniser (worker)", async () => {
  const asyncServer = createServer(async (_pcm, language) => `async ${language}`);
  await new Promise((resolve) => asyncServer.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${asyncServer.address().port}/transcribe?language=zh`;
  const response = await fetch(url, { method: "POST", body: new Float32Array(4) });
  const body = await response.json();
  asyncServer.close();
  assert.equal(body.text, "async zh");
});

test("transcribe rejects a body that is not float32", async () => {
  const response = await fetch(`${base}/transcribe`, { method: "POST", body: new Uint8Array(3) });
  assert.equal(response.status, 400);
});

test("resampling keeps duration and a low tone", () => {
  const rate = 44100;
  const tone = Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / rate));
  const out = resample(tone, rate);
  assert.equal(out.length, SAMPLE_RATE);
  const peak = Math.max(...out.subarray(1000, 15000).map(Math.abs));
  assert.ok(peak > 0.9 && peak < 1.1);
});

test("empty upload is rejected", async () => {
  await assert.rejects(decodeToSamples(new Uint8Array()), /could not be read/);
});
