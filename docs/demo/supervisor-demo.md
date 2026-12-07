# Supervisor demo, Friday 13 Nov 2026

> **Historical record (13 Nov 2026).** Superseded by [final-demo-script.md](final-demo-script.md).
> Since then: the consent screen is off by default (v0.21), sentence reading moved to Learn → Read
> aloud and Speaking practice became a spoken conversation (FR-VOICE-07), and furigana is one of the
> per-course reading aids (FR-UI-01).

A 10-minute walk-through of the working prototype on an Android phone (Expo Go), then questions.
Everything runs on the laptop and phone, at zero cost, with nothing Smart App Control can block
(ADR-006, ADR-008).

## Before the meeting (once, ~10 min)

1. **Supabase:** Authentication → Sign In / Providers → Email → *Confirm email* **off**.
2. **No firewall or security change is needed:** Django listens on localhost only; a Node relay
   (Node already has its own inbound rule) forwards the phone's requests (README).
3. **Phone:** install **Expo Go**; join the same Wi-Fi as the laptop (or the phone's hotspot if campus
   Wi-Fi blocks device-to-device traffic). Make sure a Japanese text-to-speech voice is installed
   (Android Settings → Accessibility → Text-to-speech → Google → Install voice data → 日本語).
4. **Start:** in the repo, `.\scripts\demo.ps1` (first run downloads the 160 MB speech model), then
   scan the QR code in the Expo window with Expo Go. Four windows open: speech, API, relay, Expo. If Windows shows an "Allow access?" prompt, choose Cancel.
5. **Account:** sign up in the app on the phone and choose N5. Then give it realistic history:
   `& $env:USERPROFILE\.venvs\capstone-core\Scripts\python.exe backend\manage.py seed_demo --latest`
6. Do a full rehearsal of the script below.

On the day, close browsers and other heavy apps, start `scripts\demo.ps1` about 5 minutes early, and
open each tab once.

## Demo script (≈10 min)

| # | Show | Say (key point) | Requirement / evidence |
|---|---|---|---|
| 0 | First open after sign-in: study consent screen | Consent is recorded in the app before any data is collected (version + time only; paper form stays offline); optional retention item. | NFR-PRIV-01, `docs/uat/consent-form.md` |
| 1 | Sign-in → Home | Supabase is used only to sign in; every request goes to Django, which verifies the token itself and scopes all data to the user. | FR-AUTH-01..03, NFR-SEC-01 (24 auth/isolation tests), ADR-001 |
| 2 | Review tab: rate 3 cards | FSRS schedules each card; the stored state equals py-fsrs output; desired retention is set per learner in Profile. | FR-FSRS-01..03, ADR-002 |
| 3 | Learn → Conversation: type 週末に映画を見ました, then 日本語は難しいでした | Local LLM (Qwen2.5-1.5B via Ollama) replies; grammar feedback comes from curated rules first, with AI suggestions labelled. Tap ▶ Listen: the phone speaks the reply. Tap a word → flashcard. | FR-CHAT-01..04, FR-VOICE-02, ADR-003/004 |
| 4 | Learn → Roleplay → カフェで注文 to the end | Human-authored state machine: the AI cannot take the conversation off-script; vocabulary is added at the end. | FR-RP-01/02 (one test per transition) |
| 5 | Learn → Mock test: answer a few, submit | Scored on the server; answer key never sent before submission. | FR-CERT-01/02 |
| 6 | Progress tab | Every figure is computed from the review logs (no stored progress table); recall has n and a 95% interval; readiness formula is shown. | FR-DASH-01/02, NFR-EVAL-01 |
| 6b | Learn → Speaking practice: read 私は毎日学校に行きます aloud | Whisper base runs on the laptop in WebAssembly (no native code, so SAC can't block it); score from kana CER, wrong kana highlighted; stage timings stored. Then a spoken turn in Conversation (mic button). | FR-VOICE-01/03/04, NFR-PERF-01, ADR-008 |
| 6c | Learn → Hiragana & katakana → Lesson 1 | Guided lessons for complete beginners: Japanese sound, memory hint, matching and listening; finishing adds the kana to spaced review. | FR-CONT-03 |
| 6d | Learn → Listening | Hear a sentence in the phone's Japanese voice, type it, scored with the same kana comparison. | FR-VOICE-05 |
| 6e | Conversation: send 日本語は難しいでした, then open Review and Progress → Weak points | The learner's own rule-detected mistake becomes a "Fix the sentence" card; recurring errors are listed. | FR-FSRS-06, ADR-010 |
| 6f | Progress: forecast, skills, at-risk words | The learner model is FSRS's memory state made visible: what will be forgotten this week; every skill shows its n. | FR-DASH-03 |
| 6g | Profile → language 한국어, level K1; Learn → Hangul; chat 저는 학생는 아니에요. | Same system, another language pack: Korean voice, Hangul lessons, particle feedback 는 → 은. Japanese stays the evaluated language. | FR-LANG-01/02, ADR-011 |
| 7 | Profile: furigana, speaking speed, reminders, delete data | Furigana toggle, phone voice speed, local reminders, privacy controls. | FR-UI-01, FR-FSRS-04, FR-PRIV-01 |

## What to say about voice (be upfront)

- **Measured:** Whisper base + Qwen2.5-1.5B + Piper on this CPU-only laptop: about 2–3 s per spoken
  turn when warm (spike, 28 Oct / 8 Nov; ADR-003, ADR-005).
- **Now (ADR-008):** Whisper base int8 in WebAssembly: kana CER 0.025 on the 5-sentence smoke set
  (PyTorch: 0.068), ASR ≈1.5 s per sentence, 236–404 MB RAM, zero unsigned native files.
- **Problem:** Windows Smart App Control on this laptop blocks unsigned native libraries, and its
  verdicts change daily. On 9–10 Nov it blocked libraries Whisper and Piper need.
- **Response (ADR-006):** the core runs on a signed interpreter with pure-Python packages;
  - spoken replies use the phone's own TTS;
  - speech input is implemented and tested, but switched off unless the machine can load it.
- **Ask (Q3, now with evidence):** approve ADR-008 (Whisper base through ONNX/WebAssembly instead
  of PyTorch) for the CER and latency evaluation?

## Fallbacks

- **Phone or Wi-Fi fails:** the web preview on the laptop (`npx expo export --platform web`, then
  serve `mobile/dist`), the same app in a browser.
- **Ollama slow at first reply:** the script pre-loads the model; if it was restarted, the first reply
  takes ~10 s.
- Screenshots of each tab (take them during the rehearsal).

## Questions for the supervisor

1. Agree the requirements baseline (`docs/requirements.md`, Q1), including roleplay as Must.
2. **Ethics (Q2):** is clearance needed for the UAT? (The draft pack is in `docs/uat/`.)
3. Approve ADR-008 (Whisper in WebAssembly) for the voice evaluation (Q3).
4. A 7–10 day UAT window for retention data (Q5); MOS item for voice (Q7).
5. **Scope (Q12):** accept the Korean, Mandarin and English packs as a demonstration of the
   language-agnostic claim (ADR-011), or leave them out of the report?
6. **Ethics (Q13):** may the FSRS vs Leitner study (NFR-EVAL-02, ADR-010) be switched on for
   consenting UAT participants?
7. Approval of the deviations: Piper/phone TTS instead of XTTS, Ollama, rules instead of LanguageTool,
   SQLite for local demos (`docs/report-evidence.md` §4).
