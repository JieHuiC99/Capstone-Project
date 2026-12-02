# Week 9 (23–29 Nov 2026): camera-based AR

Factual record of work, decisions and problems. Recorded 23 Nov 2026.

## Work done

### Decisions recorded
- **Scope:** camera AR (FR-AR-01..03, NFR-PRIV-02, NFR-PERF-04) was added as Could requirements at
  the developer's request.
  - The proposal does not mention AR or the camera, so the supervisor is asked to approve it in
    requirements Q16 (scope and camera ethics). Requirements are now DRAFT v0.13.
- **ADR-016:** object detection runs as WebAssembly (onnxruntime-web 1.31.1, jpeg-js 0.4.4) in a
  localhost Node service, `services/vision`. The model is YOLOX-Nano at 416 with 4 threads.
- **Developer's decisions (23 Nov):**
  - The hunt has a Skip that records no review.
  - "Found" counts only if the server saw the object in the last 30 s.
  - Say it is offered for Japanese and Mandarin only.
  - The COCO person class is never mapped.
  - The developer asked for Phases 3 and 4 to be completed without stopping at each gate.
- **New dependencies:**
  - `expo-camera` ~58.0.14 (MIT, in Expo Go);
  - `onnxruntime-web` 1.31.1 (MIT);
  - `jpeg-js` 0.4.4 (BSD-3-Clause).
  - Ultralytics YOLO was rejected (AGPL-3.0). RT-DETR was rejected (no ready ONNX export; an export
    needs torch, which SAC blocks).

### Built
- **`services/vision`:**
  - `GET /health`, and `POST /detect` (JPEG ≤ 500 KB in, COCO-80 boxes out);
  - EXIF orientation is applied;
  - listens on 127.0.0.1:8003 only;
  - 16 Node tests that need no model;
  - CI job "Vision service", which also fails if a native `.node` file is installed;
  - `fetch-model` checks a pinned size and SHA-256 for each model.
    - SSD hashes match the ONNX Model Zoo LFS values.
    - YOLOX has no published digest, so its hash was fixed at the first download.
- **Detector spike** (`eval/vision_spike.mjs` → `eval/results/ar_detector_spike.csv`): 4 models,
  320/416 input, 1 and 4 threads, 50 runs each, with ASR and qwen2.5:1.5b loaded.
- **ASR service:** `/transcribe?language=ja|zh`, with each recogniser loaded on first use.
  - Django passes the pack's `asr_language` where offered.
  - This closes L-27 for Mandarin only.
- **Django `ar` app:**
  - `POST /api/ar/detect/`, `POST /api/ar/cards/`, `GET /api/ar/hunt/`,
    `POST /api/ar/hunt/<id>/result/` and `POST /api/ar/say/<item_id>/`;
  - `VISION_AR_ENABLED` (off by default); frame cap 500 KB checked before parsing; per-user limit
    90 frames/min;
  - `ReviewLog.source` (`review` / `ar`); voice-attempt kind `ar`;
  - `ar_frames` (timings and device model only);
  - `ar_objects.json` per pack, mapping 30 / 13 / 13 / 16 classes (ja / ko / zh / en);
  - `sac_check` now checks every local service process.
- **Mobile:**
  - Learn → Look & label (shown only when `features.ar` is on);
  - camera permission states (ask, denied with Open settings, feature off);
  - a capture loop at about 1 fps, one request in flight, paused when unfocused, recording or
    speaking; each snapshot is deleted after upload;
  - box-to-preview cover mapping;
  - hunt state machine with Lotl lines; Say it with the existing recorder.
  - `scripts/demo.ps1` starts the vision service (`-NoAR`, `-Only vision`) and warns when the laptop
    is on battery.
- **Evaluation:** `eval/ar_latency.py` gives p50/p90 of decode, infer, server, phone total and
  estimated upload from `ar_frames`.
- **Documents:**
  - traceability and test cases TC-AR-01..06, TC-PRIV-04;
  - limitations L-40..L-45, with L-27 now partly mitigated;
  - UAT information sheet and consent item 9 (optional camera AR), plus a camera note on the in-app
    consent screen;
  - cost inventory; README.

