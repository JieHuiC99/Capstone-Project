# Remaining checks before submission (7 Dec 2026)

Every feature in `requirements.md` v0.23 is built and covered by automated tests (880 backend and
323 app tests). What is left is **verification on a real device** and **evaluation**. The
pass/fail table is in [test-cases.md](../test-cases.md); record each result there (actual result,
Pass/Fail, date). The phone-only cases are gathered on one page:
[device-checklist.md](device-checklist.md).

Of 83 manual test cases, 3 have passed, 4 partly passed and 1 failed and was fixed (10 Nov run). The
order below puts the protected core and the demo path first.

**Where to test:** the hosted demo (`https://lotl-demo.onrender.com` in Chrome or Edge, and the
APK once built). Use the laptop setup only where marked.

## A. Before the poster and demo (core, about 1.5 hours)

| Done | Case | What it shows | Notes |
|---|---|---|---|
| [ ] | TC-ACCESS-01 | Opens on mobile data with the laptop off | Web link and APK (steps updated 3 Dec) |
| [ ] | TC-AUTH-02, TC-AUTH-04 | Sign out and in; wrong password is refused | |
| [ ] | TC-PROF-02 | Profile changes survive a restart | |
| [ ] | TC-FSRS-02, TC-FSRS-03 | Rating cards; "Nothing due" afterwards | FSRS-02 was partial: rate one card Again |
| [ ] | TC-CHAT-02 | Grammar card for 難しいでした | |
| [ ] | TC-CHAT-03 | Add a word from a reply to flashcards | |
| [ ] | TC-VOICE-03 | Speak to the AI; reply appears and is spoken | Core voice requirement; note the time |
| [ ] | TC-VOICE-01, TC-VOICE-02 | Read aloud: score and wrong-word highlight | |
| [ ] | TC-VOICE-07, TC-VOICE-08 | Speaking practice: Lotl asks aloud, you answer by voice; "Say it again" | New 5 Dec |
| [ ] | TC-CONT-04, TC-UI-01 | Example sentence on a card; romaji / romaja / pinyin switch | New 5 Dec |
| [ ] | TC-CHAT-09 to TC-CHAT-12 | Mistake cards, level tag, session report, slow network | |
| [ ] | TC-UI-06, TC-UI-07 | Laptop and phone layout sweep | |
| [ ] | TC-VOICE-04 | Microphone denied: clear message, no crash | |
| [ ] | TC-RP-01, TC-RP-02 | Café roleplay to the end; small talk redirected | RP-01 failed on 10 Nov and was fixed: re-test |
| [ ] | TC-CERT-01, TC-CERT-02 | Mock test scored; kana-only answer accepted | |
| [ ] | TC-DASH-01 | Progress: readiness, recall with n and CI, charts | |
| [ ] | TC-PRIV-01 | Delete voice data | |
| [ ] | TC-AR-10 | Camera AR on the hosted demo: Scan, What's this?, hunt | New 4 Dec (ADR-025); laptop AR cases are in C |

## B. Rest of the phone checks (about 2 hours)

TC-AUTH-01 (finish), TC-AUTH-03, TC-AUTH-05 (needs Google provider), TC-PROF-01 (finish),
TC-PRIV-02, TC-FSRS-04, TC-FSRS-05, TC-UI-01 to TC-UI-05, TC-KANA-01 to TC-KANA-03,
TC-LISTEN-01, TC-FSRS-06, TC-FSRS-07, TC-CHAT-04, TC-CHAT-05, TC-CHAT-06, TC-CHAT-08,
TC-DASH-03, TC-VOICE-05, TC-LANG-01 to TC-LANG-04 (all four courses now load on the hosted
demo), TC-VOICE-06 (Korean speech, hosted), TC-SEC-01 to TC-SEC-03.

Duplicate IDs fixed 3 Dec: the tab-switch rating case is now TC-FSRS-07 and the weak-word chat
case TC-CHAT-08. TC-PRIV-03 (in-app consent) no longer applies: the screen is off (v0.21).

## C. Laptop setup only

- Camera AR with the local detector: TC-AR-01 to TC-AR-09, TC-PRIV-04. The hosted demo has its
  own AR case (TC-AR-10, cloud vision, tap-to-scan).
- Live rooms (TC-LIVE-01 to TC-LIVE-07) are on in the hosted demo too; they need two devices or
  accounts.
- TC-RES-01 (RAM budget) and TC-CHAT-07 (the tuned local model).

## D. Evaluation (objective O3, most of the V&V marks)

| Done | Task | Requirement | Script |
|---|---|---|---|
| [ ] | UAT with 10–15 participants, then the SUS questionnaire | NFR-USAB-01, NFR-ACC-02 | `eval/sus_summary.py` |
| [ ] | 20 recordings p01–p20 → speech accuracy (kana CER) | NFR-ACC-01 | `eval/asr_cer.py` |
| [ ] | Spoken-turn latency, p50/p95 per stage | NFR-PERF-01 | `eval/voice_latency.py` |
| [ ] | Hosted demo latency over about 20 turns → `eval/results/hosted_spike.csv` | NFR-ACCESS-01, ADR-023 | |
| [ ] | FSRS retention from real review logs | NFR-EVAL-01 | `eval/fsrs_retention.py` |
| [ ] | Grammar held-out set, reply ratings, cert similarity labels (M3) | FR-CHAT-02, FR-CERT-02 | `eval/` |

Discuss each result against the literature in the report, as the rubric requires. Only anonymised
aggregates go in the repository; no recordings, transcripts or responses.
