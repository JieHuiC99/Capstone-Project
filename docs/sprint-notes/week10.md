# Week 10 (30 Nov – 6 Dec 2026)

## Evaluator access (ADR-022, NFR-ACCESS-01), 30 Nov 2026

- **Goal:** lecturers and examiners can try Lotl through a web link (and later an APK) without the laptop's Wi-Fi
  or a dev server, with every feature kept and no card or recurring cost.
- **Hosting attempts:**
  - Hugging Face Docker Spaces: the new-Space page now says "Gradio and Docker Spaces require a paid plan".
    Rejected.
  - Azure for Students: signed in with the Sunway account, the signup answered "You're not eligible for this
    benefit". Rejected for now (the GitHub Student Developer Pack may reopen it).
  - Oracle Always Free needs a card; ngrok's free plan has 1 GB and about 20k requests a month and a browser
    warning page. Neither was used.
- **Chosen: laptop + Cloudflare quick tunnel.**
  - `cloudflared` 2026.11.2: the standalone exe from Cloudflare's GitHub release, signature Valid (Cloudflare,
    Inc.), runs under Smart App Control.
- **Built:**
  - `scripts/api-relay.mjs` one-origin mode: `/api` and `/admin` go to Django, `/static/`, `/live/ws` to
    realtime, everything else to the web export.
  - Opt-in proxy and HSTS settings; the health check runs `SELECT 1`.
  - The web build's `same-origin` API address (`mobile/src/lib/api-base-url.ts`).
  - `demo.ps1 -Tunnel`, which prints and copies the link.
  - `deploy/server/` (Docker Compose + Caddy) kept ready for a future server.
- **Measured** through a real tunnel (`eval/results/tunnel_spike.csv`):
  - health 200, p50 89 / p90 117 ms (n = 10);
  - web routes 200; `/api/me/` 401 without a token;
  - HTTPS detected (HSTS returned);
  - `/live/ws` opened and a fake token was refused.
- **Tests:**
  - relay 13/13 (4 new);
  - backend `test_hosted_demo.py` 3/3;
  - mobile `api-base-url.test.ts` 3/3.
- **Still to do:**
  - TC-ACCESS-01 from the phone on mobile data, with a fresh same-origin web build;
  - web parity for voice, AR uploads and audio playback (Phase 2);
  - the APK (Phase 4).

## Web parity for voice and AR (Phase 2), 30 Nov 2026

- **Problem:** in the browser, uploads used expo-file-system's `File`, which does not exist on web, and the
  browser recorded WebM/Opus, which the speech service cannot decode (L-63).
- **Built:**
  - `hooks/use-voice-recorder.web.ts`: same interface as the phone hook. It records through an AudioWorklet,
    resamples to 16 kHz and encodes 16-bit PCM WAV (`lib/wav.ts`). Metro picks it up automatically for web, so
    practice, shadowing, voice chat, live rooms and AR "say it" need no screen changes.
  - `lib/upload.ts`: one upload helper (a `File` on the phone, `fetch(blob:/data:)` in the browser), used by
    voice, live rooms and AR frames.
  - Authenticated reply audio on web: fetched with the token, played from an object URL, released when the
    next clip replaces it.
  - Reminders are skipped on web, where there are no local notifications.
  - Static pre-render: the `same-origin` API base is empty while Expo pre-renders pages in Node.
- **Measured and checked:**
  - A WAV built by the compiled `wav.ts` from synthetic clip s1 (22.05 kHz → 48 kHz → 16 kHz) gave the same
    transcript as the original through `/decode` and `/transcribe` (私は毎日学校に行きます。).
  - The same-origin web export built with no errors and loaded on the sign-in page with no console errors,
    centred at 1440 px wide.
  - jest 214/214, `tsc` clean.