## Measurements (23 Nov 2026)
- **Spike** (mains power, ASR and Qwen loaded): YOLOX-Nano 416, 4 threads.
  - Inference p50 38 ms / p90 57 ms; load 435 ms; process RSS 251 MB.
  - System memory in use during the runs: 6.7–7.3 of 7.71 GB.
- **SSD-MobileNetV1-int8** at 416 with 4 threads: inference p50 72 ms, load about 18 s.
- **Battery power:** the same YOLOX-Nano configuration gave p50 306 ms, and JPEG decode rose from about
  40 to 85–260 ms, with the CPU otherwise idle (BatteryStatus 1, 92%).
- **Live round trip:** a JPEG through Django to the running vision service returned 200 (opt-in test
  `test_FR_AR_01_live_round_trip_through_the_vision_service`).
- **`sac_check`:** 106 native files, all signed, with both services running. Port 8003 is bound to
  127.0.0.1 only.
- **Tests:**
  - backend 605 passed, 3 skipped (2 PostgreSQL-only, 1 opt-in live test);
  - ASR service 12; vision service 16;
  - mobile: the 19 new tests pass, and the earlier full run had 163 passing;
  - `tsc --noEmit` clean.

## Problems
- **Battery power:** detection speed depends heavily on the laptop's power source, so demos and the
  NFR-PERF-04 measurement need mains power.
- **expo-doctor:** reports 16 Expo patch updates. They were outstanding before this work, and
  expo-camera is not among them.
- **`npx expo lint`:** installs ESLint and a config on first use, because the project has no ESLint
  installed. It was undone; lint has not run.
- **The local SQLite database** has not been migrated yet, so `eval/ar_latency.py` stops at the
  missing `ar_frames` table. `scripts/demo.ps1 -Prepare` runs the migrations.
- **Accuracy:** the accuracy smoke test on the developer's own photos and the phone tests
  (TC-AR-01..06, TC-PRIV-04) have not been run yet.

## Camera AR v2 (23 Nov 2026, after the first phone test)
- **Phone test result:** only a computer was tagged.
  - The detector knows 80 COCO classes and few had a word.
  - A Korean word appeared without a clear box.
  - Tapping saved at once.
  - The developer asked for more words, the English term, clearer boxes, a word sheet with an
    explicit Save, and asked whether people should be labelled.
- **Developer's decisions:**
  - "What's this?" with CLIP;
  - an "Around me" word list per language;
  - people labelled generically (person), never identified.
  - ADR-017 was accepted by the developer.
- **Spike** (`eval/results/ar_clip_spike.csv`, battery, ASR and Qwen loaded):
  - CLIP ViT-B/32 at 4 threads: p50 253–314 ms, process RSS 355–427 MB;
  - top-1 8/10 and top-3 10/10 on the developer's 10 photos (labels from the developer's own
    descriptions).
- **Built:**
  - `/identify` in services/vision (lazy CLIP load), a pure-JS CLIP tokenizer and `build-concepts`;
  - 151 concepts with a word in 4 languages (course word first, otherwise "Around me" items, new
    kind `object`, kept out of the new-card queue and coverage);
  - `POST /api/ar/identify/`, generic people labels, English terms, tag threshold 0.4;
  - the app's word sheet, centre target, tap-to-identify, and halo boxes with labels on the box edge.
- **Measured:**
  - backend 626 passed (3 skipped); vision service 28 tests; mobile 174 jest tests; `tsc` clean;
  - live identify through Django: first call 7.6 s (CLIP loading), then about 0.5 s;
  - `sac_check`: 105 native files, all signed.
- **Problems:**
  - A closed earbuds case is ranked "eraser" (L-46).
  - Memory reached 7.71 of 7.71 GB with everything running (L-48).
  - The removal of the old `ar_objects.json` files landed in the vision-service commit (dd5c7dd)
    instead of the backend commit.

## RAM diet, Workstream R (23 Nov 2026)

