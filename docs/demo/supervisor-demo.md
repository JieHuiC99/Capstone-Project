# Supervisor demo, Friday 13 Nov 2026

A 10-minute walk-through of the working prototype on an Android phone (Expo Go), then questions.
Everything runs on the laptop and phone, at zero cost, with nothing Smart App Control can block
(ADR-006).

## Before the meeting (once, ~10 min)

1. **Supabase:** Authentication → Sign In / Providers → Email → *Confirm email* **off**.
2. **No firewall or security change is needed:** Django listens on localhost only; a Node relay
   (Node already has its own inbound rule) forwards the phone's requests (README).
3. **Phone:** install **Expo Go**; join the same Wi-Fi as the laptop (or the phone's hotspot if campus
   Wi-Fi blocks device-to-device traffic). Make sure a Japanese text-to-speech voice is installed
   (Android Settings → Accessibility → Text-to-speech → Google → Install voice data → 日本語).
4. **Start:** in the repo, `.\scripts\demo.ps1`, then scan the
   QR code in the Expo window with Expo Go. If Windows shows an "Allow access?" prompt, choose Cancel.
5. **Account:** sign up in the app on the phone and choose N5. Then give it realistic history:
   `& $env:USERPROFILE\.venvs\capstone-core\Scripts\python.exe backend\manage.py seed_demo --latest`
6. Do a full rehearsal of the script below.

On the day, close browsers and other heavy apps, start `scripts\demo.ps1` about 5 minutes early, and
open each tab once.

## Demo script (≈10 min)

| # | Show | Say (key point) | Requirement / evidence |
|---|---|---|---|
| 1 | Sign-in → Home | Supabase is used only to sign in; every request goes to Django, which verifies the token itself and scopes all data to the user. | FR-AUTH-01..03, NFR-SEC-01 (24 auth/isolation tests), ADR-001 |
| 2 | Review tab: rate 3 cards | FSRS schedules each card; the stored state equals py-fsrs output; desired retention is set per learner in Profile. | FR-FSRS-01..03, ADR-002 |
| 3 | Learn → Conversation: type 週末に映画を見ました, then 日本語は難しいでした | Local LLM (Qwen2.5-1.5B via Ollama) replies; grammar feedback comes from curated rules first, with AI suggestions labelled. Tap ▶ Listen: the phone speaks the reply. Tap a word → flashcard. | FR-CHAT-01..04, FR-VOICE-02, ADR-003/004 |
| 4 | Learn → Roleplay → カフェで注文 to the end | Human-authored state machine: the AI cannot take the conversation off-script; vocabulary is added at the end. | FR-RP-01/02 (one test per transition) |
| 5 | Learn → Mock test: answer a few, submit | Scored on the server; answer key never sent before submission. | FR-CERT-01/02 |
| 6 | Progress tab | Every figure is computed from the review logs (no stored progress table); recall has n and a 95% interval; readiness formula is shown. | FR-DASH-01/02, NFR-EVAL-01 |
| 7 | Profile: furigana, speaking speed, reminders, delete data | Furigana toggle, phone voice speed, local reminders, privacy controls. | FR-UI-01, FR-FSRS-04, FR-PRIV-01 |

## What to say about voice (be upfront)

- **Measured:** Whisper base + Qwen2.5-1.5B + Piper on this CPU-only laptop: about 2–3 s per spoken
  turn when warm (spike, 28 Oct / 8 Nov; ADR-003, ADR-005).
- **Problem:** Windows Smart App Control on this laptop blocks unsigned native libraries, and its
  verdicts change daily. On 9–10 Nov it blocked libraries Whisper and Piper need.
- **Response (ADR-006):** the core runs on a signed interpreter with pure-Python packages;
  - spoken replies use the phone's own TTS;
  - speech input is implemented and tested, but switched off unless the machine can load it.
- **Ask:** can a faculty machine without SAC, or any GPU machine (Q3), run the voice evaluation
  (CER, latency)?

## Fallbacks

- **Phone or Wi-Fi fails:** the web preview on the laptop (`npx expo export --platform web`, then
  serve `mobile/dist`), the same app in a browser.
- **Ollama slow at first reply:** the script pre-loads the model; if it was restarted, the first reply
  takes ~10 s.
- Screenshots of each tab (take them during the rehearsal).

## Questions for the supervisor

1. Agree the requirements baseline (`docs/requirements.md`, Q1), including roleplay as Must.
2. **Ethics (Q2):** is clearance needed for the UAT? (The draft pack is in `docs/uat/`.)
3. A machine for voice evaluation (Q3), given SAC (ADR-006).
4. A 7–10 day UAT window for retention data (Q5); MOS item for voice (Q7).
5. Approval of the deviations: Piper/phone TTS instead of XTTS, Ollama, rules instead of LanguageTool,
   SQLite for local demos (`docs/report-evidence.md` §4).
