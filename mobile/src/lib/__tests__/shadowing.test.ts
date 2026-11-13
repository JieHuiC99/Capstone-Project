import { shadowSeconds } from "../voice";

jest.mock("expo-file-system", () => ({ File: class {} }));
jest.mock("../api", () => ({ apiFetch: jest.fn(), accessToken: jest.fn() }));
jest.mock("../config", () => ({ config: { apiBaseUrl: "http://test" } }));

describe("FR-VOICE-06 shadowing record time", () => {
  test("test_FR_VOICE_06_short_sentences_get_at_least_4_5_seconds", () => {
    expect(shadowSeconds("はい。")).toBe(4.5);
  });

  test("test_FR_VOICE_06_longer_sentences_get_more_time_but_never_over_15", () => {
    expect(shadowSeconds("私は毎日学校に行きます。")).toBeCloseTo(5.8, 1);
    expect(shadowSeconds("a".repeat(200))).toBe(15);
  });
});