- **Phase 0, measured** with the new read-only `scripts/ram-report.ps1`. It writes per-group
  aggregates (process count, working set, private bytes, OS free) to
  `eval/results/ram_profile.csv`.
  - Before the checklist, free RAM was about the same with the project stopped (805 MB) as with
    the demo running (844 MB): other apps already filled the 7.9 GB, and Windows compressed
    idle memory (1.0–1.6 GB). Browser, background apps and the Claude app each reserved
    2.8–4.0 GB.
  - With browsers and background apps quit, free RAM was 1,840 MB at idle and 952 MB with the
    demo running. A spoken turn took 3.8 s (ASR) + 2.9 s (Ollama), against 6.9 s + 4.0 s
    before.
  - Private memory per component (demo, checklist): Ollama 1,351 MB, Metro 672 MB, ASR 580 MB,
    vision 192 MB (2.0 GB once CLIP is loaded), Django 50 MB, relay 26 MB.
  - CLIP's first load took free RAM down to 18 MB (L-48 corrected).
  - A real chat prompt is 230 tokens, but Ollama 0.40.17 loads a 4,096-token context.
- **Probe:**
  - Releasing an onnxruntime-web CLIP session in the same process went from 1,301 MB to
    700 MB.
  - Loading it in a worker thread and terminating the worker went from 1,681 MB to 58 MB.
- **Built (Phase 1, item 1):**
  - services/vision loads YOLOX and CLIP on first use, each in its own worker thread
    (`lazy.mjs`, `model-worker.mjs`), and ends the worker after `VISION_IDLE_MIN` idle minutes
    (default 5). `/health` reports which models are loaded.
  - 10 new tests, named NFR_RES_01, use a fake clock and need no model.
- **Measured** (1-minute timeout, battery):
  - The service starts at 27 MB.
  - The first `/detect` takes 0.9 s (237 MB); later ones take 0.1 s.
  - The first `/identify` takes 2.3 s (2,007 MB).
  - After 75 s idle the service is back to 63 MB. A reload took 0.9 s for `/detect` and 1.9 s
    for `/identify`.
- **Problems:**
  - Two workers each hold their own WebAssembly heap. With CLIP loaded the peak is about
    140 MB higher than before (2,007 against 1,865 MB).
  - The ADR (proposed number 018, since 017 is taken) and the NFR-RES-01 requirement are not
    written yet; they come at the Phase 2 gate.

### Workstream R, rest of Phase 1 and Phase 2 (23 Nov 2026)

- **ASR (services/asr).** Whisper now loads on the first `/transcribe` in a worker thread and
  ends after `ASR_IDLE_MIN` idle minutes (default 5).
  - One recogniser serves ja and zh through sherpa-onnx `setConfig`. A switch takes about 1 ms;
    a second recogniser had cost 1.5 s and about 120 MB.
  - Measured (1-minute timeout, battery): start 28 MB, loaded 604–620 MB with ja and zh, idle
    32 MB.
  - Cold first turn 8.6 s and reload 5.9 s, against 3.5–4.6 s warm (L-49).
  - The lazy-loading and worker code moved to `services/shared/` and is used by both services.
- **Ollama.** Django sends `num_ctx` = `DIALOGUE_NUM_CTX` (2048) on every request.
  - `demo.ps1` warms up with the same context and a 30 min keep-alive.
  - When Ollama is not already running, `demo.ps1` starts it with `NUM_PARALLEL=1`,
    `MAX_LOADED_MODELS=1`, flash attention and q8_0 KV, for that process only.
  - `eval/ollama_options.py` was run on a separate test server on port 11435, so the normal
    Ollama was untouched (10 turns each):

    | Config | Runner | Warm p50 | Language filter |
    |---|---|---|---|
    | ctx 4096, defaults | 1,225 MB | 598 ms | 10/10 |
    | ctx 2048 | 1,167 MB | 656 ms | 10/10 |
    | ctx 2048 + flash attention + q8_0 KV | 1,143 MB | 656 ms | 10/10 |

  - With the demo running, the 2048 context gave p50 633 / p90 855 ms.
