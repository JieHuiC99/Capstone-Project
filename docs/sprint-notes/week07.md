# Week 7 (9–15 Nov 2026): prototype for the supervisor, SAC-proof runtime, speech input

Factual record of work, decisions and problems. Recorded 10 Nov 2026.

## Work done

### Decisions recorded
- **ADR-006 (accepted 10 Nov).** The core API runs on the signed python.org interpreter with
  pure-Python packages, because Windows Smart App Control (SAC) blocked unsigned native libraries,
  with verdicts changing daily.
  - ES256 is checked with `ecdsa`;
  - janome replaces MeCab;
  - SQLite for local demos;
  - `manage.py sac_check` lists every native file and its signature.
- **No firewall or security setting is changed (developer's rule, 10 Nov).**
  - Django listens on 127.0.0.1 only.
  - A relay using only Node's built-in `http` (`scripts/api-relay.mjs`) carries the phone's requests,
    under Node's existing inbound rule.
  - Inbound rules that Windows had created for Python 3.12 were removed by the developer; rule count
    afterwards: 682.
- **ADR-007 (accepted 10 Nov).** Expo SDK 57 → 58, because the store's Expo Go supports only SDK 58.
- **ADR-008 (accepted 10 Nov, plan approved).** Speech recognition runs as WebAssembly in a localhost
  Node service (`services/asr`): sherpa-onnx Whisper base int8 + FAAD2 AAC decoder.

### Built
- **Supervisor demo kit:**
  - `scripts/demo.ps1` starts four parts (speech, API, relay, Expo) in their own windows;
  - `seed_demo` gives an account 14 days of history;
  - the talk track is in `docs/demo/supervisor-demo.md`.
- **Mobile:**
  - tab navigation;
  - spoken replies with the phone's own text-to-speech (`expo-speech`), with a speaking-speed setting;
  - the microphone appears only when `/api/features/` reports speech input on.
- **Speech input (ADR-008):**
  - `ServiceDecoder` / `ServiceASR` engines;
  - `sac_check` also checks the ASR service process;
  - CI job "ASR service".
- **Fixes from the phone run:**
  - café roleplay accepts 1–10 people and shows an example when it doesn't understand (script v2);
  - the Chat screen reopens the latest conversation, with a New button.
- **Documents:**
  - `docs/cost-inventory.md` (NFR-COST-01);
  - test-case results from the first phone run;
  - traceability updated.

### Measurements
- **Phone run, 10 Nov (Android, Expo Go SDK 58, Wi-Fi):**
  - sign-up, 10 reviews, chat, a completed roleplay and a mock test; every request 200/201;
  - chat warm turns 1.6–2.1 s;
  - the first turn took 11.3 s because Ollama had unloaded the model after 60 idle minutes.
- **ASR speed test (5 synthetic m4a clips, `eval/results/asr_wasm_spike.csv`):**

  | Path | Kana CER | Median ASR | Load | RAM |
  |---|---|---|---|---|
  | WebAssembly (new) | 0.025 | 1,446 ms | ~0.9 s | 236–404 MB |
  | PyTorch, 8 Nov | 0.068 | 751 ms | ~30 s | ~930 MB |

  All 44 modules the service loads are signed.
- **End to end through Django:** an m4a practice upload scored 100, with decode 175 ms, ASR 1,516 ms and
  server total 1,854 ms.
- **Tests:** 278 backend tests pass (2 PostgreSQL-only skipped), 36 jest and 9 Node tests.

## Problems and how they were resolved

- **SAC blocked the venv launcher and `regex` (9 Nov), then `pyopenjtalk` (10 Nov):** ADR-006.
- **Binding Django to 0.0.0.0 made Windows add firewall rules:** localhost-only Django plus the Node
  relay; the developer removed the rules.
- **Expo Go reported "project is incompatible" (SDK 57 vs 58):** upgraded (ADR-007).
  - Network resets during `npm install` were handled by regenerating `node_modules` and the lock file.
- **Transformers.js would pull in native `onnxruntime-node` and `sharp`:** sherpa-onnx's WebAssembly
  build was used instead.
- **Android records only AAC/AMR/WebM (no Opus encoder):** FAAD2 compiled to WebAssembly decodes it.

## Open (needs the developer, participants or the supervisor)

- Recordings p01–p20 (NFR-ACC-01) and ≥ 30 spoken phone turns (NFR-PERF-01).
- Grammar held-out set (FR-CHAT-02) and similarity labels (FR-CERT-02).
- API latency run with a test account (NFR-PERF-03).
- RLS check on Supabase (NFR-SEC-03).
- Re-test the café roleplay and the unobserved steps of the phone test cases.
- Supervisor (13 Nov):
  - requirements baseline (Q1);
  - ethics (Q2);
  - ADR-008 for the voice evaluation (Q3);
  - the deviation list.

## 11 Nov 2026: design system, kana and extras

- **ADR-009 (accepted 11 Nov):** an animated purple–turquoise design system for the app, after
  paygap.asia and the developer's KenaScam UI.
  - Figtree type; WCAG AA-checked palette.
  - Reanimated motion kit that honours "reduce motion".
  - Original SVG mascot; restyled screens; floating tab bar.
- **New Could requirements (DRAFT, requirements v0.8, pending supervisor):**

  | Requirement | What it adds |
  |---|---|
  | FR-CONT-02 | Hiragana/katakana for complete beginners: 208 authored kana, chart, quiz, kana-first flashcards |
  | FR-UI-02 | Daily goal and streak, in the learner's time zone |
  | FR-UI-03 | Mascot |
  | FR-UI-04 | First-run walkthrough |
- **Tests:** backend 319 passed; app 70 passed; `tsc` clean. The web export renders the new sign-in at
  phone and laptop widths.
- **Deferred at the developer's request:** the phone voice upload fix (last state: recording works; the
  upload uses an expo-file-system `File`).

