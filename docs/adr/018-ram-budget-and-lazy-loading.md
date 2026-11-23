# ADR-018: RAM budget and lazy loading

- **Status:** Proposed
- **Date:** 2026-11-23
- **Deciders:** Developer; reviewed with supervisor (no)
- **Related requirements:** NFR-RES-01 (new), NFR-PERF-01, NFR-PERF-04, NFR-COST-01; L-17, L-43, L-48

## Context

The laptop has 7.7 GB of RAM, no NVIDIA GPU and no upgrade path. It is the only machine that runs
the backend services, so RAM is a hard limit. L-17 and L-48 recorded the system at 7.4–7.71 of
7.7 GB, and the supervisor's new features (live rooms, the curriculum-tuned model, the 3D
world) will each add load. Every later workstream needs a measured budget.

Measured on 23 Nov with the new read-only `scripts/ram-report.ps1`
(`eval/results/ram_profile.csv`):

**The laptop was full before the project started.**
- Free RAM was about the same with the project stopped (805 MB) as with the demo running
  (844 MB).
- Browsers, background apps (Spotify, Teams, ChatGPT, Steam) and the Claude app each reserved
  2.8–4.0 GB.
- Windows compressed idle memory (1.0–1.6 GB in "Memory Compression"). A spoken turn took
  6.9 s (ASR) and 4.0 s (reply).
- With those apps quit, free RAM at idle was 1,840 MB, and the same turn took 3.8 s and 2.9 s.

**The project's own processes** (private memory, demo running):

| Component | Private memory |
|---|---|
| Ollama + Qwen2.5-1.5B | 1,351 MB |
| Metro | 672 MB |
| ASR, Whisper base | 580 MB |
| Vision with YOLOX only | 192 MB |
| Vision once CLIP had been used | 1,865 MB |
| Django | 50 MB |
| Relay | 26 MB |

The first CLIP load took free RAM to 18 MB. Before this decision, every model stayed loaded
until its service was closed.

**WebAssembly memory never shrinks** (probes, 23 Nov):
- Releasing an onnxruntime-web CLIP session went from 1,301 MB to only 700 MB.
- Loading CLIP (or Whisper) in a Node worker thread and ending the worker went from
  1,681 MB to 58 MB (Whisper: 412 MB to 59 MB).

**The Ollama context was oversized.** Ollama 0.40.17 loaded a 4,096-token context, but the
longest prompt any caller sends is about 240 tokens (chat with 10 history messages, 237
tokens).

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Keep every model loaded (status quo) | No cold starts | ~2.3 GB held for the whole demo even when AR and speech are unused; CLIP's peak leaves no headroom |
| B. Free models in the same process (`session.release()`, `recognizer.free()`) | Simple | The WebAssembly heap does not shrink: about half of CLIP stays allocated |
| C. Each model in its own worker thread, loaded on first use and ended after N idle minutes | Returns almost all memory; pure Node built-in (`worker_threads`), no new package, no native code (ADR-006) | First request after a pause pays the load (detector about 0.8 s, CLIP about 2 s, Whisper about 1 s plus a slower first decode); two workers hold two wasm heaps (CLIP peak +140 MB) |
| D. A separate child process per model | Same RAM benefit as C | Heavier start-up, more ports and processes to manage |
| E. Smaller or quantised models | Lower peak | Accuracy trade-offs; the ASR, detector and dialogue models were chosen by earlier spikes (ADR-003, ADR-008, ADR-016); kept as fallbacks only |

## Decision

1. **Lazy, idle-unloaded models (option C).**
   - `services/shared/lazy.mjs` loads a resource on first use and shares one load between
     concurrent first calls.
   - It never unloads while a call is running, and unloads after an idle timeout.
   - `services/shared/worker.mjs` runs each model in a worker thread.
   - Settings:
     - `VISION_IDLE_MIN` (default 5) covers YOLOX and CLIP, each in its own worker;
     - `ASR_IDLE_MIN` (default 5) covers Whisper;
     - `0` keeps the models loaded.
   - `/health` on both services reports which models are loaded.
2. **One speech recogniser for all languages.** sherpa-onnx's `setConfig` switches Whisper's
   language in about 1 ms with the same output. A second recogniser for Mandarin had cost 1.5 s
   and about 120 MB.
