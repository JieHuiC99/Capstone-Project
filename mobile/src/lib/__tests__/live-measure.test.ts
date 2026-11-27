// NFR-PERF-05: ping/echo matching and the round-trip summary used by measure mode.
import { echoText, parseEcho, parsePing, percentile, pingText, summarize } from "../live-measure";

test("NFR_PERF_05 pings and echoes are told apart and carry the run id", () => {
  expect(parsePing(pingText(7, "ab12"))).toEqual({ n: 7, run: "ab12" });
  expect(parsePing(echoText(7, "ab12"))).toBeNull();
  expect(parseEcho(echoText(7, "ab12"))).toEqual({ n: 7, run: "ab12" });
  expect(parseEcho("⏱7 hello")).toBeNull();
  expect(parsePing("おはよう")).toBeNull();
});

test("NFR_PERF_05 summary drops warm-ups and counts lost echoes", () => {
  const sent = new Map<number, number>();
  const echo = new Map<number, number>();
  for (let n = 0; n < 8; n++) sent.set(n, n * 1000);
  for (let n = 0; n < 8; n++) if (n !== 6) echo.set(n, n * 1000 + 100 + n);
  const s = summarize(sent, echo, 2);
  expect(s.sent).toBe(6);
  expect(s.lost).toBe(1);
  expect(s.samples).toEqual([102, 103, 104, 105, 107]);
  expect(s.p50).toBe(104);
});

test("NFR_PERF_05 percentile interpolates like eval/live_latency.py", () => {
  expect(percentile([10, 20, 30, 40], 0.5)).toBe(25);
  expect(percentile([10, 20, 30, 40], 0.9)).toBe(37);
  expect(percentile([], 0.5)).toBeNull();
});