- **`demo.ps1`:**
  - `-Profile core|ar|live|world`, with `live` falling back to core until Workstream B exists;
  - `-Only ollama`;
  - a free-RAM pre-flight with the profile's expected peak and a list of heavy apps still
    running.

  It was tested with `-Profile core -Prepare` and a full start. `docs/demo/checklist.md` was
  added.
- **Phase 2, before and after.** Project private memory in MB, from `ram_profile.csv`. "Before"
  is the checklist rows; "after" is the new code, run with Chrome and Spotify open and the
  Ollama tray app, so its settings were not applied:

  | Moment | Before | After |
  |---|---|---|
  | Demo started | 2,871 | 2,091 |
  | After a spoken turn | 2,878 | 2,724 |
  | After AR detect + What's this? | 4,551 | 4,001 |
  | 80 s after the last ASR/AR request (1-minute timeouts) | stays at 4,551 | 2,200 |

- **Docs:** ADR-018 (Proposed); requirements v0.15 with NFR-RES-01 (Should); traceability;
  TC-RES-01; L-17 marked Mitigated; L-49 added (cold start after idle); README. The cost
  inventory is unchanged: no new package or service.
- **Problems:**
  - In the Phase 2 run the chat driver did not send `num_ctx`, so Ollama reloaded and took
    11 s. That is the reload the fixed context avoids, since Django now always sends 2048.
  - The 1 GB headroom target for `core` still needs one run with the checklist applied and the
    phone (TC-RES-01).

## Curriculum-constrained replies, Workstream C Phase 1 (23 Nov 2026)

### Decisions recorded
- **Scope:** FR-CHAT-06, FR-CHAT-07, FR-CHAT-08 and NFR-EVAL-03 were added as Should
  requirements, requested by the supervisor ("an AI trained on the certificate").
  Requirements are now DRAFT v0.16. ADR-019 is Proposed.
- **Developer's decisions on the Phase 0 plan (23 Nov):**
  - The free Colab/Kaggle GPU counts as a one-off training step, not a runtime dependency.
  - `LEVEL_ON_FAIL` defaults to `fallback`.
  - HSK lists follow HSK 3.0 (2026 syllabus).
  - English targets Cambridge A2 Key, not IELTS.
  - The fine-tune covers JLPT only in this workstream.
- **Sources** (licences in `backend/content/<code>/curriculum/SOURCES.md`):
  - elzup/jlpt-word-list for N4 and N3–N1 (MIT; data CC BY);
  - complete-hsk-vocabulary, `newest-*` levels (MIT; words and pinyin only, because the
    meanings are CC-CEDICT, CC BY-SA);
  - CEFR-J Wordlist 1.5 (free with citation; terms read on cefr-j.org).
  - tanos.co.uk was still unreachable.
  - Korean gets no inventory: no list with a confirmed reusable licence.

### Built
- `scripts/build_curriculum.py` builds `<level>.json` and `beyond.json`.
- Hand-written `rules.json` and `scenarios.json`:
  - 52 Japanese grammar detectors over janome tokens, with levels from the Wikibooks JLPT
    grammar lists;
  - allow-listed set phrases;
  - retry notes and fallback lines.
- `dialogue/level.py` and `core/languages/curriculum.py`:
  - `generate_reply()` now runs the language filter (still one retry), then the level check
    (up to 2 retries naming the words), then a fallback line or glosses.
  - Each partner message stores `level`, `level_check`, `out_of_level` and `level_retries`.
- The Mandarin fallback line changed to 对不起，我不知道你说什么。 because 再说一遍 is above HSK 1.

### Measurements
- Checker cost: about 7 MB of private memory once the three inventories are loaded, and
  1.5 ms per Japanese reply (mean of 50).
- Tests: 46 new; full suite 673 passed, 4 skipped.

### Problems
- The community N5 list lacks or files high some first-lesson words: こんにちは, すみません
  and ありがとう at N3, 日本 at N3, いらっしゃいませ at N4. They are allow-listed by name
  (L-50).
