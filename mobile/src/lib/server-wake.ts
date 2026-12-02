/**
 * Wait for a sleeping server before the first API call (NFR-ACCESS-01, ADR-023).
 *
 * The hosted demo's free server sleeps after about 15 minutes without visitors and takes about a
 * minute to wake, far longer than apiFetch's 10 s timeout. Before an API call, this checks
 * /api/health/ (retrying for up to WAKE_DEADLINE_MS) unless the server answered recently. Only
 * if waking takes longer than SLOW_MS does the state become "waking", so the banner never
 * flashes on the laptop, where the server answers at once.
 */
export type WakeState = "awake" | "waking" | "unreachable";

export const AWAKE_FOR_MS = 10 * 60_000; // the free server sleeps after ~15 min idle
export const WAKE_DEADLINE_MS = 90_000;
export const SLOW_MS = 4_000;
export const RETRY_MS = 3_000;

type Deps = {
  baseUrl: string;
  fetchImpl?: (
    url: string,
    init?: RequestInit,
  ) => Promise<{ status: number; json?: () => Promise<unknown> }>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export function createWaker({
  baseUrl,
  fetchImpl = (url, init) => fetch(url, init),
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Deps) {
  // Only hosted servers (https) sleep. On the laptop and LAN (http) a server that is down
  // should fail at once, as before, not after a minute of waiting.
  const enabled = baseUrl.startsWith("https://");
  let state: WakeState = "awake";
  let lastOk = -Infinity;
  let inFlight: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  function set(next: WakeState) {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  }

  /** Any successful API response proves the server is awake. */
  function markAwake() {
    lastOk = now();
    set("awake");
  }

  /** One health check; true when the server itself answered (even "degraded" with no database). */
  async function ping(timeoutMs: number): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${baseUrl}/api/health/`, { signal: controller.signal });
      if (response.status === 200) return true;
      // Django's own "degraded" answer (database down) still means the server is awake; the
      // host's wake-up responses (502/503 without it) mean try again.
      if (response.status === 503 && response.json) {
        const body = (await response.json().catch(() => null)) as { status?: string } | null;
        return body?.status === "degraded";
      }
      return false;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function wake(): Promise<void> {
    const started = now();
    const slowTimer = setTimeout(() => {
      if (now() - lastOk >= AWAKE_FOR_MS) set("waking");
    }, SLOW_MS);
    try {
      while (now() - started < WAKE_DEADLINE_MS) {
        const left = WAKE_DEADLINE_MS - (now() - started);
        if (await ping(Math.min(left, 60_000))) {
          markAwake();
          return;
        }
        if (now() - started + RETRY_MS >= WAKE_DEADLINE_MS) break;
        set("waking");
        await sleep(RETRY_MS);
      }
      set("unreachable"); // apiFetch carries on and shows its normal error
    } finally {
      clearTimeout(slowTimer);
    }
  }

  /** Resolves once the server is awake, or after the deadline; never throws. */
  function ensureAwake(): Promise<void> {
    if (!enabled || now() - lastOk < AWAKE_FOR_MS) return Promise.resolve();
    inFlight ??= wake().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  return {
    ensureAwake,
    markAwake,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
