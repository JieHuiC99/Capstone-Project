# Phone-browser checklist: the cases only a real phone can verify

Since 8 Dec the product is web-first (ADR-028): these checks run in **Chrome on an Android phone**,
on the hosted link. They need a microphone, the phone's voices, mobile data or a browser restart. Everything else is checked in the browser on the hosted site (`docs/test-cases.md`).

**Before you start**
- Open `https://lotl-alpha.vercel.app` in Chrome on the phone (no install). The database must already be
  up to date (Actions → Migrate hosted database): migrations `accounts/0010`, `tutoring/0002`, plus `seed_n4` and `seed_examples`.
- Install the Japanese voice: Settings → Accessibility → Text-to-speech → Google →
  install voice data → Japanese.
- Record the device below. It is the "named device" for NFR-COMPAT-01.

| Device model | Android version | Chrome version | Date tested | Network |
|---|---|---|---|---|
| | | | | Wi-Fi / mobile data |

Tick **P** (pass) or **F** (fail). For a fail, write one line on what happened. I transcribe the
results into `test-cases.md` and `traceability.md`.

## Must (do these first, about 35 minutes)
| # | Case | Steps | Expected | P/F, note |
|---|---|---|---|---|
| 1 | TC-ACCESS-01 | Laptop **off**, Wi-Fi off, mobile data on. Open Lotl and sign in | Signs in and Home loads (the first request after a quiet spell takes a few seconds) | |
| 2 | TC-AUTH-02 / TC-PROF-02 | Sign out, sign in again. In Profile, switch the reading aid (furigana) off. Close the app fully (swipe it away) and reopen it | Still signed in; the switch is still off | |
| 3 | TC-FSRS-02 / 07 | Review: rate a new card **Again**, then another **Hard** | Both come back in the same session; the session ends only when none are left | |
| 4 | TC-FSRS-03 | Finish every card due today | "Session complete!" with when the next cards are due | |
| 5 | TC-VOICE-01 | Read aloud → record a sentence | The ring and bars move with your voice; a score and "We heard" are shown | |
| 6 | TC-VOICE-02 | Read aloud the same sentence badly (skip a word) | A lower score, and the missed part is marked | |
| 7 | TC-VOICE-03 | Chat → tap the mic, say おはようございます | Transcript appears and the reply is **spoken** in a Japanese voice; note the seconds from stop to the spoken reply | |
| 8 | TC-VOICE-04 | Chrome → site settings for the link → block the microphone. Tap the mic | A clear message on how to allow it; no crash | |
| 9 | TC-VOICE-07 | Learn → Speaking practice | Lotl speaks first; you answer by voice; Lotl answers aloud | |
| 10 | TC-RP-01 / 02 | Roleplay → Café, order a drink by voice or text | The scene moves forward; a wrong answer gets a hint, not a dead end | |
| 11 | TC-CHAT-02 / 03 | Chat: write 私は学生ですか (wrong particle or ending), then tap a word in the reply | Grammar feedback appears; the word can be added to cards | |
| 12 | TC-PRIV-01 | Profile → Delete voice data → confirm | A confirmation, then the voice history is empty | |

## Should and Could (about 25 minutes)
| # | Case | Steps | Expected | P/F, note |
|---|---|---|---|---|
| 13 | TC-CONT-04 | Review a new word, show the answer, tap the example | The sentence is spoken; English is under it | |
| 14 | TC-UI-01 | Profile → switch romaji on (Japanese) and romaja on (Korean course) | A roman line appears under Lotl's replies; switching off hides it | |
| 15 | TC-LISTEN-01 | Learn → Listening, one round | The sentence is spoken; your typed answer is scored | |
| 16 | TC-KANA-03 | Hiragana lesson 1 | Each kana is spoken in Japanese; finishing adds the cards | |
| 17 | TC-AR-10 | Look & label, point at a cup or a book; then tap a hidden tag | Tags appear after the scan; tapping a hidden tag starts "Say it"; "Stop and check" gives a verdict | |
| 18 | (removed) | Push reminders need the native app (ADR-028, L-77) | - | - |
| 19 | TC-FSRS-05 | Load Review, switch on airplane mode, rate 2 cards, switch it off | The ratings sync; no card is lost or doubled | |
| 20 | TC-UI-07 | Look through every tab on the phone | Nothing is cut off or overlapping | |
| 21 | Course switch | Switch to Korean, Chinese and English, one Review card and one chat message each | Text, voice and placeholders are in that language | |
| 22 | N4 | Profile → level N4 (Japanese) → Review | New cards are N4 words, for example 踏む or 盗む | |

## Latency (for NFR-PERF-01; about 10 minutes, any day this week)
- Do 30 spoken chat turns: short sentences, Wi-Fi, app in front.
- The app records each turn's timing itself (`voice_attempts`).
- Afterwards, `python eval/voice_latency.py` writes `eval/results/voice_latency_*.csv`.