- Every authored café line used shop words above N5 (かしこまりました, 注文, カード). These
  are declared per scenario in `scenarios.json`, and a test fails on any undeclared word.
- No live run with the real model: only 0.80 GB of RAM was free (ADR-018). This moves to
  NFR-EVAL-03.

## Curriculum-constrained replies, Workstream C Phase 2 (23 Nov 2026)

### Built
- **Pipeline for the JLPT fine-tune (FR-CHAT-08):**
  - `training/topics.json`: 40 topics split by topic, 28/6/6, with 6 held-out test topics.
  - `training/lotl_training.py`: teacher prompts and a defensive parser, standard library
    only.
  - `training/build_dataset.py`: `words`, `build` and `review`. It filters with the app's own
    language filter, level checker and grammar-JSON parser, cuts conversations at rejected
    lines, caps repeated replies, mixes in 15% grammar-check examples, writes
    `eval/data/level_prompts.jsonl` from the test topics, and draws a 50-row review sample.
  - `training/jlpt_lora.ipynb`:
    - Part A: vLLM 0.33.0 serving Qwen2.5-14B-Instruct-AWQ (pinned revision), with prefix
      caching and a resumable `raw.jsonl`.
    - Part B: Unsloth 2026.11.3, a 16-bit LoRA (r = 16) on Qwen2.5-1.5B-Instruct (pinned
      revision), training on responses only, then GGUF Q4_K_M plus `run_info.json` with
      loss, versions, GPU and SHA-256.
  - `training/Modelfile`: the base model's Ollama chat template without tool calls, and
    `<|im_end|>` stops.
  - `training/DATA_CARD.md`.
- `dialogue.level.level_tag()`: the `<level=N5>` tag the tuned model is trained with.
- Cost inventory: a new "One-off training" section (Colab or Kaggle free GPU, usage-capped,
  one-off; teacher and tools with their licences).

### Measurements
- 1,668 generation jobs: 1,600 conversations and 68 grammar batches. The longest prompt is
  5,405 characters.
- Word lists: N5 709 and N4 661 distinct written forms.
- Tests: 8 new (`test_FR_CHAT_08_*`).

### Problems and open points
- The notebook has not been run: it needs the developer's own Colab or Kaggle session and
  there is no GPU here. Only syntax, lint and the GPU-free parts are verified.
- The library APIs (vLLM `LLM.chat`, Unsloth `save_pretrained_gguf`, TRL `SFTConfig`)
  change between versions. The versions are pinned, and the notebook accepts either name of
  TRL's length setting. Any other error goes back to the developer to fix in this session.

## Curriculum-constrained replies, Workstream C Phase 3 (23 Nov 2026)

### Built
- **Model choice per language (FR-CHAT-08):**
  - `DIALOGUE_MODELS` (default `ja=lotl-jlpt`) and `dialogue.llm.model_for()` pick the tuned
    model only when Ollama lists it. The list comes from `/api/tags` and is cached for 60 s.
  - `dialogue.llm.chat()` is now the one call path for chat, the grammar check and the
    roleplay classifier, so a language never loads two models.
  - The tuned model gets the `<level=…>` tag in its system prompt.
  - A 404 for a missing tuned model falls back to the base model within the same request.
- `OllamaClient.installed()`, `ModelNotFound`; the fake client records the model asked for.
- `demo.ps1` warms `lotl-jlpt` when it is installed, otherwise `qwen2.5:1.5b`. The script
  already kept only one model loaded (Workstream R).
- `eval/grammar_eval.py` and `dialogue_check` report the model that will answer.
- Docs: ADR-019 (model selection), traceability, TC-CHAT-07, L-54, README.

### Measurements
- Tests: 10 new (`tests/test_model_selection.py`); full suite 691 passed, 4 skipped.

### Problems and open points
- The tuned model does not exist yet, so the grammar check with `lotl-jlpt` (L-54) and its
  RAM and latency are not measured. They wait for the notebook run.
- `ruff format --check ../eval` reports 6 older eval scripts that this change did not touch.
  CI formats only `backend/`.