## 12 Nov 2026: fixes from the phone test, kana lessons, listening, badges

- **Fixes:**
  - **Review:** returning to a card after > 10 minutes made the rating fail with a `duration_ms` error.
    The time is now stored as unknown and the rating is applied (FR-FSRS-02).
  - **Speech:** kana and replies were spoken in English because no Japanese voice was selected. A Japanese
    voice is now chosen explicitly; without one the app stays silent and shows install steps
    (FR-VOICE-02, L-26).
  - **Look:** emoji removed from the screens (line icons instead), at the developer's request.
- **New, Could (DRAFT, requirements v0.9):**

  | Requirement | What it adds |
  |---|---|
  | FR-CONT-03 | 36 guided kana lessons with original memory hints; kana reach Review only through lessons |
  | FR-VOICE-05 | Listening practice (typed answers, kana CER) |
  | FR-UI-05 | Ten badges from existing data |
- **FR-CHAT-02:** rules for errors seen on 10 Nov (こんばんわ, を spelt お, くないでした, colloquial て).
  Dev set rules-only unchanged at 8/10, 0 false alarms.
- **Tests:** backend 362 passed; app 82 passed; `tsc` clean.
- **Deferred to the developer (13 Nov):** the phone voice-upload fix.

## 12 Nov 2026 (continued): adaptive loop, language packs, scheduler study

### Why
The developer judged that the prototype felt "like a hackathon project": the modules worked side
by side and little was measured. The work below connects them through the FSRS memory state
(ADR-010) and makes the language-agnostic claim demonstrable (ADR-011). All new requirements are
Could and DRAFT (requirements v0.10), pending the supervisor (Q12, Q13).

### Work done (commits)

| Commit | Change | Requirement |
|---|---|---|
| 17384ce | Language-pack interface; Japanese moved behind it with no behaviour change (362 tests unchanged) | FR-LANG-01 |
| cf84021 | Rule-based chat errors and missed spoken words become review cards; Weak points screen | FR-FSRS-06 |
| f4258f6 | Chat prompt names up to 5 weakest words; transcript stores targets and their use | FR-CHAT-05 |
| 45db692 | Learner model: 7-day forecast, expected recall, at-risk words, five skills with n | FR-DASH-03 |
| fde5414 | Korean pack: 157 words, 9 Hangul lessons, particle rules, jamo scoring | FR-LANG-02 |
| 0734431 | Mandarin pack: 176 words, 10 pinyin/tone lessons, measure-word rules, pinyin scoring; `jieba`, `pypinyin` added (pure Python, MIT) | FR-LANG-03 |
| 6f124de | English pack: 185 words glossed in Malay, a/an and verb-form rules, WER; Latin roleplay patterns match whole words | FR-LANG-04 |
| 35b37d6 | FSRS vs Leitner study arm (off by default), analysis module and script | NFR-EVAL-02 |

