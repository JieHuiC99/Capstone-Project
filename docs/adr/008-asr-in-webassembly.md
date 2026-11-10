# ADR-008: Speech recognition in WebAssembly, in a local Node service

- **Status:** Accepted by the developer on 2026-11-10 (plan approved). Supervisor review pending.
- **Date:** 2026-11-10
- **Deciders:** Developer
- **Related requirements:** FR-VOICE-01, FR-VOICE-03, FR-VOICE-04, NFR-ACC-01, NFR-PERF-01,
  NFR-PRIV-01, NFR-COST-01; limitations L-13, L-17, L-25
- **Supersedes:** the speech-recognition part of ADR-005 (in-process PyTorch Whisper + FFmpeg) and
  ADR-006 §3 ("speech input off by default")

## Context

- ADR-006 moved the core API to a signed interpreter with pure-Python packages, because Windows Smart App
  Control (SAC) blocks unsigned native code with verdicts that change daily.
- Speech input (Whisper via PyTorch, FFmpeg for the phone's AAC) could not follow, so it was switched off.
- Without it, FR-VOICE-01/03/04 cannot be shown, and NFR-ACC-01 (CER) and NFR-PERF-01 (latency) cannot
  be measured on the development laptop.

**WebAssembly** is not native code. It runs inside the signed `node.exe` (checked on 10 Nov), so SAC has
no file to judge.

**Speed test (Phase A, 10 Nov):** the five reference sentences s1–s5 (synthetic m4a, the 8 Nov smoke set);
same kana normaliser; i5-1240P; `eval/results/asr_wasm_spike.csv`.

| Path | Kana CER (n=5) | ASR ms, median | Load | RAM | Unsigned native files |
|---|---|---|---|---|---|
| PyTorch Whisper base + FFmpeg (8 Nov) | 0.068 | 751 | ~30 s | ~930 MB | torch, FFmpeg (blocked 9–10 Nov) |
| **sherpa-onnx Whisper base int8 (WebAssembly) + FAAD2 (WebAssembly)** | **0.025** | **1,446** | ~0.9 s | 236–404 MB | **0** (44 modules, all signed) |

The WebAssembly path is about 2× slower per utterance but well inside the voice budget. It loads 30× faster,
uses less than half the RAM, and nothing in it can be blocked. n = 5 synthetic clips is a smoke test, not
the NFR-ACC-01 evaluation; the real CER comes from recordings p01–p20.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Speech input stays off (ADR-006) | No work | FR-VOICE-01/03/04 not demonstrable; no CER/latency evidence |
| B. Voice only on another machine without SAC | Original stack | Depends on borrowing a machine; demo and UAT laptop still voice-off |
| C. Transformers.js in Node | Hugging Face's own port | Pulls in native `onnxruntime-node` and `sharp`, which SAC can block |
| **D. sherpa-onnx (WebAssembly) + FAAD2 (WebAssembly) in a small local Node service** | No native code; same Whisper base weights (ONNX export); fast load; small RAM | ~2× slower ASR than PyTorch; int8 weights; GPL-2.0 decoder (fine for this non-distributed prototype) |

## Decision

Adopt **Option D**.

1. **`services/asr/`**: a ~150-line Node service using only `node:http`.
   - Dependencies, pinned: `sherpa-onnx@2.0.1` (Apache-2.0) and `@audio/aac-decode@1.0.2` (FAAD2,
     GPL-2.0). Installed with `--ignore-scripts`; both are WebAssembly only.
   - Endpoints:
     - `GET /health`;
     - `POST /decode` (m4a/AAC or WAV → 16 kHz mono float32, windowed-sinc resampling);
     - `POST /transcribe` (float32 PCM → text).
   - Listens on **127.0.0.1 only** (like Ollama), so no firewall rule is involved.
   - Audio stays in memory and is never written to disk (NFR-PRIV-01).
2. **Model:** `csukuangfj/sherpa-onnx-whisper-base`, int8 encoder/decoder + tokens.
   - About 160 MB, downloaded once to `~/.cache/capstone/` by `npm run fetch-model`.
   - Each file is checked against the SHA-256 used in the measurements.
3. **Django:** new engines `voice.engines.ServiceDecoder` and `ServiceASR` (HTTP via `requests`, already
   a core dependency). They are the new defaults for `VOICE_DECODER` / `VOICE_ASR`.
   - The rest is unchanged: pipeline, per-stage timings, kana CER, scoring, views and the app.
   - The PyTorch engines stay selectable for a machine without SAC.
4. **Switching on:** `scripts/demo.ps1` starts the service and sets `VOICE_ASR_ENABLED=true` when the model
   is present. `-NoVoice` keeps it off.
   - Server speech (Piper) stays off; the phone speaks replies (ADR-006).
   - Spoken chat turns record `tts = "device"`.
5. **`sac_check`** also lists the modules loaded by the process listening on the ASR port, and fails on any
   unsigned one.

## Consequences

- **Requirements:**
  - FR-VOICE-01/03/04 work on the laptop again.
  - NFR-ACC-01 and NFR-PERF-01 can be measured with `eval/asr_cer.py` and `eval/voice_latency.py`, which use
    the same engines as the app.
- **Results reporting:**
  - CER and latency from now on are for Whisper base **int8 in WebAssembly**, labelled as such in every CSV
    (`asr_model`, `decoder` columns).
  - 8 Nov figures stay labelled as PyTorch.
- **Latency:** ASR ~1.4–1.8 s for 2–2.5 s utterances (single-threaded WebAssembly). A spoken chat turn adds
  the LLM (~1.6–2.1 s warm) and the phone's TTS.
- **Memory and disk:**
  - ASR process 236–404 MB, instead of ~930 MB for PyTorch Whisper + Piper;
  - `services/asr/node_modules` is 16 MB; model 160 MB in the user cache.
- **Security:**
  - one more localhost-only listener;
  - request bodies are capped (2 MB upload, 31 s of PCM);
  - no secrets involved.
- **Stack:** the model is still Whisper base ("Whisper base via HF Transformers" in the CP1 stack), now
  through ONNX/WebAssembly rather than PyTorch. This deviation is reported with the others for supervisor
  approval (`docs/report-evidence.md` §4).
- **Cost:** zero.

## Verification

- `services/asr`: 9 Node tests (`npm test`); CI job "ASR service".
- `backend`: 9 engine tests with HTTP mocked (`tests/test_voice_service.py`), plus a test that server speech
  off leaves the reply to the phone; full suite 278 passed.
- **Live (10 Nov):**
  - `POST /api/voice/practice/` with a real m4a through Django → 201;
  - transcript 私は毎日学校に行きます。, score 100;
  - stored timings decode 175 ms / ASR 1,516 ms / server 1,854 ms, with model names (test rolled back);
  - `sac_check`: 60 native files, all signed;
  - `Get-NetTCPConnection`: port 8002 on 127.0.0.1 only;
  - firewall rule count unchanged (682).

## References

- k2-fsa/sherpa-onnx (Next-gen Kaldi), WebAssembly build for Node.js.
- FAAD2 (AAC decoder), via `@audio/aac-decode`.
- Radford et al. (2023), Robust Speech Recognition via Large-Scale Weak Supervision (Whisper).
- ADR-003, ADR-005, ADR-006.
