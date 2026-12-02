// NFR-PERF-05 / FR-LIVE-02: device details must not crash in a web browser (no Platform.constants).
import { Platform } from "react-native";

import { browserName, deviceInfo } from "../voice";

jest.mock("../supabase", () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock("../config", () => ({ config: { apiBaseUrl: "http://127.0.0.1:8000" } }));

test("FR_LIVE_02 deviceInfo works when Platform.constants is undefined (web)", () => {
  const spy = jest.spyOn(Platform, "constants", "get").mockReturnValue(undefined as never);
  try {
    expect(() => deviceInfo()).not.toThrow();
    expect(deviceInfo()).toHaveProperty("model");
  } finally {
    spy.mockRestore();
  }
});

test("FR_LIVE_02 browser names for latency reports", () => {
  const edge = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0";
  expect(browserName(edge)).toBe("Edge 131");
  expect(browserName("Mozilla/5.0 AppleWebKit/537.36 Chrome/130.0.1 Safari/537.36")).toBe("Chrome 130");
  expect(browserName("Mozilla/5.0 Gecko/20100101 Firefox/133.0")).toBe("Firefox 133");
  expect(browserName("")).toBe("browser");
});
