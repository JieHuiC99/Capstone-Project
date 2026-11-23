# ADR-016: Camera-based AR with object detection in WebAssembly, in a local Node service

- **Status:** Accepted by the developer on 2026-11-23 (the developer asked for all phases to be
  finished without further approval gates). Supervisor approval pending (Q16, scope addition). The
  accuracy smoke test on the developer's own photos is still to run; if Nano misses too much, the
  SSD fallback below replaces it.
- **Date:** 2026-11-23
- **Deciders:** Developer; reviewed with supervisor (no)
- **Related requirements (draft):** FR-AR-01 (Look & label), FR-AR-02 (Lotl's hunt), FR-AR-03 (Say it
  to catch it), NFR-PRIV-02 (camera frames never stored), NFR-PERF-04 (AR detection latency);
  FR-FSRS-*, FR-VOICE-03, NFR-COST-01; limitations L-17, L-27

## Context

- **What it adds:** an AR mode that labels real objects through the phone camera in the learner's
  current language.
  - Tapping a label adds an FSRS card.
  - Lotl's hunt counts finding an object as an FSRS review.
  - Say it to catch it scores the spoken word with the existing ASR scoring.
- **Literature:** Ibrahim et al. (2018), *ARbis Pictus*, found that AR labels beat flashcards on
  same-day and 4-day delayed recall. That study used a head-mounted display; this prototype uses a
  phone.
- **Not in the proposal:** this is a Could-level scope addition (Q16).
- **"Camera-based AR":** labels follow object detections on snapshots taken about once per second.
  - There is no surface tracking: ARCore/ARKit need a development build, and the app runs in Expo Go.
  - `expo-camera` is included in Expo Go on SDK 58.
- **Constraints:**
  - Windows Smart App Control blocks unsigned native code (ADR-006), so the detector must run as
    WebAssembly inside the signed `node.exe`, like the ASR service (ADR-008).
  - The laptop has 7.7 GB of RAM, which is already nearly full with ASR and Qwen2.5-1.5B (L-17).
  - Zero cost.
  - Model licences must be permissive for both code and weights.

## Options considered

### Runtime

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Detector on the phone (TF Lite / ML Kit) | No upload | Needs native modules, which means a development build and leaving Expo Go |
| B. `onnxruntime-node` or Python (torch/ONNX Runtime) on the laptop | Fast native CPU | Unsigned native code that SAC can block (ADR-006) |
| **C. `onnxruntime-web` (WebAssembly) + `jpeg-js` in a localhost-only Node service** | No native code; same pattern as ADR-008; model in user cache | Slower than native; one more local process |

### Model (spike, 23 Nov 2026)

`eval/vision_spike.mjs` → `eval/results/ar_detector_spike.csv`.

- **Machine:** i5-1240P, onnxruntime-web 1.31.1 (wasm, SIMD).
- **Method:** 50 timed runs per configuration after 3 warm-ups, each configuration in a fresh
  process, on a 640×480 JPEG.
- **Memory load:** the ASR service and `qwen2.5:1.5b` (Ollama) were loaded throughout.

| Model (licence) | Input | Threads | Load ms | Infer p50 / p90 ms | Process RSS MB | COCO mAP (published) |
|---|---|---|---|---|---|---|
| **YOLOX-Nano** (Apache-2.0) | 416 | 1 | 512 | 156 / 436 | 136 | 25.8 |
| **YOLOX-Nano** (Apache-2.0) | 416 | **4** | 435 | **38 / 57** | 251 | 25.8 |
| YOLOX-Tiny (Apache-2.0) | 416 | 1 | 409 | 568 / 705 | 107 | 32.8 |
| YOLOX-Tiny (Apache-2.0) | 416 | 4 | 451 | 256 / 376 | 151 | 32.8 |
| SSD-MobileNetV1-12 (Apache-2.0) | 320 | 1 / 4 | ~19,000 | 213 / 265 · 91 / 105 | 152 · 206 | 23.0 |
| SSD-MobileNetV1-12 (Apache-2.0) | 416 | 1 / 4 | ~18,000 | 215 / 284 · 97 / 104 | 221 · 240 | 23.0 |
| SSD-MobileNetV1-12-int8 (Apache-2.0) | 320 | 1 / 4 | ~18,000 | 215 / 317 · 115 / 224 | 159 · 94 | 23.0 |
| SSD-MobileNetV1-12-int8 (Apache-2.0) | 416 | 1 / 4 | ~18,000 | 229 / 261 · 72 / 93 | 206 · 273 | 23.0 |

