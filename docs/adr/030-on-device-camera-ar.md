# ADR-030: Live camera AR detected on the learner's device

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Developer (download of the package and model approved 10 Dec)
- **Related requirements:** FR-AR-01, NFR-PERF-04, NFR-PRIV-02, NFR-COST-01; supersedes the hosted part of ADR-025

## Context

User feedback (9 Dec, point 12) asked for camera AR that is live, accurate and has no buttons,
and that copes with a crowded demo hall. The web app (ADR-028) had two server paths:
- the laptop detector (ADR-016), about once a second;
- on the hosted demo, a cloud vision model, called only when the learner taps Scan, because each
  frame uses about 2,000 of Groq's 7,000 tokens a minute (ADR-025).

Neither can label every frame. The hosted path also sends camera frames to an outside service.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Keep server snapshots | No new dependency | About 1 frame a second at best; Scan button on the hosted demo; frames leave the device |
| B. YOLOX in the browser with onnxruntime-web | Best recall in the 23 Nov photo spike (0.71 at 0.4) | Needs its own pre- and post-processing (NMS) in the app; no GPU path; another runtime to ship |
| C. MediaPipe Tasks Vision object detector, EfficientDet-Lite2 | Maintained API with a video mode; WebGL GPU delegate; COCO labels built in; Apache-2.0; 7.5 MB (int8) or 23 MB (float32) model | Lower scores on still photos (see Verification); about 30 MB of WebAssembly to serve |

## Decision

Option C. In a browser the AR screen (`components/live-ar.web.tsx`) does the following:
- **Camera and detection:** it opens the camera with `getUserMedia` and runs the detector on the
  video in VIDEO mode, at up to 15 frames a second. It uses the GPU delegate, falling back to CPU.
- **Self-hosted files:** the model (`mobile/public/models/efficientdet_lite2.tflite`) and the
  MediaPipe module and runtime (copied to `public/mediapipe/` on install by
  `scripts/copy-ar-assets.mjs`) are served by the app itself. They are loaded at runtime, because
  Metro cannot bundle MediaPipe's own dynamic `import()`.
- **Steady labels:** a tracker (`lib/ar-tracker.ts`) matches boxes across frames by type and
  overlap and smooths them. Two thresholds apply:
  - a new label needs a score of 0.35 on 3 frames in a row;
  - a shown label follows its object down to 0.25 and stays for 8 missed frames.
  At most the 8 clearest labels are shown. People are never labelled.
- **Words:** `GET /api/ar/vocabulary/` gives, once, the learner's word and card status for every
  detector class (through the existing concept table, ADR-017). Tapping a label opens the existing
  word sheet: Hear it, Save to cards.
- **Fallback:** if the detector cannot load, the screen falls back to the server path (ADR-016/025).
- **Switch:** `AR_ON_DEVICE` (default on) makes the word list and Save to cards work without a
  server detector.

On the web, Lotl's hunt, What's this? and Say it stay only on the server path. The live screen has
no buttons, as the feedback asked.

### Update, 10 Dec (feedback: still not automatic, not accurate enough)

- The hosted page kept showing the old screen because the hosted server had not been redeployed and so never reported `ar_on_device`. A browser now uses the live view unless the server explicitly turns it off. If the server has no word list yet, the screen says so.
- **Zoom pass.** Every other frame, the detector looks at the middle 60 % of the view, enlarged, where the learner points. A label that is not yet shown may miss one frame. In the 10-photo check (letterboxed into a 1280x720 frame) this raised the bottle from 0.18 to 0.63 and the vase from 0.39 to 0.50.
- **Float32 model.** The int8 model was replaced by float32 (approved download, 23 MB):

  | | int8 | float32 |
  |---|---|---|
  | Right object at 0.25 (of 7) | 3 | 4 |
  | Mean score of the right object | 0.28 | 0.35 |
  | Time per frame on the GPU | 94 ms | 72 ms |

- In a browser, the server fallback screen now only labels (one Scan button at most). Lotl's hunt, What's this? and Say it are not offered there.

## Consequences

- **Performance:** detection takes about 72–78 ms (p50) per frame on Intel Iris Xe, about 13 frames a second, alternating full view and zoom pass. The first visit downloads about 38 MB (float32 model plus one WebAssembly build); later visits use the browser cache.
- **Security:** no new endpoint takes uploads; the word list is per learner, read-only, and filtered by `request.user`.
- **Ethics and privacy:** camera frames never leave the device (stronger than NFR-PRIV-02 needs); people are never labelled.
- **Usability:** labels appear and follow objects by themselves; no Scan button and no waiting on the server.
- **Cost and maintainability:** no service and no token use; one pinned npm package (1.3.0); `public/mediapipe/` is generated and git-ignored.

## Verification

- **Tests:**
  - App: `test_FR_AR_01` tracker tests (`ar-tracker.test.ts`): filtering, confirmation over 3 frames, smoothing, lingering, two thresholds, crowd cap, MediaPipe conversion.
  - Backend: word list (people left out, per-learner status, works with the server detector off) and a check that all 80 model labels map to a concept.
- **Measurement (10 Dec, `eval/results/ar_ondevice_spike.csv`):** the same 10 developer photos as the 23 Nov spike. The right object was found in:

  | Score at least | Photos (of 7 with a labelled object) | Recall |
  |---|---|---|
  | 0.3 | 4 | 0.57 |
  | 0.4 | 2 | 0.29 |
  | 0.5 | 1 | 0.14 |

  That is weaker than YOLOX on still photos, which is why the thresholds are low and confirmation comes from consecutive video frames instead.
- **Still to do:** a live check with a camera in Chrome (cup, bottle, book, laptop; people not labelled), with the fps shown on screen.

## References

- MediaPipe Object Detector for Web guide and model card (EfficientDet-Lite2, Apache-2.0).
- ADR-016 (camera AR), ADR-017 (concept table), ADR-025 (hosted cloud vision), ADR-028 (web-first).