- **Not yet tested (needs the developer's sign-in):**
  - a browser voice turn with a real microphone;
  - AR on a webcam;
  - reply audio playback;
  - the signed-in layout on a wide screen.

## Tunnel test on another network, 1 Dec 2026

- **Problem 1:** `demo.ps1 -Tunnel` printed "No tunnel link yet". Windows PowerShell 5.1 turned cloudflared's
  stderr log lines into errors, and the tunnel window stopped on the first one. Fixed in acaf7bf: the window
  continues on them, and cloudflared writes `--logfile`.
- **Problem 2:** on a campus Wi-Fi (172.18.x), cloudflared's pre-check failed: outbound port 7844 was blocked over
  both UDP and TCP (`hard_fail=true`). The 30 Nov run from home Wi-Fi had logged `hard_fail=false` and then
  `Registered tunnel connection`.
- **Change:** `demo.ps1` now waits for "registered" (prints and copies the link) or for a failed pre-check (warns
  to switch the laptop to a phone hotspot or other Wi-Fi). Before, it printed a link Cloudflare had named but could
  not connect.
- **Consequence:** only the laptop needs a network that allows port 7844. Evaluators open the link from any
  network. The demo checklist and L-64 are updated.

## Hosted demo on Render and the always-on plan (ADR-023, ADR-024), 2–3 Dec 2026

- **Deployed:** Render free web service `lotl-demo` (Docker, Singapore) serving the web build, the API and live
  rooms from one origin, with Groq for chat and speech-to-text. On 3 Dec the server migrates and seeds the
  database on start, a restart loop was fixed (the one-off seed job had counted as a stopped service), and the
  service moved from Oregon to Singapore (Oregon added about 120–150 ms to each database query).
- **Check, 3 Dec:** `GET /api/health/` returned 200 `{"status":"ok","database":"ok"}` in 1.4 s.
- **Problems reported:** Expo Go needed a new QR code whenever the laptop's network or `expo start` changed,
  because the phone app used the laptop's Wi-Fi address; the first load after a quiet spell was slow (Render
  sleeps after about 15 minutes); AI features failed on the hosted and laptop web builds (cause not yet
  diagnosed; no Groq key in the laptop's `backend/.env`).
- **Changes:**
  - Groq client: one retry after a short rate limit (Retry-After ≤ 3 s); a rejected model is named in the log.
  - Hosted runs allow one level-check retry instead of two.
  - `/api/features/` names the model that actually answers (`groq:…` on the hosted demo).
  - `/api/health/?deep=1` also reports whether the model answers (cached for a minute).
  - `mobile/eas.json`: an APK profile pointed at the hosted server (ADR-024).
  - Tests: 6 new (775 passed, 5 skipped).
- **Next:** diagnose each AI feature with a Groq key on the laptop and from the Render logs; build the APK and run
  TC-ACCESS-01 on mobile data with the laptop off; create the uptime monitor; measure hosted latency
  (`eval/results/hosted_spike.csv`).

## Hosted AI failure found and fixed, 3 Dec 2026

- **Cause:** Groq's model list for the account (`GET /openai/v1/models`) no longer had `llama-3.3-70b-versatile` or
  `llama-3.1-8b-instant`, the hosted chat and JSON defaults. Every hosted reply, grammar LLM check and roleplay
  classification failed, which the app showed as "partner not available". `whisper-large-v3` was still listed.
- **Candidates tried** (one N5 chat turn, 64-token cap; one JSON grammar check):
  - `qwen/qwen3.8-27b`: about 2 s, simple kana replies, valid JSON.
  - `openai/gpt-oss-120b`: empty reply at the 64-token cap unless reasoning was set to low; replies used more
    kanji.
  - `openai/gpt-oss-20b` (reasoning low): about 2–3 s, valid JSON.
- **Rate limits** (response headers): 1,000 requests a day and 8,000 tokens a minute per model.
- **Change:**
  - Replies use `qwen/qwen3.8-27b` with reasoning off.
  - JSON checks use `openai/gpt-oss-20b` with low reasoning and 256 extra tokens for the thinking, so the two
    have separate limits.
  - The reasoning settings are environment variables (`GROQ_*_REASONING_EFFORT`).
- **Check through the app's own code** (laptop, hosted engine settings, real Groq calls):
  - 3 chat turns at N5 took 2.5–4.5 s, all with level-checked replies.
  - Grammar on "がっこうを いきます" found を→へ (LLM) in 2.1 s; on "おいしいでした" the rule fired in 2.2 s.
  - The roleplay classifier picked "order" for "すしを ひとつ おねがいします" and none for small talk, in about
    1.8 s.
  - Speech recognition answered in 2.4 s. A pure tone was heard as "はい", a known Whisper behaviour on
    non-speech.
- **Tests:** 776 passed, 5 skipped.
- **Not yet checked:** the full flow through the web app and on Render after the next deploy.

## Hosted AI live on Render, 3 Dec 2026

- After deploying `d33b305`/`4ba008c`, `/api/health/?deep=1` on Render reported `"model":"unavailable"`, although the
  same Groq key worked from the laptop.
- **Cause:** the key stored in Render's dashboard carried surrounding whitespace, which broke every Groq call.
- **Change (`6862b7e`):**
  - The server trims the key.
  - A failed model check now reports a reason (`model_detail`, e.g. `HTTP 401`) and logs Groq's message, with the
    key masked.
- **Check:** after deploying `6862b7e`, `/api/health/?deep=1` returned `{"status":"ok","database":"ok","model":"ok"}`.
- **CI:** also fixed. `requirements-dev.txt` had not been recompiled after `jieba`/`pypinyin` were added (14 Mandarin
  tests failed on CI only), and the SQLite-only `seed_demo` test now skips on PostgreSQL.

## In-app consent screen switched off, 3 Dec 2026

- **Developer decision:** the app no longer opens with the research consent screen. `STUDY_CONSENT_VERSION` now
  defaults to 0, so after sign-in the app goes straight to the level choice.
- **Consent for the study:** UAT consent stays with the signed consent form, already checked at the start of every
  session (`docs/uat/session-script.md`), so NFR-PRIV-01 still holds.
- **Turning it back on:** the screen's code and tests are kept. Setting `STUDY_CONSENT_VERSION=1` brings it back.
- **Docs:**
  - Requirements v0.21.
  - TC-PRIV-03 marked N/A.
  - Duplicate test-case IDs renumbered (TC-FSRS-07, TC-CHAT-08).
  - TC-ACCESS-01 now uses the hosted web link and the APK.
- **Tests:** 778 passed, 5 skipped.

## Camera AR, all courses and more speech languages on the hosted demo, 4 Dec 2026

- **AR spike (ADR-023 H4):**
  - The 10 own AR photos were shrunk to phone-frame size and sent once to Groq's vision model
    (`qwen/qwen3.8-27b`) through the new engine.
  - Results: 6 of 7 labelled objects boxed; What's this? right within the top 3 for 6 of 7;
    wrong extra tags on 3 photos; detect p50 1.2 s.
  - Each call costs about 2,200 tokens against a 7,000-a-minute limit
    (`eval/results/ar_groq_spike.csv`).
- **Hosted AR (ADR-025):**
  - `ar.engines.GroqVisionDetector` gives the same answers as the vision service, so views,
    mapping, hunt and Say it are unchanged.
  - Tap-to-scan (`ar_live_labels: false`): one frame per tap of **Scan**, at most 8 a minute per
    learner.
  - Fixed: the web camera sent PNG frames, which the server refuses; AR frames are now JPEG
    everywhere.
- **All courses on hosted:** `start.sh` loads the Korean, Mandarin and English packs and the
  demo tutors when missing, then the camera words.
- **Speech languages:**
  - `VOICE_ASR_LANGUAGES` and `AR_SAY_LANGUAGES` are now settings; the hosted demo uses
    ja, zh, ko, en.
  - Fixed: spoken chat was always transcribed as Japanese; it now uses the conversation's
    language.
  - The app hides the microphone for languages the server cannot transcribe
    (`speech_languages`).
- **Google sign-in on the web:** the popup now hands the code back
  (`WebBrowser.maybeCompleteAuthSession()` in `auth-callback`). The provider still has to be
  enabled in Supabase (README).
- **Docs:** ADR-025, ADR-023 H4 result, L-67, L-68, TC-AR-10, TC-VOICE-06, README hosted
  differences.
- **Tests:** backend 794 passed, 5 skipped; app 227 passed (39 suites, including the new
  tap-to-scan hook tests).

## 4 Dec 2026 (later): full-screen AR, laptop web layout, HCI review

- **Merged** the first-person 3D café branch into `main` (merge commit; the café roleplay now
  opens the 3D world).
- **Fixed:** Profile listed only Japanese and English on the hosted demo. The start-up check
  counted the camera words as a loaded course, so the Korean, Mandarin and English packs were
  never seeded (`test_FR_LANG_01_camera_words_alone_do_not_make_a_language_available`).
- **AR:** the camera fills the screen; mode chips float at the top, controls sit in a frosted
  bottom sheet; a sweep animation shows while a scan runs.
- **Web layout at 1024 px and wider** (phone layout unchanged): left sidebar with a rotating
  "Try something new" card; Home with a two-column Today area and an "Explore Lotl" tile grid;
  Learn in four skill groups with time estimates; Progress as a two-column dashboard with
  collapsible sections and a loading skeleton; hover lift and a visible focus ring on web.
- **Review shortcuts (web):** Space or Enter shows the answer, 1–4 rate, ? lists the keys.
- **Docs:** `docs/hci-review.md` (Nielsen heuristics and WCAG, before/after), TC-UI-06, L-69.
- **Tests:** app 259 passed (45 suites); backend 795 passed, 5 skipped.

## 4 Dec 2026 (evening): phone layout in the web style

- Pushed the café merge, the languages fix, full-screen AR and the laptop layout to `main`.
- **Phone layout** (`docs/hci-review.md`, "Phone layout"):
  - In-page header with the Lotl logo instead of the navigation bar.
  - Home: a hero card with the main action, a compact goal-and-figures row and an Explore carousel.
  - Learn: 2-column tiles and jump chips.
  - Progress: key figures, then Overview, Memory, and Exam & voice segments.
  - Light haptics (`expo-haptics`, added with `npx expo install`; needs a new APK).
- **Docs:** TC-UI-07; L-69 updated.

## 4 Dec 2026 (night): fuller café merged; sign-in redesign

- Merged the café branch again (`5c40536`: fuller café, hover glow, landscape on Android, drills in all four languages).
- **Sign-in and start screens:**
  - New `AuthLayout`, used by sign-in, sign-up, password reset and the code screen: a split screen on laptops and a gradient hero on phones.
  - "Continue with Google" comes first.
  - A `Wordmark` component reads `fonts.brand`, so a custom Lotl font can replace Figtree in one place.
  - The walkthrough gives each card a coloured stage.
- **Tests:** app 276 passed (49 suites).


## 5 Dec 2026: completion audit; conversation feedback

- **Audit** (`docs/audit-2026-12.md`):
  - mistake cards, the level check and out-of-level words worked in the backend but were not shown in the app
  - the level check applies to Lotl's replies, not the learner's
- **Fixes:**
  - grammar status says when only the rules ran (`checked_by`)
  - a turn id stops a retried send from being saved twice (typed and spoken)
  - free chat uses the per-language level for the prompt
  - the web microphone's audio context is resumed inside the tap
  - word and report dialogs use a sheet (`Alert` does nothing on the web)
  - the Report menu names the course language
  - the role-play ending praises in the course language
- **New (requirements v0.22):**
  - FR-CHAT-09: a feedback line per message with a more natural wording (from the same grammar call), level words and mistake cards
  - FR-CHAT-07 in the app: the "Simplified / Adjusted" tag and dotted out-of-level words with their meaning
  - FR-FSRS-06: mistake cards tagged `mistake` (migration `learning/0014`), a "My mistakes" filter, "Practise my mistake cards"
  - FR-VOICE-08: "Say it again" (`POST /api/conversations/{id}/repeat/`, migration `voice/0007`)
  - FR-CHAT-10: conversation summary (`GET /api/conversations/{id}/report/`)
- **Docs:**
  - TC-CHAT-09..12 and TC-VOICE-08
  - L-70 and L-71
  - `hci-review.md` conversation section
  - `demo/final-demo-script.md`
- **Tests:** backend 824 passed, 5 skipped; app 308 passed (52 suites); `tsc` clean.

## 5 Dec 2026: layout check on small phones (NFR-USAB, HCI)
- **Method:** every screen of the web build was checked at 320×640, 360×740 and 1280×800. A script listed text outside the screen, outside its card, or overlapping other text; the changed screens were also checked by eye.
- **Found and fixed:**
  - the study calendar cut off the latest months on phones; it now shows the most recent weeks that fit and says so
  - review cards: a long answer could cover the rating buttons; the card now grows with the taller side
  - on a laptop, the Badges card was shorter than its badges and overlapped the next card
  - Lotl gallery spilled out of its card; Home greeting broke inside こんにちは; "Exam & voice" was cut off
  - chips, buttons, tags and section titles now shrink or wrap instead of pushing past the edge
  - the chat and live-room message bars, the screens outside the tabs and both bottom sheets keep clear of Android's navigation bar; sheets scroll when long
  - the intro slides scroll and use a smaller picture on short screens; the AR panel stacks on phones and is capped at 55% of the screen
  - "End the room" moved to the live room's header
- **Not covered:** large system font sizes and real Android devices (only the web build was measured).
- **Tests:** app 309 passed (52 suites); `tsc` clean.

## 5 Dec 2026: fixes from the user's walkthrough (Korean course, web)
- **Home (laptop width):** the greeting was squeezed into a one-character column beside the language switcher. The switcher now has its own row and the greeting text keeps at least 240 px.
- **Review works like Anki (FR-FSRS-01/02):**
  - a card rated Again or Hard that is still in learning comes back in the same session
  - the server's due queue shows learning cards up to 20 minutes early (Anki's learn-ahead limit), but never review cards
  - each rating response now includes the next-interval preview
