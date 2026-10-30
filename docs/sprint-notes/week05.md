# Weeks 4–5 (19 Oct – 1 Nov 2026): Sprint 1 build and inference spike

Factual record of work, decisions and problems.

## Work done

### Sprint 1 build (code complete 15 Oct; device test pending)
- **Backend:**
  - Supabase access-token verification on every request (ES256/RS256 via
    JWKS, legacy HS256 only when configured, algorithm allow-list, `exp`,
    `aud`, `iss` and a UUID `sub` required).
  - `profiles` model and `GET/PATCH /api/me/`.
  - Public `/api/health/`.
  - RLS hardening of every public table, plus a `check_rls` command.
  - 27 tests pass locally; 2 PostgreSQL-only tests run in CI.
- **Mobile:**
  - Encrypted session storage.
  - Sign-up, sign-in and code-based password reset.
  - Level onboarding and the profile screen, with routes guarded by state.
  - Type check clean, `expo-doctor` 21/21, Android bundle exports.
- **CI:** mobile type-check job added.
- **Docs:** README guide for the Supabase setup and running on a phone.

### Inference feasibility spike (28 Oct)
Throwaway scripts in `eval/spike/`; results in `eval/results/spike_*.csv`. All
runs were on the laptop's CPU (i5-1240P, 7.7 GB RAM, no NVIDIA GPU).

| Stage | Result |
|---|---|
| ASR (Whisper via Transformers, synthetic clips) | tiny 0.9 s, **base 1.6 s**, small 4.7 s; kana CER 0.20 / 0.06 / 0.00 |
| Dialogue | **Qwen2.5-1.5B (Ollama) 1.5 s**, 3B 1.9 s, 0.5B (Transformers) 6.3 s |
| TTS | **Piper ja_JP 0.25–0.8 s** (RTF 0.07–0.15); XTTS-v2 22–31 s (RTF 3.5–9.0) |
| Grammar check | LanguageTool 6.6 caught 1 of 10 learner errors |

Estimated compute per voice turn with Whisper base + Qwen2.5-1.5B + Piper:
3.4–3.9 s. Proposed architecture: [ADR-003](../adr/003-inference-placement.md).

### Sprint 2: FSRS flashcards (30 Oct; device test pending)
- **Backend `learning` app:**
  - `items`, `cards` and `review_logs` tables, as designed in ADR-002 (amended).
  - py-fsrs 6.3.2 scheduler built from each learner's desired retention.
  - Ratings applied in one transaction with a lock on the card row.
- **API:**
  - `GET /api/reviews/due/` introduces up to 10 new cards a day.
  - `POST /api/reviews/` rates a card; another learner's card returns 404.
- **Content:**
  - `seed_n5` loads 718 JLPT N5 words, each recording source and licence.
  - The list is Jonathan Waller's (tanos.co.uk), via MIT-licensed GitHub
    repositories; licence of the original still to verify, because
    tanos.co.uk was unreachable on 30 Oct.
- **Tests:** 41 pass, 2 PostgreSQL-only skipped locally. Stored card state
  equals py-fsrs output across a five-rating sequence.
- **Mobile:**
  - Review screen: reveal, then Again/Hard/Good/Easy, with answer time
    recorded.
  - Home screen shows the live due count.
  - `tsc` clean; Android bundle exports.

## Decisions and reasons

| Decision | Reason | Record |
|---|---|---|
| Separate virtual environment for the spike | Keeps heavy ML libraries out of the backend environment | — |
| Whisper run through Transformers, not faster-whisper | Windows Smart App Control blocks CTranslate2; the security setting was not changed | ADR-003, L-13 |
| Ollama installed for the spike only | On CPU it served a 1.5B model 4× faster than Transformers served a 0.5B model | ADR-003 (proposed) |
| XTTS-v2 licence (CPML, non-commercial) accepted for benchmarking | Needed to measure the proposal's primary TTS | L-08 |
| Proposed: Piper as primary TTS, Ollama runtime, Whisper base | Only combination measured within the 3–5 s budget | ADR-003 (awaiting approval) |
| N5 content from Jonathan Waller's lists | Community standard for JLPT levels; provenance recorded per item (FR-CONT-01, L-02) | `learning/data/SOURCES.md` |
| Fuzzing on in the app, off in tests; 10 new cards a day | Real scheduling behaviour; exact comparison with py-fsrs in tests; a steady pace that builds review history | ADR-002 amendment |
| Kana-normalised CER alongside raw CER | Raw CER counts spelling variants (私/わたし) as errors; normalisation scores them 0 while real errors still count | `eval/spike/kana.py` |

## Problems and how they were resolved

- **Smart App Control blocked native DLLs.** CTranslate2 and PyAV were
  blocked (PyTorch loaded after its first attempt). Worked around with
  PyTorch-based libraries. Consequence: recordings must be WAV, MP3 or FLAC,
  not m4a.
- **`pyopenjtalk` would not build** (no C++ toolchain). The prebuilt
  `pyopenjtalk-plus` wheel works.
- **XTTS-v2 failed to load** until `torchaudio` and `torchcodec` were
  installed. Its first measured run included a 1.9 GB download, so its cold
  start figure is not representative.
- **UniDic reads 私 as ワタクシ.** Added a reading override so CER matches how
  learners speak.
- **Run-to-run variance.** Piper's long sentence took 0.37 s in one run and
  0.80 s in another. A clean final run is needed before reporting figures.

## Findings that affect later sprints

- **The proposal's primary TTS (XTTS-v2) cannot run in real time on this
  hardware** (L-01, L-08).
- **LanguageTool is not a usable grammar check for Japanese** (L-03). Sprint 3
  needs an alternative, and the report must revise the mitigation in 4.4.3.
- **Small dialogue models sometimes ignore the N5 instruction and mix in
  English or Chinese** (L-14). This supports the roleplay bounds and an output
  filter.
- **Sprint 1 device test (M1) is still pending:** the Supabase project and
  `.env` files are not set up yet.
- **The schedule has slipped:** M1 (due Week 4) and M2 (FSRS, due Week 5) are
  both outstanding.

## Next steps

1. Developer:
   - set up Supabase and run the M1 device test;
   - record the 5 reference sentences (WAV/MP3/FLAC) for learner-speech CER;
   - verify the 10 learner-error sentences;
   - rate the 15 dialogue replies in `eval/results/spike_llm_replies.csv`.
2. Supervisor: agree the requirements baseline and questions 1–11, including
   ethics (deadline 1 Nov if an application is needed) and ADR-003.
3. Developer: once the app runs on the phone, review cards daily to build the
   review log for NFR-EVAL-01.
4. Sprint 3: chatbot and roleplay (dialogue core, output language filter, and
   a grammar-feedback approach to replace LanguageTool).