- **Fixed costs:**
  - JPEG decode (pure JS) adds about 40–65 ms per 640×480 frame.
  - System memory in use was 6.7–7.3 of 7.71 GB during the runs.
- **YOLOX input size:** the published YOLOX ONNX files are fixed at 416×416. A 320 export needs torch,
  which SAC blocks on this laptop, so YOLOX was not measured at 320.
- **Rejected:**
  - Ultralytics YOLOv5/v8/11: AGPL-3.0.
  - RT-DETR-R18: Apache-2.0, but about 80 MB with no ready ONNX export; it would need torch or Paddle
    to export.
- **Accuracy smoke test (23 Nov, second run):**
  - **Set-up:** 10 of the developer's phone photos (12 MP), kept in git-ignored `eval/raw/`. 7 of them
    hold a COCO object (bottle, mouse, keyboard, monitor = tv, books, flower = potted plant or vase,
    bag = backpack or handbag); 3 hold none (headphones, a poster, earbuds).
  - **Labels:** written by the developer without seeing the detector's output.
  - **Conditions:** mains power, ASR and Qwen loaded.

  | Model, 4 threads | Recall at 0.5 | Recall at 0.4 | Extra classes at 0.5 (person excluded) | Inference p50 / p90 ms |
  |---|---|---|---|---|
  | YOLOX-Nano 416 | 4/7 (0.57) | 5/7 (0.71) | 4 | 60 / 90 |
  | YOLOX-Tiny 416 | 5/7 (0.71) | 5/7 (0.71) | 3 | 145 / 224 |
  | SSD-MobileNetV1 416 | 4/7 (0.57) | 4/7 (0.57) | 2 | 84 / 161 |
  | SSD-MobileNetV1-int8 416 | 4/7 (0.57) | 5/7 (0.71) | 2 | 79 / 81 |

  - **n = 7 objects is a smoke test, not an evaluation.** The models differ by one object, so no model
    is shown to be better.
  - Nano's inference in this run (p50 60 ms) was slower than in the morning run (38 ms), probably
    because of background load.
  - All four configurations stay well inside the 1.0 s budget.
  - **Developer's decision (23 Nov): keep YOLOX-Nano.** It is faster and uses less RAM on a laptop
    near its memory limit (L-17), and the photos show no reliable accuracy difference.
    - YOLOX-Tiny is the first alternative if phone testing shows too many misses
      (`VISION_MODEL=yolox-tiny`, no code change).

## Decision

1. **`services/vision/`:** a small Node service using only `node:http`.
   - Dependencies, pinned: `onnxruntime-web@1.31.1` (MIT) and `jpeg-js@0.4.4` (BSD-3-Clause), both
     installed with `--ignore-scripts`. No `.node` files are installed (checked).
   - Endpoints: `GET /health`, and `POST /detect` (a JPEG of at most 500 KB → COCO-80 detections in
     image pixels, plus decode and inference timings).
   - It applies EXIF orientation, so a rotated photo is detected upright.
   - Listens on **127.0.0.1:8003 only**. Frames stay in memory and are never written to disk or logged.
2. **Model: YOLOX-Nano at 416 with 4 WebAssembly threads** (`VISION_MODEL`, `VISION_THREADS`).
   - It is the fastest (p50 38 ms), loads in under 0.5 s and needs about 250 MB.
   - SSD-MobileNetV1-int8 at 416 is the fallback if the accuracy smoke test shows Nano misses
     too much; it costs about 20 s of start-up.
   - Weights are downloaded once to `~/.cache/capstone/vision/` by `npm run fetch-model`, and each
     file is checked against a pinned size and SHA-256.
   - The SSD hashes are the ONNX Model Zoo's published Git LFS SHA-256 values.
   - The YOLOX release publishes no digest, so its hash was fixed at the first download on 23 Nov 2026
     (byte size matches the release asset).
3. **Django:** a new `ar` app (Phase 2) calls the service through `requests`, which is already a core
   dependency. `VISION_URL` defaults to `http://127.0.0.1:8003`.
4. **Checking a machine:** `sac_check` now checks every local service process (ASR and vision).
5. **Phone:** `expo-camera` (MIT, in Expo Go). Snapshots are taken at quality about 0.5 and the
   smallest suitable picture size, and the cache file is deleted after upload.

## Consequences

- **Performance:**
  - The detector is not the bottleneck: about 40 ms inference plus about 50 ms JPEG decode on the
    laptop.
  - NFR-PERF-04 (p50 total ≤ 1.0 s on the phone) will mostly depend on capture and LAN upload. It is
    measured in Phase 4 with `eval/ar_latency.py`.
  - Four threads take CPU from ASR and the LLM. Requests are serialised per frame (one in flight per
    phone).