- **Listen made no sound (FR-VOICE-02):**
  - in a browser, expo-speech waits for a `voiceschanged` event that may never fire, and the app cached that waiting promise, so every later Listen was silent
  - fixed: the voice lookup now gives up after 1.5 s and asks again next time, and the app waits briefly after stopping speech, because Chrome drops speech queued at the same moment
  - when the device has no voice for the language, a banner now says so and gives install steps for the phone or for Windows/Chrome
- **Look & label (FR-AR-01/03):**
  - Say it: tapping a hidden tag now starts the microphone; a labelled "Stop and check" button replaces the unlabelled icon; the result shows a verdict, the word, its meaning and what was heard
  - the hosted (tap-to-scan) mode scans when the camera opens and then every 20 s while idle; Scan still looks at once
  - scan errors are now shown (they were hidden unless the loop stopped)
  - "New" badges removed from the Look & label and Read & mine tiles and from the Home feature tile
- **Texts follow the course language:** placeholders in listening and mock-test answers and in the tutor word list; Profile ("Start with Hangul letters / pinyin sounds", "Show furigana / pinyin", hidden for Korean and English; the voice line names the course language); alphabet screen titles, lesson praise and the Home "Start with…" card; the readiness note names JLPT, TOPIK, HSK or a CEFR exam.
- **Tests:** backend 829 passed, 5 skipped; app 320 passed (53 suites); `tsc` clean; ruff clean.

