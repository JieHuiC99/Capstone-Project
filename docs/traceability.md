# Traceability Matrix

Links each requirement in [requirements.md](requirements.md) to its module,
the tests that verify it, its status and the evidence. Automated test names
start with the requirement ID (e.g. `test_FR_AUTH_02_...`); manual test cases
are in [test-cases.md](test-cases.md).

**Status values:** Not started · In progress · Passed · Failed · Descoped

| Requirement | Module | Tests (automated / manual) | Status | Evidence |
|---|---|---|---|---|
| FR-AUTH-01 | Auth & profile | TC-AUTH-01..04 | In progress | Phone run 10 Nov: sign-up and onboarding work (TC-AUTH-01 partial; email confirmation off in development) |
| FR-AUTH-02 | Auth & profile | `test_FR_AUTH_02_*` (7); TC-PROF-02 | In progress | Automated tests pass locally (15 Oct); device test pending |
| FR-AUTH-03 | Auth & profile | TC-PROF-01 | In progress | Phone run 10 Nov: N5 level stored (TC-PROF-01 partial) |
| FR-AUTH-04 | Auth & profile | TC-AUTH-05 | In progress | Google sign-in via Supabase PKCE + expo-web-browser (8 Nov); needs the provider configured (README, M5) before it can be tested |
| FR-CONT-01 | Content | `test_FR_CONT_01_seed_loads_n5_items_with_provenance` | In progress | 718 N5 items seeded with source and licence (30 Oct); licence verification of the original list pending |
| FR-FSRS-01 | FSRS | `test_FR_FSRS_01_*` (4); TC-FSRS-01, TC-FSRS-03 | In progress | Automated tests pass locally (30 Oct); device test pending; Phone run 10 Nov: 10 new N5 cards served (TC-FSRS-01 pass) |
| FR-FSRS-02 | FSRS | `test_FR_FSRS_02_*` (6); TC-FSRS-02 | In progress | Stored state equals py-fsrs 6.3.2 output (30 Oct); device test pending |
| FR-FSRS-03 | FSRS | `test_FR_FSRS_03_higher_desired_retention_gives_shorter_interval`; TC-PROF-02 | In progress | Automated test passes locally (30 Oct) |
| FR-FSRS-04 | FSRS | `test_FR_FSRS_04_*` (1), `test_FR_UI_01_and_FR_FSRS_04_*`; TC-FSRS-04 | In progress | Local notification at the chosen time on the first day cards are due (`next_due` from the queue); device test pending |
| FR-FSRS-05 | FSRS | `test_FR_FSRS_05_*` (5); TC-FSRS-05 | In progress | Re-sent rating with the same `client_review_id` applied once; offline time bounded to 7 days and the card's last review (8 Nov); device test pending |
| FR-CHAT-01 | Chatbot | `test_FR_CHAT_01_*` (9, incl. reopening the latest chat), language-filter tests `test_L14_*` (9); TC-CHAT-01, TC-CHAT-05 | In progress | Automated tests pass (6 Nov); live HTTP run with Qwen2.5-1.5B: warm turns 1.0–1.3 s total; device test pending; Phone run 10 Nov: warm turns 1.6–2.1 s, first 11.3 s after the model unloaded (TC-CHAT-01 pass); Chat now reopens the latest conversation (6f6d9c3) |
| FR-CHAT-02 | Chatbot | `test_FR_CHAT_02_*` (42); `eval/grammar_eval.py`; TC-CHAT-02 | In progress | Dev set: rules 8/10 exact fixes, 0/10 false alarms; LLM-only 1/10 (1.5B), 2/10 (3B) (`eval/results/grammar_detection_*.csv`, 6 Nov). Held-out set pending (developer); target not yet fixed |
| FR-CHAT-03 | Chatbot | `test_FR_CHAT_03_*` (10); TC-CHAT-03 | In progress | Automated tests pass (6 Nov); live run added 本 from a reply (matched the N5 bank); device test pending |
| FR-CHAT-04 | Chatbot | `test_FR_CHAT_04_*` (4); TC-CHAT-04 | In progress | Reports stored and listed in Django admin with the reported text (6 Nov); device test pending |
| FR-VOICE-01 | Voice | `test_FR_VOICE_01_*` (17, incl. 8 for the ASR service engines); `services/asr` Node tests (9); TC-VOICE-01, TC-VOICE-03 | In progress | m4a upload → FFmpeg → Whisper base over HTTP: practice ≈0.8 s per attempt; attempts store transcript, models and per-stage ms (8 Nov); device test pending; **10 Nov, ADR-008:** speech input runs as WebAssembly (sherpa-onnx Whisper base int8 + FAAD2) in a localhost Node service; live m4a practice request through Django → 201, score 100, decode 175 ms / ASR 1,516 ms / server 1,854 ms; zero unsigned native files |
| FR-VOICE-02 | Voice | `test_FR_VOICE_02_*` (2); TC-VOICE-03 | In progress | Piper reply audio served per attempt; TTS 0.25–2.1 s warm in the live run (8 Nov); device test pending; 10 Nov: with server speech off, the phone speaks replies (expo-speech); spoken turns record tts=device (`test_FR_VOICE_02_server_speech_off_leaves_the_reply_to_the_phone`) |
| FR-VOICE-03 | Voice | `test_FR_VOICE_03_*` (5), `test_NFR_ACC_01_*` (8); TC-VOICE-01, TC-VOICE-02 | In progress | 0–100 score from kana-normalised CER (same module as `eval/asr_cer.py`), mismatched words highlighted (8 Nov); device test pending |
| FR-VOICE-04 | Voice | `test_FR_VOICE_04_*` (1), `test_FR_VOICE_03_feedback_marks_the_wrong_word_and_mora`; TC-VOICE-02 | In progress | Per-word and per-kana (≈ mora) highlighting from the CER alignment; recognition-based, not acoustic (L-18) |
| FR-RP-01 | Roleplay | `test_FR_RP_01_*` (46, incl. one test per authored transition); TC-RP-01, TC-RP-02 | In progress | 2 branching N5 scenarios; every transition tested; live café run completed (6 Nov); device test pending; Phone run 10 Nov: directions completed; café greeting missed よん/larger groups, fixed in 54fc60f (script v2), re-test pending |
| FR-RP-02 | Roleplay | `test_FR_RP_02_completion_adds_vocabulary_once`; TC-RP-01 | In progress | Live run added 7 café words once (6 Nov) |
| FR-CERT-01 | Certification | `test_FR_CERT_01_*` (7); TC-CERT-01 | In progress | 20 objective questions per test (10 vocabulary generated from 718 N5 items, 10 from 22 authored N5 grammar questions); answer key withheld until submission; one submission only (8 Nov); device test pending; Phone run 10 Nov: test submitted and scored 8.5/22 (TC-CERT-01 partial) |
| FR-CERT-02 | Certification | `test_FR_CERT_02_*` (11); `eval/cert_similarity.py`; TC-CERT-02 | In progress | Probe set: hybrid fixes all-kana answers (BERT alone 0.30–0.51 → 1.00) but tense errors still score 0.88 (`eval/results/cert_similarity_probe.csv`, 8 Nov). Correlation with human judgements pending (M3) |
| FR-DASH-01 | Dashboard | `test_FR_DASH_01_*` (4), `test_NFR_EVAL_01_*` (2); TC-DASH-01 | In progress | Retention, reviews per day and card counts equal an independent recomputation from review logs in tests (8 Nov); device test pending |
| FR-DASH-02 | Dashboard | `test_FR_DASH_02_*` (2); TC-DASH-01 | In progress | Readiness = weighted mean of coverage (0.4), retention (0.3, n ≥ 10) and latest mock (0.3); formula shown in the app and in `dashboard/stats.py` |
| FR-PRIV-01 | Auth & profile | `test_FR_PRIV_01_*` (8); TC-PRIV-01, TC-PRIV-02 | In progress | Voice-data deletion and full account deletion (Supabase Admin API mocked in tests); old token → 401 via `deleted_accounts` (8 Nov); live Supabase deletion pending the secret key (M1) |
| FR-UI-01 | Cross-cutting | `test_FR_UI_01_and_FR_FSRS_04_preferences_persist`; TC-UI-01 | In progress | Setting stored on the server; readings for conjugated forms checked on real tokens (行っ→いっ, 食べ→たべ) (8 Nov); device test pending |
| NFR-PERF-01 | Voice | `eval/voice_latency.py`; `test_NFR_PERF_01_*` (6); TC-VOICE-03 | In progress | Laptop-only HTTP run (8 Nov): warm spoken chat turn 2.1–3.2 s, first (cold) turn 13 s, hence warm-up on runserver; ≥ 30 phone utterances pending; 10 Nov WebAssembly ASR: median 1,446 ms per 2–2.5 s utterance on the laptop; phone utterances pending |
| NFR-PERF-02 | Voice | `eval/voice_latency.py` (tts stage) | In progress | TTS ms stored per attempt; phone measurements pending |
| NFR-PERF-03 | Backend | `eval/api_latency.py` | In progress | Script ready (test account only); to run after M1 against the LAN server |
| NFR-ACC-01 | Voice | `eval/asr_cer.py`; `test_NFR_ACC_01_*` (8) | In progress | Script runs the app's decode + ASR path on `eval/audio/pNN.*`; synthetic smoke test kana CER 0.068 (n=5, 8 Nov). Developer recordings pending (M3); 10 Nov WebAssembly path: smoke set kana CER 0.025 ± 0.049 (n=5 synthetic, `eval/results/asr_cer.csv`, `asr_wasm_spike.csv`); developer recordings still pending |
| NFR-ACC-02 | Voice | UAT questionnaire | Not started | |
| NFR-EVAL-01 | FSRS | `eval/fsrs_retention.py`; `test_NFR_EVAL_01_*` (2) | In progress | Retention with Wilson CI and FSRS calibration bins from `review_logs.state_before` (backfilled); needs the developer's and participants' review history |
| NFR-SEC-01 | Backend | `test_NFR_SEC_01_*` (22); TC-SEC-01, TC-SEC-02 | In progress | Automated tests pass locally, including cross-user rating, conversation, roleplay and report attempts (6 Nov); manual cases pending |
| NFR-SEC-02 | Cross-cutting | `eval/security_scan.py --bundle` | Passed (re-run before submission) | 0 findings across 34 commits, mobile/.env and the exported Android bundle (`eval/results/security_scan.csv`, 8 Nov) |
| NFR-SEC-03 | Database | `test_NFR_SEC_03_*` (CI, PostgreSQL); `check_rls`; TC-SEC-03 | In progress | Hardening implemented; Supabase verification pending |
| NFR-PRIV-01 | Cross-cutting | `test_NFR_PRIV_01_reply_audio_is_purged_after_retention`; `purge_voice_audio`; TC-PRIV-01 | In progress | Uploads never stored; reply audio outside the repo, deleted after 24 h or on request (ADR-005). Consent capture before UAT still to do |
| NFR-USAB-01 | Whole app | UAT (SUS); `eval/sus_summary.py` | Not started | Scoring script ready (t-interval, benchmarks 70.09 / 73.62); awaits UAT |
| NFR-COST-01 | Cross-cutting | Component/cost inventory in ADRs | In progress | Inventory of every component, licence and free-tier quota in `docs/cost-inventory.md` (10 Nov): no paid or usage-capped product dependency; Supabase pause after 7 idle days and GitHub Actions minutes noted. Supervisor review pending |
| NFR-COMPAT-01 | Mobile | TC-M1-01 | In progress | Phone run 10 Nov on Android, Expo Go SDK 58: all main screens reached the API over Wi-Fi (TC-M1-01 pass) |
| NFR-COMPAT-02 | Mobile | Must flows in Expo Go on iOS | Not started | Needs an iPhone (developer to arrange, M7); otherwise reported as not verified |
| NFR-MAINT-01 | Backend | `test_NFR_MAINT_01_django_system_check_passes`, `test_NFR_MAINT_01_tests_use_isolated_database`; CI workflow | In progress | 2/2 smoke tests pass locally (14 Oct 2026); CI configured on every push |
