import { HEARD_LEVEL, levelFromDb, levelFromSamples, rmsDb, smoothLevel } from "../mic-level";

describe("FR-VOICE-01 the mic shows that the voice is heard", () => {
  test("test_FR_VOICE_01_silence_reads_as_zero_and_speech_as_high", () => {
    expect(levelFromDb(undefined)).toBe(0);
    expect(levelFromDb(-160)).toBe(0);
    expect(levelFromDb(-60)).toBe(0);
    expect(levelFromDb(-20)).toBeGreaterThan(0.8);
    expect(levelFromDb(0)).toBe(1);
  });

  test("test_FR_VOICE_01_web_samples_give_the_same_scale", () => {
    const silence = new Float32Array(128);
    const voice = Float32Array.from({ length: 128 }, (_, i) => 0.2 * Math.sin(i / 3));
    expect(rmsDb(silence)).toBe(-Infinity);
    expect(levelFromSamples(silence)).toBe(0);
    expect(levelFromSamples(voice)).toBeGreaterThan(HEARD_LEVEL);
  });

  test("test_FR_VOICE_01_meter_rises_fast_and_falls_slowly", () => {
    expect(smoothLevel(0.1, 0.9)).toBe(0.9);
    const falling = smoothLevel(0.9, 0);
    expect(falling).toBeGreaterThan(0.4);
    expect(falling).toBeLessThan(0.9);
  });
});
