import { heatLevel } from "../deck-tools";
import { formatInterval } from "../reviews";

jest.mock("../api", () => ({ apiFetch: jest.fn(), accessToken: jest.fn(), ApiError: class extends Error {} }));
jest.mock("../config", () => ({ config: { apiBaseUrl: "http://test" } }));
jest.mock("expo-file-system", () => ({ File: class {} }));

const NOW = Date.parse("2026-11-20T09:00:00Z");
const after = (ms: number) => new Date(NOW + ms).toISOString();
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

describe("FR-FSRS-08 interval labels on the rating buttons", () => {
  test.each([
    [10 * MIN, "10m"],
    [30 * 1000, "1m"], // never "0m"
    [3 * 60 * MIN, "3h"],
    [5 * DAY, "5d"],
    [62 * DAY, "2mo"],
    [548 * DAY, "1.5y"],
    [4000 * DAY, "11y"],
  ])("test_FR_FSRS_08_%#_interval_is_readable", (ms, label) => {
    expect(formatInterval(after(ms), NOW)).toBe(label);
  });
});

describe("FR-DASH-04 heatmap shades", () => {
  test("test_FR_DASH_04_zero_reviews_is_the_empty_shade", () => {
    expect(heatLevel(0, 40)).toBe(0);
    expect(heatLevel(5, 0)).toBe(0);
  });
  test("test_FR_DASH_04_busier_days_are_darker", () => {
    expect([1, 15, 25, 40].map((c) => heatLevel(c, 40))).toEqual([1, 2, 3, 4]);
  });
});
