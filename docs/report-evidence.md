# Report evidence pack

A map from the project's objectives and requirements to the evidence that supports them, the
results available so far, and the deviations from the CP1 proposal. It is a **source for writing
the report**, not report text. Every number here comes from a file in the repository, named
alongside it. Status as of 7 Dec 2026 (sections 1, 2, 4 refreshed; section 3 holds the results measured so far; the full rewrite against the CP2 report template is still to do).

Legend: ✅ evidence exists · 🟡 partly (laptop or synthetic only) · ⏳ waiting on developer, phone or UAT

## 1. Objectives → evidence

| Objective | What shows it is met | Status |
|---|---|---|
| O2 Build the app (modules 1–6) | All agreed FRs implemented (requirements v0.23); 880 backend tests and 323 app tests named after requirement IDs; CI on every push (`.github/workflows/ci.yml`); [traceability.md](traceability.md) | ✅ (device tests ⏳) |
| O3 Evaluate usability | SUS via `eval/sus_summary.py`, UAT pack in [uat/](uat/) | ⏳ UAT |
| O3 Evaluate ASR accuracy (CER) | `eval/asr_cer.py` (same decode + ASR path as the app; kana CER as in `backend/voice/kana.py`) | 🟡 synthetic only; ⏳ recordings |
| O3 Evaluate latency | `eval/voice_latency.py` (per stage, p50/p90, from `voice_attempts`); `eval/api_latency.py` | 🟡 laptop only; ⏳ phone |
| O3 Evaluate FSRS retention | `eval/fsrs_retention.py` (retention + Wilson CI + calibration bins) | ⏳ review history |

## 2. Requirement → verification method

V&V is measured against the agreed baseline ([requirements.md](requirements.md)). The full per-row
status and evidence are in [traceability.md](traceability.md); this table summarises the *method*
per group.

| Group | Automated verification | Manual / empirical verification |
|---|---|---|
| Auth & profile (FR-AUTH-01..04) | `test_FR_AUTH_*`, `test_NFR_SEC_01_*` | TC-AUTH-01..05, TC-PROF-01/02 |
| FSRS (FR-FSRS-01..05) | Stored card state compared with py-fsrs `review_card` output; idempotent offline sync; jest tests for the offline queue and reminder timing | TC-FSRS-01..05; `fsrs_retention.py` |
| Chatbot (FR-CHAT-01..04) | `test_FR_CHAT_*` (42 grammar-rule tests incl. negative cases) | TC-CHAT-01..05; `grammar_eval.py` |
| Voice (FR-VOICE-01..04) | `test_FR_VOICE_*` with fake engines; live checks with real models | TC-VOICE-01..04; `asr_cer.py`, `voice_latency.py` |
| Roleplay (FR-RP-01/02) | One test per authored transition (both scripts) | TC-RP-01/02 |
| Certification (FR-CERT-01/02) | Scoring, answer-key secrecy, input bounds | TC-CERT-01/02; `cert_similarity.py` |
| Dashboard (FR-DASH-01/02) | Figures equal an independent recomputation from the review logs | TC-DASH-01 |
| Privacy (FR-PRIV-01, NFR-PRIV-01) | Account deletion removes all rows; old token → 401; uploads not stored; reply audio purged | TC-PRIV-01/02 |
| Content (FR-CONT-01..04) | Provenance on every item; N4 and example seeding idempotent; letter cards never show a sentence | TC-KANA-01..03, TC-CONT-04 |
| Languages (FR-LANG-01..04) | Per-language packs: tokens, level checks, readings, romanization | TC-LANG-01..04, TC-VOICE-06 |
| Level control (FR-CHAT-06..08) | Word-by-word checker against JLPT / HSK 3.0 / CEFR-J lists, retry and fallback (stubbed model) | TC-CHAT-06/10; `level_compliance.py`, `level_ablation.py`; [level-control.md](level-control.md) |
| Camera AR, live rooms, tutors (FR-AR, FR-LIVE, FR-TUTOR-01/02) | Engine, rate-limit, consent and isolation tests | TC-AR-*, TC-LIVE-*, TC-PRIV-04 |
| Security (NFR-SEC-01..03) | Forged, expired, wrong-audience and wrong-issuer tokens → 401; cross-user → 404 on every resource; RLS check (PostgreSQL, CI) | `security_scan.py` (0 findings, 39 commits + bundle); TC-SEC-01..03 |

## 3. Results available now (laptop: i5-1240P, 7.7 GB RAM, no NVIDIA GPU)

### 3.1 Inference feasibility (spike, 28 Oct). Source: `eval/results/spike_*.csv`