### Problems and fixes
- **Pack loading order:** importing a pack module directly registered it before the loader ran, so
  Japanese was skipped and 85 tests failed in a full run. The loader now uses an explicit
  "loaded" flag.
- **Test data error:** 지하철로 was listed as a particle error, but it is correct (a final ㄹ takes 로).
  The test was wrong, not the rule.
- **jieba output:** jieba keeps chunks such as 两本书 and 喝咖啡 as one word. Chunks it doesn't know
  are now re-split into known words, and grammar rules run on characters, not on jieba tokens.
- **English roleplay:** patterns were matched with spaces removed, so "no" matched inside
  "another". Latin patterns now match whole words, ignoring case.
- **jieba warnings:** jieba 0.42 triggers Python 3.12 escape-sequence warnings on first import.
  They are silenced around the import only.

### Verification
- Backend: 504 passed, 2 skipped (PostgreSQL-only RLS tests).
- App: 88 jest tests passed; `tsc` clean.
- `sac_check`: 16 native files, all signed (unchanged).
- Korean, Mandarin and English content seeded into the local dev database (SQLite). The new
  migration was applied there.

### Not done / open
- Speech input for Korean, Mandarin and English: the speech service still fixes Whisper to
  Japanese (L-27). So the per-language synthetic CER/WER smoke tests in the plan were not run.
- None of the new features has been tried on the phone yet.
- New limitations L-27 to L-33.
- Not pushed: commits since 9190960 are local only.

## 13 Nov 2026: exam-focused depth (FSRS like Anki, past papers, planner, mining, tutors)

### Why
The developer judged the app "too similar to Duolingo" and asked for a Home language switcher,
deeper Anki-style FSRS, real past papers (the original goal), a tutor option and other features
that set it apart. Decisions (13 Nov): past papers are brought by the learner with links to the
official sites (copyright); tutors get a consented teacher view and a directory with booking
requests, with no payments; all four Anki areas and four extras.

### Work done (commits)

| Commit | Change | Requirement |
|---|---|---|
| c91ced0 | Web console errors from native-only SVG props fixed | — |
| a684dc5 … 745a73e, a0cda44, 7e0c2ed | Lotl rebrand: name, pink theme, mascot, icons, 404, web title (merged 7cd7541) | FR-UI-03, ADR-012 |
| 0d9b84a | Switch studied languages on Home; level remembered per language | FR-LANG-05 |
| a1a5b31, 6f25f68 | Deck options, interval preview, card browser and info, leeches, custom study, Anki/CSV import and export, heatmap | FR-FSRS-07..12, FR-DASH-04 |
| 84ef608 | Card types (reverse, listening, cloze) and Read & mine | FR-FSRS-13, FR-READ-01 |
| d153f67 | Bring-your-own past papers and exam-date planner | FR-CERT-03/04 |
| a7fa6c6 | Tutor links with scopes, word lists, demo directory and booking requests | FR-TUTOR-01..03 |
| 369405e | Shadowing practice | FR-VOICE-06 |

### Checks
- Official exam figures were checked on the exam bodies' sites (jlpt.jp guideline pages,
  chinesetest.cn HSK 1/2 pages, Cambridge A2 Key format page) and recorded in exams.json;
  TOPIK I figures from secondary sources consistent with each other.
- New dependency `expo-document-picker` (approved by the developer); no new Python dependency;
  `sac_check` unchanged (16 signed native files).

### Verification
- Backend: 564 passed, 2 skipped (PostgreSQL-only RLS tests).
- App: 143 jest tests passed; `tsc` clean.

### Not done / open
- Phone and browser checks of the signed-in screens (need the developer's sign-in).
- New limitations L-34 to L-39; supervisor questions Q14 (tutor role) and Q15 (past papers).