3. **Ollama.**
   - Django sends `num_ctx` = `DIALOGUE_NUM_CTX` (2048) on every request. It is one value for
     every caller, because a different value makes Ollama reload the model.
   - `demo.ps1` warms up with the same context and the same keep-alive as Django (30 min,
     previously 60 min in the warm-up).
   - When Ollama is not already running, `demo.ps1` starts it with these settings for that
     process only, never system-wide: `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`,
     `OLLAMA_FLASH_ATTENTION=1`, `OLLAMA_KV_CACHE_TYPE=q8_0`.
   - Measured (`eval/results/ollama_options.csv`, 10 turns each):
     - runner 1,225 MB → 1,167 MB with ctx 2048 → 1,143 MB with flash attention + q8_0 KV;
     - warm p50 598 / 656 / 656 ms;
     - 10/10 replies passed the language filter in every configuration.
4. **`demo.ps1 -Profile core|ar|live|world`.**
   - Each profile starts only what its demo needs.
   - A pre-flight line shows free RAM against the profile's expected peak and lists heavy apps
     still running. It warns and never blocks.
   - The existing switches still work. `docs/demo/checklist.md` says which profile to use for
     which demo and what to close.
5. **Budget for later workstreams** (private MB, measured; checklist applied):

   | Profile | Holds at rest | Peak |
   |---|---|---|
   | core | about 2.1 GB (Ollama 1.15–1.35 GB, Metro 0.67, ASR 0.03 → 0.6 when speaking, Django + relay 0.08) | about 2.7 GB during a spoken turn |
   | ar | core + 0.03 GB | + YOLOX 0.24 + CLIP 1.7 GB, about 4.5 GB during What's this? |

   - Each new workstream (live, world, the curriculum-tuned model) may add **at most 300 MB at
     rest**, measured with `ram-report.ps1` under its profile.
   - It must keep **at least 1 GB free** during a voice turn with the checklist applied, or
     replace something already loaded. The tuned model replaces the base model; it is never
     loaded beside it.
   - If a workstream cannot fit, it stops and the fallbacks are tried in order:
     1. shorter history;
     2. a shorter ASR idle timeout;
     3. a smaller quantisation;
     4. Qwen2.5-0.5B for low-stakes text only;
     5. `OLLAMA_URL` on another machine on the LAN, as an outgoing request only, with no
        firewall change.

## Consequences

- **Performance:**
  - At rest the project holds about 0.8 GB less after start (2,871 → 2,091 MB). After a
    session it falls back to 2,200 MB instead of staying at 4,551 MB.
  - The peak while CLIP is loaded is unchanged.
  - The first request after an idle period is slower: Whisper about 1 s plus a slower first
    decode, CLIP about 2 s. Latency studies set the idle timeouts to 0 or report cold requests
    separately (L-49).
- **Security:** No change. Both services still listen on 127.0.0.1 only, Ollama's settings are
  per-process, and no firewall or security setting is touched.
- **Ethics and privacy:**
  - Frames and audio pass to the workers in memory only and are never written to disk or
    logged (NFR-PRIV-01, NFR-PRIV-02).
  - Only the error class name and message cross back from a worker.
- **Usability:** Demos are more reliable on the fixed hardware. A one-off pause before the
  first answer after an idle period is the cost.
- **Cost and maintainability:**
  - Zero cost. No new dependency, since `worker_threads` is built into Node.
  - One shared lazy-loading module for both services, covered by fake-clock tests.

## Verification

- **Tests:** `NFR_RES_01` tests, all with a fake clock and no model:
  - vision: load on first use, shared concurrent load, unload after the timeout, timer restart,
    no unload while busy, timeout 0, failed-load retry, error path, close, worker failure;
  - ASR: one recogniser switching language, config, health reports loaded state, asynchronous
    transcribe;
  - backend: `test_NFR_RES_01_every_request_sends_the_same_context_size`.
- **Measurements:**
  - `eval/results/ram_profile.csv`: Phase 0 rows, `*_checklist` rows and Phase 2 `after_*`
    rows;
  - `eval/results/ollama_options.csv`;
  - the before/after table in `docs/sprint-notes/week09.md`.

## References

- Node.js `worker_threads` documentation.
- WebAssembly linear memory can grow but not shrink (WebAssembly specification, `memory.grow`).
- sherpa-onnx `OfflineRecognizer.setConfig` (sherpa-onnx 2.0.1).
- Ollama FAQ: `OLLAMA_FLASH_ATTENTION`, `OLLAMA_KV_CACHE_TYPE`, `OLLAMA_NUM_PARALLEL`,
  `OLLAMA_MAX_LOADED_MODELS`, `num_ctx`, `keep_alive`.
