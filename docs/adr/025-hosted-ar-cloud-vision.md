# ADR-025: Camera AR on the hosted demo with a cloud vision model

- **Status:** Accepted (4 Dec 2026; hosted demo only)
- **Date:** 2026-12-04
- **Deciders:** Developer
- **Related requirements:** FR-AR-01..04, NFR-PRIV-02, NFR-ACCESS-01; ADR-016, ADR-017, ADR-023
  (decides its H4)

> **Update, 23 Dec 2026:** the UAT was carried out remotely on the hosted app, with the Groq models and an
> online form with a consent tick box. The statement below that UAT participants never use the
> hosted app describes the earlier plan.

## Context

- Camera AR runs on the laptop's local vision service (ADR-016, ADR-017): YOLOX-Nano for boxes
  (about 250 MB) and CLIP ViT-B/32 for What's this? (about 1.7 GB of private memory, L-48).
- The hosted demo runs on Render's free plan with 512 MB of RAM (ADR-023). CLIP alone does not fit,
  so AR was switched off there (`VISION_AR_ENABLED=false`). Evaluators who use the hosted demo or
  the APK could not see the AR feature.
- ADR-023 left this to a spike (H4): use a vision-capable cloud model only if its answers are
  good enough, and never fake a tag.
- On 4 Dec 2026 the only Groq model that accepted images was `qwen/qwen3.8-27b` (the Llama vision
  models are retired). Its free limit was **7,000 input tokens a minute**, shared with chat.

## Spike (H4), 4 Dec 2026

The 10 photos used for the laptop detector test (L-42) were shrunk to 640 px (JPEG q60, like the
phone's 640x480 AR frames) and sent once through the new engine (`ar.engines.GroqVisionDetector`).
Results: `eval/results/ar_groq_spike.csv` (aggregates only; the photos stay in the ignored
`eval/raw/`).

| Measure | Groq Qwen (hosted) | Laptop YOLOX-Nano / CLIP (L-42, L-46) |
|---|---|---|
| Labelled object boxed (7 labelled photos) | 6 of 7 | 4 of 7 (YOLOX-Nano at 0.5) |
| What's this? right within the top 3 | 6 of 7 | 10 of 10 (CLIP, different photo set) |
| Wrong extra tags | 3 photos (a bottle for a plant pot, a laptop next to a keyboard, a cup on an empty scene) | 4 extra tags |
| Latency per call | detect p50 1.2 s (max 3.0 s); identify p50 1.0 s | 38 ms p50 on mains power |
| Tokens per call | about 2,200, almost all for the image (the same at 384 px) | none |

- Boxes were valid on every reply. Accuracy is good enough to show the feature honestly.
- One call (the last photo's What's this?) was still refused as "busy" after four tries 20 s
  apart, because the spike itself used up the per-minute limit.
- The cost is the limit: about 2,200 tokens a frame means about 3 frames a minute in total. The
  laptop's one-frame-a-second loop is impossible on the free tier.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Keep AR laptop-only | No change; nothing leaves the server | Hosted and APK users never see AR |
| B. Groq vision, live loop at 1 fps | Same experience as the laptop | 60 frames a minute against a 3-frame budget: errors within seconds |
| C. Groq vision, tap-to-scan (one frame per tap), What's this? on tap | Fits the limit; every AR mode works | Tags do not follow the camera; each scan takes 1–3 s |
| D. A smaller detector on Render (YOLOX-Nano only) | No outside service for boxes | About 250 MB on a 512 MB server already running Django, Node and the decoder; no What's this? |

## Decision

- **C, for the hosted demo only.** `GroqVisionDetector` implements the same `detect` and
  `identify` interface as the vision service and is chosen by `VISION_DETECTOR`, so the views,
  word mapping, FSRS hunt and Say it are unchanged.
  - `detect` asks for COCO-80 class names with boxes on a 0–1000 grid. Names are matched to the
    concept table (id, English name and other names); anything else is dropped. Boxes are turned
    into pixels using the JPEG's size, read from its header in pure Python (ADR-006: no image
    library).
  - `identify` asks for up to 3 ids from the 151 concepts for the tapped area. Unknown ids are
    dropped. The scores only keep the model's order; they are not probabilities.
  - Errors and rate limits become `DetectorUnavailable` (HTTP 503 with the usual message).
- **Tap-to-scan:** `/api/features/` reports `ar_live_labels: false`. The app then sends a frame
  only when the learner taps **Scan**, and the tags stay until the next scan. `AR_RATE` is
  8 frames a minute per learner.
- **Frames are JPEG on every platform.** The web camera's default was PNG, which the server
  refuses (`SNAPSHOT_OPTIONS` in `mobile/src/lib/ar.ts`).
- The laptop keeps the local vision service. Every evaluated AR figure (NFR-PERF-04, L-42, L-46)
  comes from the laptop.

## Consequences

- **Performance:** a scan or What's this? takes about 1–3 s instead of under 0.1 s. Chat, AR and
  voice share one per-minute limit, so several people using the demo at once may see "busy".
- **Security:** the Groq key stays in Render's settings and is never logged (tested).
- **Ethics and privacy:** on the hosted demo a camera frame leaves the server once, to Groq, as
  hosted chat text and speech already do (ADR-023). The app still never stores a frame
  (NFR-PRIV-02). Evaluators are told; UAT participants never use the hosted demo.
- **Usability:** all four AR modes work on the web link and the APK. Tags are a snapshot, not a
  live overlay (L-67).
- **Cost and maintainability:** zero cost, within ADR-023's existing Groq exception. If Groq
  retires the model, set `GROQ_VISION_MODEL` or switch AR off with `VISION_AR_ENABLED=false`.
