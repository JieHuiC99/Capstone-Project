# ADR-017: "What's this?" with CLIP zero-shot identification, and "Around me" words

- **Status:** Accepted by the developer on 2026-11-23 (plan approved; the spike passed its gate).
  Supervisor review pending (Q16).
- **Date:** 2026-11-23
- **Deciders:** Developer; reviewed with supervisor (no)
- **Related requirements:** FR-AR-04 (new), FR-AR-01, FR-AR-02, NFR-PRIV-02, NFR-PERF-04,
  NFR-COST-01; limitations L-41, L-46, L-47, L-48; extends ADR-016

## Context

- **Phone test (23 Nov):** Look & label tagged only a computer.
  - The detector (YOLOX-Nano, ADR-016) knows 80 COCO classes, and only 13–30 of them had a course
    word.
  - Objects the developer pointed at (tablet, earphones, a stage) are not COCO classes at all.
  - A Korean word also appeared without a visible box, so it was unclear which object it named.
  - Tapping saved a card at once, with no chance to read the word first.
- **Developer's choices (23 Nov):**
  - a "What's this?" identifier;
  - an "Around me" word list per language;
  - people labelled generically;
  - a word sheet with an explicit Save.
- **Constraints:**
  - WebAssembly only (ADR-006/008);
  - the laptop's 7.7 GB of RAM (L-17);
  - permissive licences for code and weights;
  - zero cost.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Tune the detector only (threshold, YOLOX-Tiny, more mappings) | Light, no new model | Still cannot see tablets, earphones or stages |
| B. A larger fixed detector (Open Images, 600 classes) | Boxes for more objects | No ready ONNX export with a permissive licence; conversion needs TensorFlow or torch, which SAC blocks |
| C. Open-vocabulary detectors (OWL-ViT, Grounding DINO, YOLO-World) | Boxes for any word | Heavy for WebAssembly (seconds per frame); YOLO-World is GPL-3.0 |
| **D. CLIP zero-shot on a tapped crop, plus the existing boxes** | Recognises any of the listed concepts; one ready ONNX export (MIT); loaded only when used | No box for non-COCO objects; zero-shot mistakes between look-alikes |
| MobileCLIP (smaller and faster) | About 37 MB | Apple research licence (not permissive): rejected |

## Decision

1. **Model:** OpenAI CLIP ViT-B/32 (MIT), the Qdrant ONNX exports (MIT), run in onnxruntime-web
   (WebAssembly, 4 threads) inside `services/vision`.
   - Image tower: 352 MB. Text tower: 254 MB, used only once to encode the concepts.
   - `fetch-model.mjs clip` checks the size and the published Git LFS SHA-256 of both ONNX files.
     `vocab.json` and `merges.txt` were hashed at the first download.
   - CLIP loads on the first `/identify` only, so a demo that never uses "What's this?" pays no RAM.
2. **Concepts:** `backend/content/concepts.json` lists 151 concepts: the 80 COCO classes plus 71
   everyday objects (tablet, earphones, stage, monitor, poster and more).
   - `build-concepts.mjs` encodes each concept's prompts ("a photo of a {name}.", 3 templates × each
     name) with a pure-JavaScript port of CLIP's BPE tokenizer.
   - The tokenizer reproduces CLIP's ids for "a photo of a cat".
   - The result is stored in the user cache with the list's SHA-256, so it is rebuilt only when the
     list changes.
3. **`POST /identify?x&y&w&h`:** crops the snapshot, applies CLIP preprocessing (shortest side 224,
   centre crop, CLIP mean/std) and ranks all concepts by cosine × 100 with a softmax. It returns the
   top 5; Django keeps the top 3 that have a word.
