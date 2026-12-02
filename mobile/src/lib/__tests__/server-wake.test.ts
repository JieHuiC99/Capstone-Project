// NFR-ACCESS-01 (ADR-023): the app waits for a sleeping hosted server instead of timing out.
import { AWAKE_FOR_MS, createWaker, RETRY_MS, WAKE_DEADLINE_MS, type WakeState } from "../server-wake";

function harness(responses: (number | { status: number; body: unknown } | Error)[], baseUrl = "https://lotl.test") {
  let t = 0;
  const calls: string[] = [];
  const queue = [...responses];
  const fetchImpl = jest.fn(async (url: string) => {
    calls.push(url);
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    if (next instanceof Error) throw next;
    if (typeof next === "number") return { status: next, json: async () => ({}) };
    return { status: next.status, json: async () => next.body };
  });
  const waker = createWaker({
    baseUrl,
    fetchImpl,
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  });
  const seen: WakeState[] = [];
  waker.subscribe(() => seen.push(waker.getState()));
  return { waker, calls, seen, advance: (ms: number) => (t += ms) };
}

describe("NFR_ACCESS_01 waking a sleeping server", () => {
  it("does nothing on the laptop or LAN (http), so a down server still fails at once", async () => {
    const { waker, calls } = harness([200], "http://192.168.0.10:8000");
    await waker.ensureAwake();
    expect(calls).toEqual([]);
  });

  it("checks health once, then trusts the server for ten minutes", async () => {
    const { waker, calls, advance } = harness([200]);
    await waker.ensureAwake();
    expect(calls).toEqual(["https://lotl.test/api/health/"]);
    advance(AWAKE_FOR_MS - 1);
    await waker.ensureAwake();
    expect(calls).toHaveLength(1);
    advance(1);
    await waker.ensureAwake();
    expect(calls).toHaveLength(2);
  });

  it("retries while the host is waking and shows the waking state", async () => {
    const { waker, calls, seen } = harness([502, new Error("reset"), 503, 200]);
    await waker.ensureAwake();
    expect(calls).toHaveLength(4);
    expect(seen).toEqual(["waking", "awake"]);
    expect(waker.getState()).toBe("awake");
  });

  it("treats Django's own 'degraded' answer as awake (the server answered)", async () => {
    const { waker, calls } = harness([{ status: 503, body: { status: "degraded" } }]);
    await waker.ensureAwake();
    expect(calls).toHaveLength(1);
    expect(waker.getState()).toBe("awake");
  });

  it("gives up after the deadline without throwing, so apiFetch shows its normal error", async () => {
    const { waker, calls } = harness([502]);
    await expect(waker.ensureAwake()).resolves.toBeUndefined();
    expect(waker.getState()).toBe("unreachable");
    expect(calls.length).toBeLessThanOrEqual(Math.ceil(WAKE_DEADLINE_MS / RETRY_MS));
  });

  it("shares one wake-up between calls made at the same time", async () => {
    const { waker, calls } = harness([502, 200]);
    await Promise.all([waker.ensureAwake(), waker.ensureAwake(), waker.ensureAwake()]);
    expect(calls).toHaveLength(2);
  });

  it("skips the check after any real API answer", async () => {
    const { waker, calls } = harness([200]);
    waker.markAwake();
    await waker.ensureAwake();
    expect(calls).toEqual([]);
  });
});
