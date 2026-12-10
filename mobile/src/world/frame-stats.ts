/**
 * Frame-time statistics for the 3D world (NFR-PERF-06: >= 30 fps p50 on the named Android phone).
 *
 * The render loop pushes one frame duration per frame. Fps percentiles come from the frame
 * durations: the p50 fps is 1000 / median frame time, and the "p10 fps" (the slow tail) is
 * 1000 / the 90th-percentile frame time. Pure functions, so they are unit-tested without a GPU.
 */

export type FrameSummary = {
  frames: number;
  seconds: number;
  fpsP50: number;
  fpsP10: number; // fps of the slowest 10 % of frames
  worstMs: number;
};

/** Linear-interpolated percentile (0-100) of an unsorted list; 0 for an empty list. */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (Math.min(Math.max(p, 0), 100) / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

export function summarise(frameMs: readonly number[]): FrameSummary {
  const valid = frameMs.filter((ms) => Number.isFinite(ms) && ms > 0);
  const total = valid.reduce((sum, ms) => sum + ms, 0);
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    frames: valid.length,
    seconds: round(total / 1000),
    fpsP50: valid.length ? round(1000 / percentile(valid, 50)) : 0,
    fpsP10: valid.length ? round(1000 / percentile(valid, 90)) : 0,
    worstMs: valid.length ? round(Math.max(...valid)) : 0,
  };
}

/** A fixed-size window of recent frame times, so a long walk does not grow memory. */
export class FrameWindow {
  private readonly values: number[] = [];

  constructor(private readonly size = 1800) {} // 60 s at 30 fps

  push(ms: number) {
    this.values.push(ms);
    if (this.values.length > this.size) this.values.shift();
  }

  clear() {
    this.values.length = 0;
  }

  summary(): FrameSummary {
    return summarise(this.values);
  }
}
