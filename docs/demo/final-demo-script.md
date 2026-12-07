# Demonstration script (supervisor demo 7 Dec 2026; reused for the examiner session, about 15 minutes)

- **Story:** "A learner preparing for JLPT N5 talks with Lotl. Every mistake is explained, turned into their own spaced-repetition card and practised aloud, and Lotl keeps its replies at their level, saying so when it has to simplify."
- **Real data only.** Every step below calls the live backend. Nothing is scripted except the authored role-play lines and the fallback lines, which are part of the design (FR-RP-01, FR-CHAT-07).
- Use `checklist.md` for the setup. This file is the order of the demonstration.

## Before you start (10 minutes before)
1. Open `https://lotl-demo.onrender.com/api/health/?deep=1`. Expect `status, database, model: ok`. If the model is not ok, see "If something fails".
2. Sign in on the phone (APK) and on the laptop browser with the demo account. Japanese N5.
3. Phone: the Japanese text-to-speech voice is installed (Profile → Test voice). Microphone allowed.
4. Start a **new** conversation (Conversation → New) so the summary covers only the demo.

## The journey
| # | Show | Do | Point out |
|---|---|---|---|
| 1 | Onboarding and level | Sign-in screen, then Profile → level N5 (Japanese) | One level per language (FR-LANG-05). The level drives the replies, the feedback and the new cards: at N4 the deck now gives N4 words (FR-CONT-01) |
| 2 | Typed chat and grammar | Type `日本語は難しいでした。` | The line under the message: **1 grammar fix · a more natural way · 1 card added**. Open it: the rule fix with its explanation, the AI's more natural wording (labelled as a tip), the words used with their level |
| 3 | Mistake card | Tap **1 review card added** | Browse opens on **My mistakes**. Tap **Practise these now**: the "Fix the sentence" card in Review, scheduled by FSRS |
| 4 | Level control | Back in chat, type `経済について教えてください。` (ask about a hard topic) | If a reply shows **Simplified for N5** or **Adjusted to N5**, tap it: Lotl explains which words were too hard. If none appears, say: "most replies pass first time; the tag only appears when the checker had to act". Then show step 5. For the method and its limits, point to `docs/level-control.md` |
| 5 | Out-of-level words | Switch to English (Home → language), chat at A1 about work or the economy | Words above A1 have a dotted amber underline (English is report-only). Tap one: its level, then **Add to my cards** |
| 6 | Voice | Back in Japanese, tap 🎤 and say `週末に映画を見ました。` | The transcript is grammar-checked like typed text; the reply is spoken. Under the message, **Say it again**: tap the speaker, then 🎤, and read it. Score out of 100 and "We heard: …"; red words were heard differently |
| 6b | Speaking practice | Learn → **Speaking practice** | Lotl asks a question aloud first; answer with the big microphone (or "Type instead"); every reply is read aloud and checked like chat (FR-VOICE-07) |
| 7 | Revision | Review tab; reveal a new word; tap the example; rate one card **Again** | FSRS intervals on the buttons; the mistake card among the due cards; the Tatoeba example sentence with English, read aloud (FR-CONT-04); the Again card comes back in the same session (learn-ahead) |
| 7b | Reading aids | Profile → romaji on; then a chat reply | A romaji line under Lotl's reply; in the Korean course the same switch gives romaja, in Chinese pinyin (FR-UI-01) |
| 8 | Progress | Progress → Overview / Memory; Weak points | Recurring errors and **Practise my mistake cards** |
| 9 | Summary | Conversation → **Summary** | Messages, fixes, cards, average say-again score, what to watch, more natural ways, and one **next step** |

## What to say if asked
- **"Is the level check applied to the learner?"** No. It checks Lotl's replies. The learner may use any word; words above their level are praised as stretch words.
- **"Is the natural wording correct?"** It is AI-generated and filtered (same language, at the learner's level, not just a copy), but not evaluated (L-70). Rule findings are the trusted feedback, and only rule findings become cards (L-16).
- **"Is this pronunciation assessment?"** It compares what the recogniser heard with the target, normalised to kana (L-18, L-71). It is not acoustic analysis.
- **"Does this cost API calls?"** The new feedback adds no model call: the wording comes from the grammar check's own JSON (FR-CHAT-09's acceptance criterion).
- **"How do you know the AI follows each certificate and level?"** It was not trained on them. Every reply is checked word by word against the published lists (JLPT N5/N4, HSK 3.0 levels 1–2, CEFR-J A1/A2), retried, and replaced by an authored in-level line if it still fails; English is only measured and Korean is not checked (no licensed TOPIK list). Two numbers will be reported after the UAT: how often the model alone stayed in level, and how often the learner saw an in-level reply (`docs/level-control.md`, `eval/level_compliance.py`).

## If something fails
| Symptom | What to do |
|---|---|
| "Checked by the grammar rules only" | Groq's per-minute limit was hit. Wait 60 s; the rule feedback still works. Say so: it is the honest status, not a bug |
| "Lotl is taking longer than usual" | Tap send again; the same message is not saved twice (FR-CHAT-01) |
| No spoken reply | The device has no voice: the notice says so; use Listen after installing the voice |
| Health not ok | Laptop route in `checklist.md` (Ollama, `demo.ps1`) |
