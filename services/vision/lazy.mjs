// Load a model on first use and unload it after an idle timeout (Workstream R, RAM budget).
//
// `load()` returns (a promise of) the resource; `unload(resource)` frees it. Concurrent first
// calls share one load. A resource is never unloaded while a call is using it: the idle timer
// starts when the last call finishes. idleMs <= 0 keeps it loaded once loaded.
// The clock is injectable so tests run with a fake one and no model.

const realClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => {
    const timer = setTimeout(fn, ms);
    timer.unref?.(); // an idle timer must not keep the process alive
    return timer;
  },
  clearTimeout: (timer) => clearTimeout(timer),
};

export function createLazy({ load, unload, idleMs, clock = realClock, onChange = () => {} }) {
  let resource = null; // a promise of the loaded resource, or null
  let inflight = 0;
  let lastUsed = 0;
  let timer = null;
  let loads = 0;
  let unloads = 0;

  function arm() {
    if (timer) clock.clearTimeout(timer);
    timer = null;
    if (idleMs > 0 && resource && inflight === 0) {
      timer = clock.setTimeout(expire, idleMs);
    }
  }

  async function expire() {
    timer = null;
    if (!resource || inflight > 0) return;
    if (clock.now() - lastUsed < idleMs) return arm(); // used again meanwhile
    const pending = resource;
    resource = null;
    unloads += 1;
    try {
      await unload(await pending);
    } catch {
      // a resource that failed to load or to unload is simply dropped
    }
    onChange("unloaded");
  }

  function acquire() {
    if (!resource) {
      loads += 1;
      resource = Promise.resolve()
        .then(load)
        .catch((error) => {
          resource = null; // e.g. model not fetched yet: retry on the next call
          throw error;
        });
      resource.then(() => onChange("loaded"), () => {});
    }
    return resource;
  }

  /** Run fn(resource), loading it first if needed; the idle timer restarts when it ends. */
  async function use(fn) {
    inflight += 1;
    if (timer) clock.clearTimeout(timer);
    timer = null;
    try {
      return await fn(await acquire());
    } finally {
      inflight -= 1;
      lastUsed = clock.now();
      arm();
    }
  }

  return {
    use,
    isLoaded: () => resource !== null,
    stats: () => ({ loaded: resource !== null, loads, unloads, inflight }),
    /** Unload now (shutdown); waits for nothing in flight. */
    async close() {
      if (timer) clock.clearTimeout(timer);
      timer = null;
      const pending = resource;
      resource = null;
      if (pending) await unload(await pending.catch(() => null)).catch(() => {});
    },
  };
}
