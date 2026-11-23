// NFR-RES-01 (RAM budget, Workstream R): models load on first use and unload when idle.
// A fake clock and a fake loader, so no model and no waiting.
import assert from "node:assert/strict";
import { test } from "node:test";

import { createLazy } from "../../shared/lazy.mjs";

function fakeClock() {
  let now = 0;
  let timers = [];
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      const timer = { at: now + ms, fn };
      timers.push(timer);
      return timer;
    },
    clearTimeout: (timer) => {
      timers = timers.filter((t) => t !== timer);
    },
    async advance(ms) {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      for (const t of due) await t.fn();
    },
    pending: () => timers.length,
  };
}

function fakeModel() {
  const events = [];
  let n = 0;
  return {
    events,
    load: async () => {
      n += 1;
      events.push(`load${n}`);
      return { id: n };
    },
    unload: async (resource) => events.push(`unload${resource.id}`),
  };
}

const MIN = 60_000;

test("NFR_RES_01 nothing loads until the first request", async () => {
  const model = fakeModel();
  const lazy = createLazy({ ...model, idleMs: 5 * MIN, clock: fakeClock() });
  assert.equal(lazy.isLoaded(), false);
  assert.deepEqual(model.events, []);
  assert.equal(await lazy.use((r) => r.id), 1);
  assert.equal(lazy.isLoaded(), true);
  assert.deepEqual(model.events, ["load1"]);
});

test("NFR_RES_01 concurrent first requests share one load", async () => {
  const model = fakeModel();
  const lazy = createLazy({ ...model, idleMs: 5 * MIN, clock: fakeClock() });
  const ids = await Promise.all([1, 2, 3].map(() => lazy.use((r) => r.id)));
  assert.deepEqual(ids, [1, 1, 1]);
  assert.deepEqual(model.events, ["load1"]);
});

test("NFR_RES_01 unloads after the idle timeout and reloads on the next request", async () => {
  const model = fakeModel();
  const clock = fakeClock();
  const lazy = createLazy({ ...model, idleMs: 5 * MIN, clock });
  await lazy.use(() => {});
  await clock.advance(5 * MIN - 1);
  assert.equal(lazy.isLoaded(), true);
  await clock.advance(1);
  assert.equal(lazy.isLoaded(), false);
  assert.deepEqual(model.events, ["load1", "unload1"]);
  assert.equal(await lazy.use((r) => r.id), 2);
  assert.deepEqual(model.events, ["load1", "unload1", "load2"]);
});

test("NFR_RES_01 each request restarts the idle timer", async () => {
  const model = fakeModel();
  const clock = fakeClock();
  const lazy = createLazy({ ...model, idleMs: 5 * MIN, clock });
  await lazy.use(() => {});
  await clock.advance(4 * MIN);
  await lazy.use(() => {});
  await clock.advance(4 * MIN);
  assert.equal(lazy.isLoaded(), true, "8 min after load but only 4 min idle");
  assert.equal(clock.pending(), 1, "one timer, not one per request");
  await clock.advance(1 * MIN);
  assert.equal(lazy.isLoaded(), false);
});

test("NFR_RES_01 never unloads while a request is still running", async () => {
  const model = fakeModel();
  const clock = fakeClock();
  const lazy = createLazy({ ...model, idleMs: 5 * MIN, clock });
  let finish;
  const slow = lazy.use(() => new Promise((resolve) => (finish = resolve)));
  await new Promise((r) => setImmediate(r)); // let the load complete
  await clock.advance(10 * MIN);
  assert.equal(lazy.isLoaded(), true);
  assert.equal(clock.pending(), 0, "no idle timer while busy");
  finish();
  await slow;
  assert.equal(clock.pending(), 1);
  await clock.advance(5 * MIN);
  assert.equal(lazy.isLoaded(), false);
});

test("NFR_RES_01 idle timeout 0 keeps the model loaded", async () => {
  const model = fakeModel();
  const clock = fakeClock();
  const lazy = createLazy({ ...model, idleMs: 0, clock });
  await lazy.use(() => {});
  assert.equal(clock.pending(), 0);
  await clock.advance(24 * 60 * MIN);
  assert.equal(lazy.isLoaded(), true);
});

test("NFR_RES_01 a failed load is retried on the next request", async () => {
  let attempt = 0;
  const lazy = createLazy({
    load: async () => {
      attempt += 1;
      if (attempt === 1) throw new Error("model not fetched");
      return { id: attempt };
    },
    unload: async () => {},
    idleMs: 5 * MIN,
    clock: fakeClock(),
  });
  await assert.rejects(lazy.use(() => {}), /model not fetched/);
  assert.equal(lazy.isLoaded(), false);
  assert.equal(await lazy.use((r) => r.id), 2);
});

test("NFR_RES_01 an error inside a request still starts the idle timer", async () => {
  const model = fakeModel();
  const clock = fakeClock();
  const lazy = createLazy({ ...model, idleMs: 5 * MIN, clock });
  await assert.rejects(lazy.use(() => Promise.reject(new Error("bad frame"))), /bad frame/);
  await clock.advance(5 * MIN);
  assert.equal(lazy.isLoaded(), false);
  assert.deepEqual(model.events, ["load1", "unload1"]);
});

test("NFR_RES_01 close unloads immediately", async () => {
  const model = fakeModel();
  const lazy = createLazy({ ...model, idleMs: 5 * MIN, clock: fakeClock() });
  await lazy.use(() => {});
  await lazy.close();
  assert.equal(lazy.isLoaded(), false);
  assert.deepEqual(model.events, ["load1", "unload1"]);
});

test("NFR_RES_01 a model worker that cannot load rejects and exits", async () => {
  const { spawnModel } = await import("../model-worker.mjs");
  await assert.rejects(spawnModel("no-such-kind"), /unknown model kind/);
});