| Stage | Candidate | Median | Other |
|---|---|---|---|
| ASR | Whisper tiny / **base** / small (Transformers, CPU) | 0.88 / **1.59** / 4.66 s | kana CER 0.20 / 0.056 / 0.00 (synthetic speech, n = 5) |
| Dialogue | **Qwen2.5-1.5B (Ollama Q4_K_M)** / 3B / 0.5B (Transformers fp32) | **1.52** / 1.95 / 6.26 s | p90 2.30 / 2.70 / 11.31 s |
| TTS | **Piper ja_JP medium** / XTTS-v2 | **0.25–0.80** s / 22.3–31.4 s | RTF 0.08–0.15 / 3.5–9.0 |

### 3.2 Audio format (spike, 8 Nov). Source: `eval/results/spike_audio.csv`

| Measure | Result |
|---|---|
| AAC (m4a) → 16 kHz decode | 55–73 ms per 2.0–2.5 s clip |
| Whisper base kana CER, WAV vs AAC | Identical on all 5 clips (mean 0.056) |
| Memory with all models loaded | Backend 934 MB; system 7.4 of 7.7 GB |

### 3.3 Live end-to-end on the laptop (8 Nov; not yet on a phone). Source: sprint note week06

| Flow | Result |
|---|---|
| Text chat turn (warm) | 1.0–1.3 s total (model 0.7–1.2 s) |
| Speaking practice (m4a upload, warm) | 0.77–0.87 s |
| Spoken chat turn (warm) | 2.1–3.2 s (decode 0.06, ASR 0.7–1.0, dialogue 0.8–1.0, TTS 0.25–1.0) |
| First spoken turn, cold | 13 s → background warm-up added (L-19) |

### 3.4 Grammar feedback (development set only). Source: `eval/results/grammar_detection_*.csv`

| Method | Detected | Exact fix | False alarms |
|---|---|---|---|
| Rules | 8/10 | 8 | 0/10 |
| LLM only, Qwen2.5-1.5B | 1/10 | 0 | 0/10 |
| LLM only, Qwen2.5-3B | 2/10 | 1 | 0/10 |
| Hybrid (1.5B) | 9/10 | 8 | 0/10 |

The rule categories were derived from these sentences. **Report only the held-out set as the
result**; this table belongs in the method discussion. Held-out set ⏳.

### 3.5 Free-text similarity (probe set, 8 Nov). Source: `eval/results/cert_similarity_probe.csv`

Examples to cite:
- correct answer written all in kana: BERT 0.30–0.51 vs hybrid 1.00;
- negation: kana 0.88 vs hybrid 0.72;
- tense error: hybrid 0.88;
- valid paraphrase: hybrid 0.69.

Correlation with human judgement ⏳ (`cert_similarity.py` once labels exist).

### 3.6 Security. Source: `eval/results/security_scan.csv`

0 secret findings across 39 commits, `mobile/.env` and the exported Android bundle.

### 3.7 Still to collect (each with the script that produces it)

| Result | Script | Needs |
|---|---|---|
| Voice round trip p50/p90 per stage on a phone (n ≥ 30) | `voice_latency.py --kind conversation` | M1 + phone sessions |
| API p95 (profile, queue, rating) | `api_latency.py` | M1 + test account |
| CER on learner speech, by proficiency | `asr_cer.py` | M3 recordings / UAT |
| Grammar detection on the held-out set | `grammar_eval.py` | M3 held-out sentences |
| Similarity vs human judgement (Spearman ρ) | `cert_similarity.py` | M3 labels |
| SUS mean, SD, 95% CI vs 70.09 / 73.62 | `sus_summary.py` | UAT |
| TTS naturalness MOS | questionnaire part B | UAT (Q7) |
| FSRS measured retention vs 0.9, calibration | `fsrs_retention.py` | 7–10 days of reviews |

## 4. Deviations from the CP1 proposal

Each row needs the proposal section it changes, the reason with evidence, and a literature hook.