## Curriculum-constrained replies, Workstream C Phase 4 (23 Nov 2026)

### Built
- **`eval/level_ablation.py` (NFR-EVAL-03):**
  - `run` covers the four conditions (base_prompt, base_checker, tuned, tuned_checker), one
    condition at a time so each model loads once. Raw replies go to `eval/results/raw/`, and
    `level_ablation.csv` and `level_ablation_pairs.csv` are written.
  - `audit` and `audit-score` build a blind checker audit: 100 replies from the no-checker
    conditions, half flagged by the checker, with the verdict in a separate key file. They
    give precision, recall and Cohen's kappa at reply level, plus word-level precision and
    recall.
  - `ab` and `ab-score` build a blind A/B: 30 pairs, randomised sides, preference share with
    a Wilson CI and an exact sign test.
- `eval/data/level_prompts_pilot.jsonl`: 20 pilot prompts (the existing Ollama test turns,
  at N5 and N4). These are for trial runs only, not the held-out set.
- Docs: eval README, traceability, ADR-019 (verification), L-55 (rater bias and the audit
  sampling).

### Measurements
- Tests: 8 new; full suite 699 passed, 4 skipped.

### Problems and open points
- **No results yet.**
  - The held-out prompts (`eval/data/level_prompts.jsonl`) and `lotl-jlpt` come from the
    notebook run.
  - A pilot on the base model was skipped because only 0.85 GB of RAM was free (ADR-018).
- Who rates the audit and the A/B is still open: a Japanese speaker, or the developer (L-55).

## Live rooms, Workstream B Phases 0–1 (23–25 Nov 2026)

### Decisions recorded
- **Phase 0 plan approved (23 Nov):** the developer added a third transport option, long-polling
  on the existing Django, to the spike.
- **ADR-020 (Proposed):** live rooms use a localhost Node service with `ws` 8.x. Django stays the
  authority for membership, sequence numbers and storage. Long-polling is the documented fallback.
  Option (a), Django Channels, was not spiked.

### Built
- `scripts/api-relay.mjs` forwards WebSocket upgrades on `/live/ws` to an optional realtime port
  (Node built-ins only). Other paths, and a relay with no realtime port, are refused. Plain HTTP is
  unchanged.
- `scripts/test/api-relay.test.mjs`: 6 tests, plus a CI job `relay`.

### Measurements
- `eval/results/live_transport_spike.csv`: 50 round trips per run, plus a reconnect test.
  - Phone (web browser) ↔ laptop over the home Wi-Fi, one-way p50/p90:
    - Node `ws`: 7.6 / 45.9 ms;
    - long-poll: 45.2 / 59.1 ms.
  - Expo Go (temporary, uncommitted test screen) ↔ laptop, one-way p50/p90:
    - Node `ws`: 9.8 / 69.8 ms;
    - long-poll: 38.3 / 72.1 ms.
  - Reconnect after a 1.5 s drop: 30/30 delivered, no duplicates, for both transports on every path.
  - Private memory: spike `ws` service 27.4 MB; relay 47.2 MB during the runs.

### Problems and open points
- Phase 1 ran in the phone's web browser first, then in Expo Go through a temporary test screen that
  was removed afterwards. The NFR-PERF-05 study (Phase 4) uses the real live-room screens.
- In Expo Go, Metro ran out of memory (2 GB heap) the first time, because the browser pane had
  opened Metro's web page and kept rebuilding the web version. Restarted with a 3 GB limit and no
  web page open.
- The test screen joined with `after=0` and replayed the room's whole history. The real client joins
  from the current sequence number (ADR-020).
- The spike did not save messages to the database. Saving to Supabase adds one round trip, which
  is measured in Phase 2.
- The phone could not open the page on the first two tries: the test servers had stopped, and the
  laptop had moved to another Wi-Fi network with a new address. The QR code worked once both were
  fixed. No firewall setting was changed.

## Live rooms, Workstream B Phase 2: backend and realtime service (25 Nov 2026)

