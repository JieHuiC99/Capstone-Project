# ADR-005: Audio format, decoding and model hosting for voice practice

- **Status:** Accepted by the developer on 2026-11-08. Supervisor review pending.
- **Date:** 2026-11-08
- **Deciders:** Developer
- **Related requirements:** FR-VOICE-01..04, NFR-PERF-01, NFR-PERF-02, NFR-ACC-01, NFR-PRIV-01,
  NFR-COST-01, NFR-MAINT-01; limitation L-13

## Context

ADR-003 placed the voice models on the laptop: Whisper base (Transformers), Qwen2.5-1.5B (Ollama)
and Piper. Two practical questions remained before building the voice module.

1. **Recording format.**
   - expo-audio (SDK 57 docs) records on Android only as AAC (`mpeg4`, `aac_adts`), AMR (`3gp`,
     `amrnb`, `amrwb`) or WebM. There is no WAV, PCM or Ogg option on Android.
   - Smart App Control on the laptop blocks PyAV, and torchcodec fails to load without system
     FFmpeg libraries.
   - libsndfile (`soundfile`) cannot read AAC.
2. **Memory.** The laptop has 7.7 GB RAM, which is shared with the browser and IDE.

A spike (`eval/spike/spike_audio.py`, results in `eval/results/spike_audio.csv`, 8 Nov 2026)
tested the FFmpeg binary bundled in the `imageio-ffmpeg` wheel:

| Measure | Result |
|---|---|
| Runs under Smart App Control | Yes (FFmpeg 9.0.2 "essentials" build) |
| Decode a 2–2.5 s AAC clip to 16 kHz float PCM | 55–73 ms |
| Whisper base kana CER, WAV vs AAC (5 synthetic clips) | identical on every clip (mean 0.056) |
| Backend process with Whisper base + Piper loaded | 934 MB |
| System memory with all three models loaded | 7.4 of 7.7 GB (browser, IDE and desktop apps open) |

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| **A. Record AAC on the phone; decode with the bundled FFmpeg (`imageio-ffmpeg`)** | Default, good-quality format; decoding measured fast; same CER as WAV; installed with pip, no system install | Adds an FFmpeg binary (GPL "essentials" build) as a subprocess |
| B. Record AMR-WB (3gp) | Smaller files | Still needs FFmpeg to decode; 16 kHz narrow codec may raise CER |
| C. Record PCM/WAV on the phone with a native module | No server decoding | Not possible in Expo Go; needs a custom dev build |
| D. Decode on a hosted service | No local binary | Sends learners' voice to a third party (NFR-PRIV-01); may be usage-capped (NFR-COST-01) |

## Decision

Adopt **Option A**.

- **Recording:** the app records with expo-audio's `HIGH_QUALITY` preset (AAC in MPEG-4) and uploads
  the file with multipart form data.
- **Decoding:** the server pipes the upload through the bundled FFmpeg to 16 kHz mono float32. It
  enforces a maximum upload size and duration and never writes the upload to disk.
- **Optional dependencies:** the ML and audio libraries (`torch` from the CPU index, `transformers`,
  `piper-tts`, `imageio-ffmpeg`) go in a separate `backend/requirements-voice.in`.
  - They are installed only on the machine that serves voice.
  - They are imported lazily, so Django, CI and tests run without them.
  - Tests use fake ASR, TTS and decoder clients, the same pattern as `dialogue.llm.FakeClient`.
- **Model loading:** Whisper and Piper load once per server process, on first use or through a
  warm-up command. Inference is serialised with a lock, because a single learner (or a demo)
  needs no parallelism and memory is the constraint.

## Consequences

- **Performance:**
  - decoding adds about 0.06 s;
  - ASR on AAC took 1.5–1.9 s here, against 1.6 s in ADR-003;
  - the per-stage latency budget of ADR-003 is unchanged;
  - end-to-end latency is measured on the phone (NFR-PERF-01).
- **Memory:** everything fits, but with little headroom. During demos and UAT, close browsers and
  other heavy apps to avoid paging; this is recorded as limitation L-17.
- **Security and privacy:**
  - uploads are processed in memory and discarded (`audio_retained = false`);
  - only synthesised reply audio is stored, as files outside the repository, deleted after 24 hours
    or on request (FR-PRIV-01, NFR-PRIV-01);
  - audio never leaves the laptop.
- **Licensing and cost:**
  - FFmpeg essentials build is GPL-3.0, run as a separate local program and not distributed with
    the app;
  - `imageio-ffmpeg` is BSD-2-Clause;
  - Piper is MIT;
  - Whisper is MIT;
  - all are zero cost.
- **Maintainability:** CI stays light and fast because voice dependencies are optional, while the
  voice code paths are still covered by tests using fakes.

## Verification

- Unit tests with fake clients for every voice endpoint (`test_FR_VOICE_*`, `test_FR_PRIV_01_*`).
- A live local run with the real models (as in Sprint 3).
- On the phone: `eval/voice_latency.py` gives p50/p90 per stage over ≥ 30 utterances (NFR-PERF-01),
  and `eval/asr_cer.py` gives CER on the developer's recordings (NFR-ACC-01).

## References

- Expo SDK 57 `expo-audio` documentation (recording options, Android output formats).
- `eval/spike/spike_audio.py`, `eval/results/spike_audio.csv`.
- ADR-003 (model placement), L-13 (Smart App Control).