## 5 Dec 2026: speaking features from the walkthrough
- **Mic level (FR-VOICE-01):** the record button's ring and bars now follow the microphone's loudness instead of pulsing on a timer:
  - Android: expo-audio metering in dBFS
  - web: RMS of the captured samples
  - after 2.5 s with nothing heard, the label says "Can't hear you"
- **Speaking practice is a conversation (FR-VOICE-07, requirements v0.23):**
  - `POST /api/conversations/ {"mode": "voice"}` starts with an authored question from Lotl in the course language, with its English
  - the app reads the question aloud, offers a large microphone (typing is one tap away) and reads every reply aloud
  - answers go through the normal chat turn (speech recognition, grammar feedback, level check)
  - the Japanese, Chinese and English openers pass the level checker at N5 / HSK 1 / A1; one Japanese opener used 週末 (not N5) and was replaced after the test caught it
  - the sentence-reading screen moved to "Read aloud", so FR-VOICE-03/04 and the CER evaluation are unchanged
- **Romaji / pinyin / romaja (FR-UI-01):**
  - new `profile.romanization` per course (migration `accounts/0010`)
  - Japanese: furigana and a romaji line (Hepburn, from the kana reading)
  - Korean: a romaja line (Revised Romanization with linking, nasalisation and ㄹ rules)
  - Chinese: the pinyin above characters now has its own switch
  - limitation L-72