### Decisions recorded
- Phase 2 plan approved with four defaults:
  1. a third person gets 409 `room_full`, and a wrong or expired code gets 404;
  2. model grammar suggestions are off in rooms (`LIVE_GRAMMAR_LLM`), rules only;
  3. live rooms rate no cards (the `live` review source is reserved);
  4. hints are authored, with no model call.
- ADR-020 moved to Accepted (developer); supervisor question Q17 added. Requirements v0.17:
  FR-LIVE-01..04, NFR-PERF-05 and NFR-PRIV-03 (Should, requested by the supervisor).
- Messages differ per viewer (feedback is for the author only), so Django's answer to a send
  carries a `partner` view that the realtime service forwards. Gaps are pulled with the member's
  own token (ADR-020 decision 6).

### Built
- Django app `live`:
  - tables `live_rooms`, `live_members`, `live_messages`, `live_summaries`;
  - endpoints under `/api/live/` for topics, create, join, consent, state, messages, voice, hint,
    end, summary, accept and tutor panel;
  - `purge_live` command; flag `LIVE_ROOMS_ENABLED`, reported by `/api/features/`.
- Migrations: `voice_attempts.kind` gains `live`; `review_logs.source` gains `live` and `world`
  (Workstream D needs `world`).
- Authored topic cards: `content/ja/live_topics.json` and `content/zh/live_topics.json`, 6 topics
  per level with 3 hints each.
- "Delete voice data" also blanks push-to-talk messages in rooms. The tutor summary was moved into
  `tutoring.views.shared_summary`, so the live tutor panel uses the same scope checks.
- `services/realtime`, using `ws` 8.22.2 (pure JS, installed with `--ignore-scripts`):
  - token check in JavaScript with Node's built-in crypto;
  - shared token vectors `backend/tests/data/jwt_vectors.json`, checked by both pytest and
    `node --test`;
  - CI job `realtime-service`.
- `demo.ps1`: new part `-Only realtime` (port 8004). The `live` profile, and a run with no
  profile, start it when it is installed, pass its port to the relay and switch live rooms on.

### Measurements
- Tests: backend 745 passed, 5 skipped (Postgres-only tests run in CI); `tests/test_live.py`
  29; `tests/test_jwt_vectors.py` 18; `services/realtime` 30/30; ruff clean.
- Laptop end-to-end check, with real Django (local SQLite, test-only HS256 secret), the realtime
  service and the relay:
  - 50/50 messages delivered, 0 duplicates, one-way p50 38.7 ms, p90 42.9 ms;
  - the reconnect replayed exactly seq 51–55;
  - feedback reached the author only, and a push-to-talk turn reached the partner.
  - This is not the NFR-PERF-05 measurement, which needs Supabase, the phone and the web build.
- Database queries on the delivery path:
  - before tuning: a send 11 and the partner's fetch 5;
  - after tuning: a send 7, with no partner fetch.
- Private memory during the run: realtime service 33 MB, relay 28 MB.

### Problems and open points
- The first end-to-end run lost 3 of 50 messages to "database is locked". This was SQLite's
  read-to-write lock upgrade in the throwaway database, not a Postgres issue. The throwaway
  settings were switched to `IMMEDIATE` transactions, and the client resends with the same id
  (idempotent).
- The concurrent-send test needs PostgreSQL row locks, so it runs only in CI (L-60).
- Latency against Supabase is still unmeasured (L-56).
- App screens, QR scanning, push-to-talk UI, typing display, device TTS and the web build are
  Phase 3.

## Live rooms, Workstream B Phase 3: app screens and the laptop page (26–27 Nov 2026)

### Decisions recorded
- Phase 3 plan approved with four defaults:
  1. QR codes drawn with `qrcode-generator` 2.0.4 (MIT, pure JS) and react-native-svg;
  2. the laptop page is served by a small Node script on 127.0.0.1:8085;
  3. push-to-talk on the laptop only if the browser microphone works (L-63);
  4. messages and typing over the WebSocket, everything else over HTTP.
- 27 Nov: no separate supervisor sign-off (requirements v0.18 baseline); testing on Android only.

