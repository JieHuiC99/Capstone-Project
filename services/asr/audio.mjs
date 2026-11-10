// Audio helpers for the ASR service: decode an upload to 16 kHz mono float32 (ADR-008).
// Everything here is JavaScript or WebAssembly, so nothing can be blocked as unsigned native code.
import decodeAac from "@audio/aac-decode";

export const SAMPLE_RATE = 16_000;

export class AudioError extends Error {}

function isWav(bytes) {
  return bytes.length > 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE";
}

function ascii(bytes, start, length) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

/** PCM 16-bit or float32 WAV -> { channelData, sampleRate }. */
export function parseWav(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let format = null;
  while (offset + 8 <= bytes.length) {
    const id = ascii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt ") {
      format = {
        code: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        rate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === "data" && format) {
      const { code, channels, rate, bits } = format;
      const pcm16 = code === 1 && bits === 16;
      const float32 = code === 3 && bits === 32;
      if (!pcm16 && !float32) throw new AudioError("Unsupported WAV encoding.");
      const width = bits / 8;
      const frames = Math.floor(Math.min(size, bytes.length - body) / (width * channels));
      const channelData = Array.from({ length: channels }, () => new Float32Array(frames));
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < channels; c++) {
          const at = body + (i * channels + c) * width;
          channelData[c][i] = pcm16 ? view.getInt16(at, true) / 32768 : view.getFloat32(at, true);
        }
      }
      return { channelData, sampleRate: rate };
    }
    offset = body + size + (size % 2);
  }
  throw new AudioError("The recording could not be read.");
}

export function toMono(channelData) {
  if (channelData.length === 1) return channelData[0];
  const out = new Float32Array(channelData[0].length);
  for (const channel of channelData) {
    for (let i = 0; i < out.length; i++) out[i] += channel[i] / channelData.length;
  }
  return out;
}

/**
 * Resample with a windowed-sinc low-pass (Hann, 16 zero crossings), adequate for speech
 * recognition when going from 44.1/48 kHz down to 16 kHz.
 */
export function resample(samples, fromRate, toRate = SAMPLE_RATE) {
  if (fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const cutoff = Math.min(1, toRate / fromRate);
  const half = 16;
  const reach = Math.ceil(half / cutoff);
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let n = 0; n < out.length; n++) {
    const centre = n * ratio;
    const first = Math.max(0, Math.ceil(centre - reach));
    const last = Math.min(samples.length - 1, Math.floor(centre + reach));
    let sum = 0;
    let weights = 0;
    for (let k = first; k <= last; k++) {
      const x = (k - centre) * cutoff;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const window = 0.5 + 0.5 * Math.cos((Math.PI * (k - centre)) / (reach + 1));
      const w = sinc * window;
      sum += samples[k] * w;
      weights += w;
    }
    out[n] = weights ? sum / weights : 0;
  }
  return out;
}

/** Any supported upload (AAC/m4a from the phone, or WAV) -> 16 kHz mono float32. */
export async function decodeToSamples(bytes) {
  if (!bytes.length) throw new AudioError("The recording could not be read.");
  let decoded;
  try {
    decoded = isWav(bytes) ? parseWav(bytes) : await decodeAac(bytes);
  } catch (error) {
    if (error instanceof AudioError) throw error;
    throw new AudioError("The recording could not be read.");
  }
  if (!decoded?.channelData?.length || !decoded.channelData[0].length) {
    throw new AudioError("The recording could not be read.");
  }
  return resample(toMono(decoded.channelData), decoded.sampleRate);
}