- **Not yet checked in the browser:** the local server uses the shared database, which gets the new column only on the next Render deploy; the mic level needs a real microphone.

## 5–6 Dec 2026: content, level-control evidence and a focused product

- **Example sentences (FR-CONT-04, requirements v0.23):**
  - Tatoeba per-language exports downloaded into the git-ignored `backend/data/tatoeba/` (CC BY 2.0 FR)
  - `build_examples` keeps one sentence per word: it must contain the word and pass the level checker (not Korean, L-51); translated, polite and complete sentences are preferred
  - coverage: Japanese 1,241 of 1,381 words (N5 and N4), Korean 155/157, Mandarin 166/176, English 179/185
  - `seed_examples` stores them on every hosted start; the review card shows the sentence with its English and reads it aloud
  - limitation L-73
- **Supervisor question "how do we know the AI follows each certificate and level?":** answered in `docs/level-control.md`
  - not trained per certificate; every reply is checked word by word against the published lists, retried, then replaced by an authored line
  - English is report-only and Korean is not checked
  - `eval/level_compliance.py` counts the stored verdicts per language, level and model; on 5 Dec the database held 2 checked replies, too few to report
- **Bug found while testing:** English allowed phrases were removed with a plain replace, so "hi" split "this" and "ok" split "book" and ordinary English replies were reported out of level; fixed with word boundaries and a regression test
- **JLPT N4 cards (FR-CONT-01):** a learner at N4 got no new cards because only N5 words were seeded; `seed_n4` adds 660 N4 cards (the checker's 668 N4 entries minus words already at N5 and duplicate spellings)
- **Dashboard:** the alphabet skill also counts Hangul and Pinyin lessons (was Japanese only)
- **Scope trimmed:**
  - the 3D world spike (station plaza, `/world-spike`) removed; the café stays (ADR-021)
  - the tutor directory, demo tutors and bookings removed, FR-TUTOR-03 Won't (migration `tutoring/0002`, ADR-015, L-38); sharing and word lists unchanged
- **Updated rubric read** (`CP2 Rubrics_Update_2026.pdf`): report 50 %, presentation 40 % with V&V 12 %; the plan now prioritises device verification, measured evaluation and the report evidence over new features
