// NFR-ACCESS-01 (ADR-022): one web export works on every tunnel link and on the LAN relay.

import { resolveApiBaseUrl, SAME_ORIGIN } from "../api-base-url";

describe("NFR_ACCESS_01 API base URL", () => {
  it("uses the page origin in the web build when set to same-origin", () => {
    expect(resolveApiBaseUrl(SAME_ORIGIN, "web", "https://quiet-river-1234.trycloudflare.com")).toBe(
      "https://quiet-river-1234.trycloudflare.com",
    );
    expect(resolveApiBaseUrl(SAME_ORIGIN, "web", "http://127.0.0.1:8000/")).toBe(
      "http://127.0.0.1:8000",
    );
  });

  it("refuses same-origin on the phone, which has no page origin", () => {
    expect(() => resolveApiBaseUrl(SAME_ORIGIN, "android", undefined)).toThrow(/web build/);
  });

  it("gives an empty base while the static export pre-renders pages (no page yet)", () => {
    expect(resolveApiBaseUrl(SAME_ORIGIN, "web", undefined)).toBe("");
  });

  it("keeps an explicit URL as before, without a trailing slash", () => {
    expect(resolveApiBaseUrl("http://192.168.0.10:8000/", "android", undefined)).toBe(
      "http://192.168.0.10:8000",
    );
    expect(resolveApiBaseUrl("https://api.example", "web", "https://other.example")).toBe(
      "https://api.example",
    );
  });
});
