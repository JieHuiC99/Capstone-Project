// NFR-ACCESS-01 / FR-VOICE-01 on the web (ADR-022, L-63): browser recordings become 16 kHz WAV
// that the speech service's parseWav accepts (PCM, 16-bit, mono).
import { concatChunks, downsample, encodeWav16, TARGET_RATE } from "../wav";

function header(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const text = (at: number) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  return {
    riff: text(0),
    wave: text(8),
    fmt: text(12),
    code: view.getUint16(20, true),
    channels: view.getUint16(22, true),
    rate: view.getUint32(24, true),
    byteRate: view.getUint32(28, true),
    bits: view.getUint16(34, true),
    data: text(36),
    dataBytes: view.getUint32(40, true),
    riffSize: view.getUint32(4, true),
  };
}

describe("NFR_ACCESS_01 web recorder WAV", () => {
  it("joins captured chunks in order", () => {
    const out = concatChunks([new Float32Array([1, 2]), new Float32Array([3]), new Float32Array([])]);
    expect(Array.from(out)).toEqual([1, 2, 3]);
  });

  it("downsamples 48 kHz to 16 kHz by averaging groups of three", () => {
    const input = new Float32Array([0, 0.3, 0.6, 1, 1, 1, -1, -1, -1]);
    const out = downsample(input, 48_000);
    expect(out.length).toBe(3);
    expect(out[0]).toBeCloseTo(0.3);
    expect(out[1]).toBeCloseTo(1);
    expect(out[2]).toBeCloseTo(-1);
  });

  it("keeps duration when resampling 44.1 kHz (one second stays one second)", () => {
    const out = downsample(new Float32Array(44_100), 44_100);
    expect(out.length).toBe(TARGET_RATE);
  });

  it("leaves 16 kHz input as it is and refuses to upsample", () => {
    expect(Array.from(downsample(new Float32Array([0.5, -0.5]), 16_000))).toEqual([0.5, -0.5]);
    expect(() => downsample(new Float32Array(8), 8_000)).toThrow(/upsample/);
  });

  it("writes the RIFF header the speech service reads: PCM, mono, 16-bit, 16 kHz", () => {
    const buffer = encodeWav16(new Float32Array(160));
    expect(header(buffer)).toEqual({
      riff: "RIFF",
      wave: "WAVE",
      fmt: "fmt ",
      code: 1,
      channels: 1,
      rate: 16_000,
      byteRate: 32_000,
      bits: 16,
      data: "data",
      dataBytes: 320,
      riffSize: 36 + 320,
    });
    expect(buffer.byteLength).toBe(44 + 320);
  });

  it("encodes samples as 16-bit integers, clipping values outside [-1, 1]", () => {
    const view = new DataView(encodeWav16(new Float32Array([0, 1, -1, 2, -2, 0.5])));
    const at = (i: number) => view.getInt16(44 + i * 2, true);
    expect([at(0), at(1), at(2), at(3), at(4)]).toEqual([0, 32767, -32768, 32767, -32768]);
    expect(at(5)).toBe(Math.trunc(0.5 * 0x7fff));
  });

  it("keeps a 15 s recording far below the 2 MB upload limit", () => {
    expect(encodeWav16(new Float32Array(15 * TARGET_RATE)).byteLength).toBeLessThan(500_000);
  });
});
