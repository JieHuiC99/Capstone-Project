/**
 * Measure mode for the live room (NFR-PERF-05, ADR-020).
 *
 * One side sends numbered pings; the other side, also in measure mode, answers each ping
 * automatically. The pinging device times each round trip on its own clock (the phone's and the
 * laptop's clocks are not shared), so one-way delay is half the round trip, as in the Phase 1
 * spike. Pings and echoes are ordinary room messages, so they take the real path.
 */
export const WARM_UP = 5;
export const MEASURED = 50;
export const INTERVAL_MS = 1500;
export const SETTLE_MS = 4000; // wait for late echoes before counting losses

const PING = /^⏱(\d{1,3}):([a-z0-9]{4,12})$/;
const ECHO = /^⏱(\d{1,3}):([a-z0-9]{4,12})✓$/;

export const pingText = (n: number, run: string) => `⏱${n}:${run}`;
export const echoText = (n: number, run: string) => `⏱${n}:${run}✓`;

export function parsePing(text: string): { n: number; run: string } | null {
  const m = PING.exec(text);
  return m ? { n: Number(m[1]), run: m[2] } : null;
}

export function parseEcho(text: string): { n: number; run: string } | null {
  const m = ECHO.exec(text);
  return m ? { n: Number(m[1]), run: m[2] } : null;
}

export function percentile(values: number[], q: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, s.length - 1);
  return Math.round((s[lo] + (s[hi] - s[lo]) * (pos - lo)) * 10) / 10;
}

/** Round trips of the measured pings (warm-ups dropped), and how many got no echo. */
export function summarize(sentAt: Map<number, number>, echoAt: Map<number, number>, warmUp = WARM_UP) {
  const samples: number[] = [];
  let lost = 0;
  for (const [n, t0] of sentAt) {
    if (n < warmUp) continue;
    const t1 = echoAt.get(n);
    if (t1 === undefined) lost++;
    else samples.push(t1 - t0);
  }
  return {
    samples,
    sent: [...sentAt.keys()].filter((n) => n >= warmUp).length,
    lost,
    p50: percentile(samples, 0.5),
    p90: percentile(samples, 0.9),
  };
}