- **Power source matters:** on 23 Nov afternoon the laptop was on battery and the same
  configuration (YOLOX-Nano, 416, 4 threads) gave p50 306 ms instead of 38 ms. JPEG decode also went
  from about 40 to 85–260 ms, with the CPU otherwise idle.
  - The morning spike figures are labelled as measured on mains power.
  - `eval/vision_spike.mjs` now records the power source in a `power` column.
  - Demos and the NFR-PERF-04 measurement should run on mains power.
- **Memory:** about 250 MB more, on a machine at 6.7–7.3 / 7.7 GB with ASR and Qwen loaded. L-17
  stays open; AR is off by default (`VISION_AR_ENABLED`) and `demo.ps1` starts the service only when
  asked.
- **Security:**
  - one more localhost-only listener;
  - bodies are capped at 500 KB;
  - the decoder is capped at 12 MP / 256 MB;
  - no secrets.
  - `sac_check` on 23 Nov: 106 native files, all signed, with both services running.
- **Ethics and privacy:**
  - Frames are never stored (NFR-PRIV-02).
  - The COCO **person** class was first left unmapped. After the phone test the developer chose
    to label people **generically** (人 / 사람 / 人 / person): no face recognition, identification
    or attributes, and frames are still never stored (23 Nov). Supervisor asked in Q16.
  - The tag threshold dropped from 0.5 to 0.4 after the photo smoke test (recall 4/7 → 5/7 for
    Nano). Labels and English terms come from the concept table of ADR-017.
  - Camera use goes into the UAT information sheet and consent form.
- **Usability:**
  - Only the COCO-80 everyday classes can be labelled. Curated coverage: about 29 N5 words, about 13
    Korean, about 13 Mandarin and about 17 English words.
  - Lighting and clutter cause misses, so the hunt has a Skip that records no review, and "found"
    counts only if the server saw that object in the last 30 s.
- **Cost and maintainability:**
  - zero recurring cost;
  - 153 MB `node_modules` (mostly ORT WebAssembly variants);
  - 3.7 MB model in the user cache (63 MB if all candidates are fetched).
  - Training data is COCO (annotations CC BY 4.0, images under Flickr terms); recorded as a
    limitation.

## Verification

- `services/vision`: 16 Node tests with no model loaded (`npm test`). They cover health, 413, 422,
  EXIF orientation, resize, letterbox, the YOLOX and SSD decoders and NMS.
- `npm run fetch-model`: all four files are verified.
- **Live:** `GET /health` returned `onnxruntime-web-wasm:yolox-nano@416`; `Get-NetTCPConnection`
  shows port 8003 bound to 127.0.0.1 only; `sac_check` is OK.
- **Backend:** ruff, `manage.py check` and `pytest` all pass (564 passed, 2 PostgreSQL-only skipped).
- **Implementation (23 Nov):**
  - The Django `ar` app has 39 tests (`tests/test_ar.py`): isolation (404), no duplicate cards,
    equality with py-fsrs, frames never stored, size and rate limits, and the feature switched off.
  - The ASR service takes a per-request language (ja, zh).
  - The app has 19 jest tests (geometry, hunt machine, labels).
  - A live JPEG went through Django to the running detector and returned 200.
  - Per-frame timings go to `ar_frames` for `eval/ar_latency.py`.
- **Still open:**
  - the accuracy smoke test on the developer's photos;
  - at least 30 phone frames for NFR-PERF-04;
  - the phone test cases TC-AR-01..06;
  - the supervisor's answer to Q16.

## References

- Ibrahim, A., Huynh, B., Downey, J., Höllerer, T., Chun, D., O'Donovan, J. (2018). ARbis Pictus: A
  Study of Vocabulary Learning with Augmented Reality. *IEEE TVCG* 24(11), 2867–2874.
  doi:10.1109/TVCG.2018.2868568.
- Ge, Z., Liu, S., Wang, F., Li, Z., Sun, J. (2021). YOLOX: Exceeding YOLO Series in 2021.
  arXiv:2107.08430. Megvii-BaseDetection/YOLOX (Apache-2.0).
- Liu, W. et al. (2016). SSD: Single Shot MultiBox Detector. ECCV. ONNX Model Zoo SSD-MobileNetV1.
- Lin, T.-Y. et al. (2014). Microsoft COCO: Common Objects in Context. ECCV.
- ONNX Runtime Web documentation; Expo SDK 58 `expo-camera` documentation.
- ADR-006, ADR-008, ADR-011, ADR-012.