### Built
- Screens `live/index` (start or join, QR scanner on the phone), `live/[id]` (waiting room with
  code and QR, consent card, conversation) and `live/summary/[id]`; "Talk live" on Learn when
  `live_rooms` is on; "Live session" on the tutor dashboard.
- `lib/live-room.ts` (ordering, duplicates, outbox, codes, hint timing) and `lib/live-socket.ts`
  (token in the first frame, reconnect with backoff and `after=<last seq>`).
- `scripts/serve-web.mjs` maps routes to Expo's static export files, including `(tabs)` groups and
  `[id]` routes; `demo.ps1 -Profile live` rebuilds the export when the app changed, starts the
  page, adds its origin to CORS for the API window and opens one browser window.

### Measurements
- jest 188/188 (14 new); `npx tsc --noEmit` clean; `scripts/test/serve-web.test.mjs` 3/3.
- The web export built (exit 0) with the live routes. In the browser pane the page loaded from
  127.0.0.1:8085, `/api/health/` answered through the relay, and the realtime service refused a
  fake token with close code 4001.

### Problems and open points
- Free RAM was 0.6 GB during the build (other programs); the export still completed.
- Signing in on the laptop page sends the password to Supabase, so the developer signs in; the
  hands-on test (TC-LIVE-01..06) with the laptop page and the Android phone is still to run.

## Live rooms, Workstream B Phase 4: latency study tooling (27 Nov 2026)

### Decisions recorded
- Phase 4 plan approved: round trips timed on one device (the clocks are not shared), as in the
  Phase 1 spike; voice to the partner = end of recording to text back + the message one-way p50
  of the same session, reported as an estimate.

### Built
- Measure mode in the live room (`?measure=1` or a long press on the topic card): the device that
  taps Measure sends 5 warm-up and 50 numbered pings, 1.5 s apart; the partner, also in measure
  mode, answers each live ping automatically (never pings replayed from history).
- Table `live_latency_runs` (timings, counts, path label and device only) and
  `POST /api/live/rooms/<id>/latency/` (members only).
- Push-to-talk turns report `client_total_ms` with the existing voice-attempt endpoint.
- `eval/live_latency.py` writes `eval/results/live_latency.csv` (n, p50, p90, max, losses, the
  database used).

### Measurements
- pytest 747 passed, 5 skipped; jest 195/195; tsc clean. The script runs and finds no data yet.

### Problems and open points
- The run needs the developer signed in on the laptop page and on the Android phone (TC-LIVE-07).
- `backend/.env` points at the local SQLite demo database, so a run now measures SQLite, not
  Supabase (L-56); the CSV records which.

## Live rooms: first hands-on test and changes (3 Dec 2026)

### Hands-on test (developer, laptop page and Android phone in Expo Go)
- Text chat between the laptop page and the phone worked; push-to-talk worked on the phone.
- The browser pane inside the development tool blocks the microphone; a normal browser (Chrome or
  Edge) at the same address can use it.
- Found and fixed:
  - the laptop page called the API on its own port after a same-origin tunnel build (ADR-022);
    served through the relay at 127.0.0.1:8000 instead;
  - push-to-talk on the web crashed reading the phone model (`Platform.constants` is undefined in
    a browser); fixed in 59acb19;
  - the test room was Korean, so speech was recognised with the Japanese model (the ASR service
    covers ja and zh only, L-27), and the summary offered no words, because Korean words keep
    their endings and did not match the word list.

### Decisions recorded (developer, 3 Dec)
- Push-to-talk stays, as speaking practice: the speaker now sees what was recognised and chooses
  Send or Try again, so misheard text never reaches the partner. No microphone in rooms whose
  language the ASR cannot recognise.
- The end summary lists every word from the chat (both sides), marks words already in the deck,
  and adds any ticked word as a card; it no longer says no new words were learnt.

### Built and measured
- `POST .../voice/` now only recognises; `POST .../voice/send/` sends that attempt once
  (`live_messages.voice_attempt`, migration 0003). Commit 4e0c1ab.
- pytest 769 passed, 5 skipped; jest 224/224; tsc clean.