| # | Proposal | Implemented | Reason and evidence | Record | Literature hook |
|---|---|---|---|---|---|
| D1 | Coqui XTTS-v2 primary TTS | Piper (ja_JP medium) on the laptop; since ADR-006 replies are spoken by the phone's own voice by default (server voice is an option) | XTTS 22–31 s per sentence on CPU vs Piper 0.25–0.8 s; budget ≤ 5 s; the device voice adds no server time and works for all four languages | ADR-003, L-01, L-08 | Piper/VITS model card *(source to find)*; XTTS weights are CPML, not MPL (L-08) |
| D2 | HF Transformers dialogue model | Qwen2.5-1.5B via Ollama (llama.cpp, 4-bit) | 1.5B quantised 1.5 s vs 0.5B fp32 6.3 s | ADR-003 | Quantisation / llama.cpp *(source to find)*; Qwen2.5 model card |
| D3 | faster-whisper option | Whisper base via Transformers | CTranslate2 blocked by Smart App Control | ADR-003, L-13 | Radford et al. (2023) |
| D4 | LanguageTool grammar cross-check (4.4.3, Table 4.2) | Curated N5/N4 rules + labelled LLM suggestions | LanguageTool caught 1/10; rules 8/10 (dev set) | ADR-004, L-03, L-16 | Rule-based vs neural grammatical error correction for learners *(source to find)* |
| D5 | Managed speech API fallback | Laptop: none, all local. Hosted evaluator demo: Groq free tier for chat, speech and vision | The laptop cannot be online for examiners; Groq is free but capped (1,000 requests a day), so the demo has per-learner rate limits | ADR-003, ADR-023, L-65 | — |
| D6 | (not specified) recording format | AAC on phone + bundled FFmpeg decode | Android records only AAC/AMR/WebM; same CER as WAV | ADR-005 | — |
| D7 | `progress` table | Derived by queries | Avoids duplicated, inconsistent state | data-model change 10, Q9 | — |
| D8 | Pronunciation feedback (2.5.7) | Recognition-based kana alignment (word/mora highlight) | No acoustic phoneme model within scope | L-18, Q6 | Feng et al. (2021) on ASR and non-native speech |
| D9 | Japanese-BERT similarity scoring | Sentence-BERT ja + kana hybrid | BERT alone penalised kana-only answers (0.30–0.51) | L-20 | Sentence-BERT (Reimers & Gurevych) *(verify citation)* |
| D10 | Roleplay with AI interpretation | Authored FSM; model fallback off | 1.5B misread 3/8 off-script inputs | L-15 | Bounded/scripted dialogue for beginners *(source to find)* |
| D12 | Whisper via HF Transformers (PyTorch) in the Django process | Whisper base int8 (ONNX) in WebAssembly via sherpa-onnx, in a localhost Node service; AAC decoded by FAAD2 in WebAssembly | Smart App Control blocked torch/FFmpeg-dependent libraries (9–10 Nov); WebAssembly loads no native code. Smoke set kana CER 0.025 vs 0.068, ASR 1.45 s vs 0.75 s, RAM 236–404 MB vs ~930 MB (`eval/results/asr_wasm_spike.csv`) | ADR-006, ADR-008, L-13, L-25 | Radford et al. (2023); WebAssembly (Haas et al., 2017) *(verify citation)* |
| D11 | INT primary keys, users table | UUID profile key + BIGINT elsewhere; Supabase identity | Supabase Auth ids are UUIDs | ADR-001/002 | — |

## 5. Limitations for the discussion chapter

All are in [limitations.md](limitations.md) (L-01 to L-74; the grouping below was written on 8 Nov and covers L-01 to L-24, so read the later entries there: languages L-26 to L-31, level control L-51 to L-53, hosted demo L-64 to L-68, content L-72 and L-73). Grouped for writing:

- **Hardware and runtime:**
  - L-01 CPU only;
  - L-13 Smart App Control;
  - L-17 memory;
  - L-19 cold start.
- **Model quality:**
  - L-07 no fine-tuning;
  - L-14 small-model replies (code-switching, above-level vocabulary);
  - L-15 intent classification;
  - L-16 grammar coverage;
  - L-20 similarity scoring.
- **Measurement validity:**
  - L-04 ASR on non-native speech;
  - L-18 recognition-based pronunciation;
  - L-05 small non-probability sample;
  - L-06 short retention window;
  - L-21 heuristic readiness.
- **Content and licensing:**
  - L-02 community JLPT lists;
  - L-08 XTTS licence;
  - L-09 Piper voice licence.
- **Deployment:**
  - L-10 needs a connection;
  - L-12 email limits;
  - L-22 local reminders;
  - L-23 offline coverage;
  - L-24 Expo Go OAuth redirect;
  - L-11 dev-tool advisories.

## 6. Literature already referenced in the project docs

- Radford et al. (2023), Whisper;
- Feng et al. (2021), ASR bias on non-native speech;
- Ye et al. (2022) and Su et al. (2023), FSRS;
- Brooke (1996), SUS;
- Vlachogianni & Tselios (2022), SUS benchmarks 70.09 (educational technology) and 73.62 (mobile apps).

Items marked *(source to find)* or *(verify citation)* above still need a checked reference before
they go into the report.