4. **Words:** `backend/content/ar_words.txt` gives one authored word per concept and language (4 × 151).
   - The course word is used when the course has it: 63 (ja), 18 (ko), 20 (zh), 22 (en).
   - Otherwise `seed_ar_words` creates an **"Around me"** item of the new kind `object` at the
     language's first level.
   - Such items never enter the new-card queue, coverage or the "language available" check (tests).
   - They can be saved and hunted like any word.
   - The same table maps the detector's COCO classes, so live tags and "What's this?" agree.
5. **People:** the concept and COCO class *person* map to 人 / 사람 / 人 / person.
   - No face recognition, identification or attributes; frames are still never stored.
6. **App:**
   - tags have a white-halo box and a label on the box edge (word, reading · English · status);
   - a centre target and a "What's this?" button; tapping anywhere identifies that spot;
   - the word sheet shows word, reading, meaning, English, language, an exam-list or Around-me
     badge and Lotl's confidence, with "or maybe" alternatives, Hear it and Save;
   - tags freeze while the sheet is open.

## Consequences

- **Performance:** spike of 23 Nov, on battery, with ASR and Qwen loaded
  (`eval/results/ar_clip_spike.csv`).

  | Threads | Load | Identify p50 / p90 | Process RSS | Top-1 / top-3 on 10 own photos |
  |---|---|---|---|---|
  | 1 | 6.7–8.3 s | 692–951 / 734–1,438 ms | 354–384 MB | 8/10 · 10/10 |
  | 4 | 2.0–9.4 s | 253–314 / 310–511 ms | 355–427 MB | 8/10 · 10/10 |

  - A live request through Django took 7.6 s on the first call (CLIP loading) and about 0.5 s after
    that.
  - The gate (p50 ≤ 1.5 s, at most 600 MB added) passed.
- **Accuracy:** look-alikes are confused. A closed earbuds case was ranked "eraser" (L-46). An extra
  prompt name ("earbuds charging case") did not change the result. The sheet therefore shows the
  confidence and two alternatives.
- **Memory:** about 430 MB more once used; the laptop reached 7.71 / 7.71 GB with everything running
  (L-48).
- **Ethics and privacy:**
  - Frames are never stored: the scan in `test_NFR_PRIV_02_identify_frames_are_never_stored` covers
    every table, the logs and the cache.
  - People are labelled only generically; consent item 9 and the information sheet say so; Q16 asks
    the supervisor.
- **Content:** 88 (ja), 133 (ko), 131 (zh) and 129 (en) Around-me words, authored and not checked by a
  native speaker (L-47). Loose words are flagged.
- **Cost and maintainability:**
  - zero cost;
  - about 607 MB of models in the user cache;
  - no new npm package (onnxruntime-web and jpeg-js are reused).

## Verification

- `services/vision`: 28 Node tests (`/identify` with a stub, crops, preprocessing, ranking, the
  concept-table round trip, the tokenizer, and CLIP's real ids when the vocabulary is present).
- Backend: `tests/test_ar_identify.py`, 20 tests:
  - course word first;
  - status from the caller's cards only;
  - Save creates one card;
  - another language's word is 404;
  - crops validated;
  - timings only stored;
  - 401, 503, 413 and 429;
  - the frame never stored;
  - Around-me words kept out of the queue, coverage and availability;
  - the hunt counts a What's this? find;
  - one word for two concepts.
- `tests/test_ar.py` was updated: concepts cover each COCO class once; every concept has a word in
  every language; course words win; people are labelled generically.
- Full suite: 626 passed. Mobile: 174 jest tests and `tsc` clean. `sac_check` with CLIP loaded: 105
  native files, all signed.
- Still open: the phone test of TC-AR-07..09 and NFR-PERF-04 on mains power.

## References

- Radford, A. et al. (2021). Learning Transferable Visual Models From Natural Language
  Supervision. ICML. (CLIP; MIT-licensed code and weights.)
- Ibrahim, A. et al. (2018). ARbis Pictus. IEEE TVCG 24(11), 2867–2874.
- ADR-006, ADR-008, ADR-011, ADR-016.
