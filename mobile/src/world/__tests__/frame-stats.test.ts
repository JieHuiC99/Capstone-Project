import { FrameWindow, percentile, summarise } from "../frame-stats";

describe("NFR-PERF-06 frame statistics", () => {
  it("interpolates percentiles of unsorted values", () => {
    expect(percentile([30, 10, 20], 50)).toBe(20);
    expect(percentile([10, 20], 50)).toBe(15);
    expect(percentile([], 50)).toBe(0);
  });

  it("reports p50 fps and the slow-tail fps from frame times", () => {
    const frames = [...Array(90).fill(1000 / 60), ...Array(10).fill(50)];
    const s = summarise(frames);
    expect(s.frames).toBe(100);
    expect(s.fpsP50).toBe(60);
    expect(s.fpsP10).toBeLessThan(60);
    expect(s.worstMs).toBe(50);
  });

  it("ignores invalid frame times and handles no frames", () => {
    expect(summarise([0, -5, Number.NaN]).frames).toBe(0);
    expect(summarise([]).fpsP50).toBe(0);
  });

  it("keeps only the most recent frames", () => {
    const window = new FrameWindow(3);
    [100, 100, 10, 10, 10].forEach((ms) => window.push(ms));
    expect(window.summary().frames).toBe(3);
    expect(window.summary().fpsP50).toBe(100);
  });
});
