# Week 11 (7 – 13 Dec 2026)

## 7 Dec 2026: whole-project audit and fixes

Three read-only audits (app, backend and deployment, documentation) found no security or deployment
blocker: every view is scoped to the caller, RLS covers every table, and nothing imports removed code.

- **App bugs fixed:**
  - letter cards (kana, Hangul, pinyin) would have shown their stored example *word* object as a sentence; the API now sends only text examples and the card shows them only on word cards
  - Korean and Mandarin letter cards spoke with the Japanese voice and showed the Japanese voice warning; every card now uses the course voice
  - QR join for live rooms could not scan in the APK (`barcodeScannerEnabled` was off)
  - the alphabet chart showed empty "Voiced" and "Combinations" groups for Korean and Mandarin
  - Shadowing offered scored rounds where the server cannot transcribe the language; it now offers listen-and-repeat
  - ten screens could only show an error after a cold-start timeout; they now have **Try again**
  - onboarding asks Korean and Mandarin beginners about Hangul and pinyin, not only Japanese about hiragana
  - smaller: "Read aloud" heading, leftover tutor-booking wording, a neutral network message on the hosted app, debug logs only in development, no "not available" flash while settings load
- **Backend and deployment:**
  - per-learner rate limit on model turns (chat, spoken turns, read aloud, say it again; `TURN_RATE`, 30 a minute), so one account cannot use up the shared Groq quota
  - Django admin only with `DEBUG` on (it was reachable through the hosted relay)
  - `seed_n4` can no longer turn N5 words into N4 cards; `seed_examples` writes in batches and removes examples a rebuild dropped
  - `start.sh` warns when `SUPABASE_SECRET_KEY` is missing and prints why it stopped
  - CI: missing-migration check, deploy-script syntax check, Supabase API roles created so the RLS revoke path is tested; deploys only from `main`
- **Documentation:** test-case links completed in the traceability matrix, stale counts and dates refreshed (880 backend tests, 323 app tests, 83 manual cases), demo script updated with today's features and the level-control answer, ADR index added, data model updated, phone checklist `docs/demo/device-checklist.md`, limitation L-74
- **UAT setup kept as planned:** the UAT runs on the laptop setup with the local models, examiners use the hosted demo; `level_compliance.py` reports the two models apart

## 9 Dec 2026: Phase 1 fixes from the hosted-app walkthrough

- **Café full screen (FR-WORLD):** the laptop `html { zoom: 0.9 }` rule no longer applies while a 3D world is open (`useFullScalePage` adds a class to `<html>`), so the canvas fills the window and pointer positions match the scene.
- **Globe:** with reduced motion on, the Home globe keeps a slow turn (0.08 rad/s instead of 0.25) and can still be dragged; bobbing, leaning, orbit beads and ripples stay still.
- **Profile (FR-AUTH-02):** the display name saves on its own (on blur, Enter or Save name) and resyncs from the saved profile; a refused reminder permission no longer stops a save (on the web it always refused, so every save failed for learners with reminders on); the two delete confirmations use the action sheet, as `Alert.alert` does nothing in a browser.
- **Offline sync (FR-FSRS-05):** Review and deck study both rate through `rateOrQueue`, with a client review id from the start; server errors and cold starts (5xx, 401, 408, 429) keep the rating; concurrent syncs share one run, and a rating queued during a sync is no longer overwritten.
- **Home (FR-UI-02):** Streak, Words learned, Due today and Exam readiness (with an explanation) replace Goal, 7 days, Recall and Ready; recall is on Progress and appears from 10 reviews.
- **Language dropdown (FR-LANG-05):** in the laptop top bar and the phone Home header (reusable `Dropdown`, also used for levels in Phase 2).
- **Tests:** app 388 passing (was 336); TypeScript clean; web export builds.


## 9 Dec 2026: Phase 2, all four languages and the level path

- **Courses (FR-LANG-01):** `OFFERED_LANGUAGES` defaults to ja, ko, zh and en again (L-78 withdrawn). Render needs a redeploy for this to apply.
- **Levels (FR-LANG-06):** a level dropdown sits next to the language in the laptop top bar and the phone Home header; Profile and the dropdown list the exam's higher levels locked (JLPT N3–N1, TOPIK II 3–6, HSK 3–6, CEFR B1–C2) with what to finish first.
- **Content checks (FR-READ-01):** ko, zh and en each have six stories with summaries (three new each). Running the level check found two Chinese stories above HSK 1–2 (每, 咖啡, 难, 北京) and an English tokenizer that split "café"; both fixed. New tests check every pack's stories and word lists. Korean has no level word list yet (L-81).

## 9 Dec 2026: Phase 3, one Talk with Lotl

- **One feature (FR-VOICE-07, FR-CHAT-01):** chat and speaking practice are merged into Talk with Lotl with a Voice / Type switch that keeps the conversation; the last choice is remembered; `/practice` redirects to Voice; Learn, Home and the footer list one tile.
- **Push-to-talk:** the microphone no longer opens by itself. Hold the button (or Space on the web) to speak, release to send; too-short or silent holds are not sent and say why; holding cuts Lotl off; "Hear again" replays Lotl's line.
- **Subtitles (FR-CHAT-11):** Translation and Reading (romaji / romanization / pinyin) switches saved on the profile (`show_translation`, migration `accounts/0011`); model replies are translated on request through a new endpoint, once, and stored on the message.

## 9 Dec 2026: Phase 6 demo polish

- **Shared look:** `HeroBand` (eyebrow, title, one line, Lotl or a picture, one primary action) opens Read, Mock test, Exam centre, Shadowing, Listening, Kana, Progress and Profile.
- **Read & mine (FR-READ-01):** an original picture for each of the 31 stories, drawn in code from simple shapes in the app palette (`story-art.tsx`, `art` key in `texts.json`).
- **Mock exam (FR-CERT-01):** cover page, countdown that submits at zero and survives a reload, four sections (reading comprehension is new: one question per story), one question at a time with a navigator, pass or fail from `exams.json`, score history, and "Review the ones you missed" (`POST /api/cert/attempts/<id>/missed/`).
- **Exam centre (FR-CERT-04):** countdown hero, readiness ring, study pace, the path Mock exam → Past paper → Weak points, and every exam sat with a pass or fail badge.
- **Review (FR-FSRS-14, FR-FSRS-16):** a deck picker, and one study screen for every deck, Study all due and custom study (ADR-029 amendment).
- **Profile (FR-AUTH-02):** grouped settings that save as they change, with inline states.
- **Progress (FR-DASH-01):** weekly summary (`week` in `/api/stats/`), larger calendar, words-learned milestone bar.
- **Shadowing, Listening, Kana:** result summaries with a score ring, lesson thumbnails.
- **Checked on screen:** a throwaway local backend (SQLite, a self-signed test token) and a headless Chrome at 375, 1280 and 1920 px found three layout problems that the tests had not: the Exam centre's path cards overlapped on a laptop, the Review headline disagreed with Home's count, and the mock cover's pass-mark box wrapped.

- **Phase 6 checks (10 Dec):** backend 979 passed, 5 skipped (PostgreSQL-only); app 521 passing in 77 suites; TypeScript clean; ruff clean; no migration needed; web export builds.
## 10 Dec 2026: Phase 5, live camera AR in the browser (ADR-030)

- MediaPipe Tasks Vision 1.3.0 (npm, Apache-2.0) and EfficientDet-Lite2 int8 (7,515,971 bytes, SHA-256 in `mobile/public/models/README.md`) downloaded with the developer's approval; both served by the app itself.
- The AR screen in a browser labels objects by itself on every frame; a tracker smooths boxes, needs 3 frames before a label shows and never labels people. New `GET /api/ar/vocabulary/` and `AR_ON_DEVICE` setting.
- Measured in the app's browser pane on Iris Xe: model load 0.8 s, detection p50 78 / p90 100 ms (about 13 fps). On the 10 developer photos the right object scored at least 0.3 in 4 of 7 (YOLOX: 5 of 7 at 0.4), so two thresholds and frame confirmation are used. A live camera check is still to do.

## 10 Dec 2026: hosting moves entirely to Vercel; Render removed (ADR-031)

- Reason: Render's free service took about a minute to wake after a quiet spell (L-66).
- The Django API is a Vercel Python function (`api/index.py`, root `vercel.json`); `/api/*` is rewritten to it, so the web app and the API keep one origin
- Hosted engine settings (Groq chat, Groq speech recognition, server AR fallback) moved from `deploy/render/start.sh` into `api/index.py`; `DB_CONN_MAX_AGE=0` for serverless
- `voice.engines.WavDecoder`: the browser's WAV recordings are decoded in pure Python, so no audio service is needed on the host (3 new tests)
- Live rooms: Supabase Realtime broadcast replaces `services/realtime`. It carries only "changed" and "typing"; messages are still fetched from Django with each member's token. Channel name = HMAC of the room id (members only, 1 new test). The app polls every 3 s if Realtime is unreachable (`lib/live-socket.ts`, 6 channel tests replace the WebSocket tests)
- Migrations and seeding: manual workflow "Migrate hosted database" (`deploy/vercel/migrate.sh`)
- Removed: `deploy/render/`, `render.yaml`, the `deploy-render` workflow, `services/realtime` and its CI job; `eas.json` points at Vercel
- Docs: ADR-031; ADR-023/027 marked superseded; L-66 closed; L-85 added; requirements v0.30; README hosting steps

## 10 Dec 2026: Phase 4, 3D Lotl Street merged (FR-WORLD-01..05)

- The street work (started on branch `phase-4-street`) was committed, merged with main and finished
- Lotl Street: a 3D shopping street with signs and objects in all four courses; tapping one shows the word and can save it as a card; passers-by give drills, including asking the way; the café is entered through its door
- The 2D asking-for-directions roleplay is removed from the app: `Scenario.published` (migration `dialogue/0003`) hides it from lists, starting it and live rooms, and the row is kept for old conversations. Developer decision: FR-RP-01 lowered to one scenario per course (requirements v0.31, L-86)
- Five heavy café props removed; Home's 3D tile and Learn open the street
- Checks: pytest, jest and tsc pass (counts in the merge commit). Browser check: street renders, and tapping 本屋 shows ほんや · bookshop. Walking is covered by the layout tests only
- New: FR-WORLD-01..05 requirements, TC-WORLD-01, trace rows; ADR-021 update

## 12 Dec 2026: finishing fixes (Talk with Lotl, flashcard audio, links)

- Talk with Lotl on laptops: the voice call no longer spills out of its pane. The orb is sized to the window height (90–150 px), the call scrolls on short windows, the panes cannot push the page past the screen, and releasing the mouse anywhere ends a hold. The Space-bar tip shows only on wide screens
- Flashcard audio: Listen and the example sentence made no sound in the browser because the revealed card's outer tap area swallowed the taps; the card now only stops flipping. The speech code itself was fine
- Links: an address opened directly (for example `/chat?mode=voice` or a live-room QR link) now opens its screen after sign-in loads, instead of Home
- Cold start: the app asks the hosted API to wake as soon as it opens, while the learner signs in
- Poster: the phone picture keeps its whole shadow (commit `ede8901`)
- Checks: tsc and jest pass (counts in the commit); browser checks at 1280×720, 1366×768, 1920×1080 and 375×812 on a local build against the hosted API; TC-VOICE-07b, TC-FSRS-08 and TC-UI-12 recorded as Pass

## 13 Dec 2026: QR join in the browser, Lotl Street made Japanese

- Live rooms: the Scan the QR code button was hidden on the web, and the app is now web-only, so guests could only type the code. The scanner (expo-camera's web QR reader) now shows everywhere (commit `b8ad8a7`). A real scan on a phone is still to try (TC-LIVE-08)
- Lotl Street restyled as a Japanese shopping street (shōtengai):
  - an arch reading ロトル商店街, two-storey shops with tiled eaves or balconies and air conditioners, vertical signboards, noren at the bakery, café and restaurant
  - utility poles with lamps, transformers and power lines, two lantern strings across the street, nobori banners
  - a grey lane with white lines, yellow tactile paving, a zebra crossing with 止まれ, manholes; three vending machines outside the konbini
  - sakura trees, and a torii with a small shrine past the park; flats behind the shops; warmer afternoon light
- Japanese writing on decorations appears only in the Japanese course; shop signs keep the course's own word
- New tappable words in all four courses: 神社 (shrine), 信号 (traffic light), 提灯 (lantern)
- Draw calls 35 → 61 and triangles about 5,200 → 15,000 at the spawn point; the browser pane cannot give a reliable frame rate, so frame time on the demo laptop is still to check
- Checks: tsc, street tests (65 world tests pass), full jest (3 voice/intro suites timed out under load and pass when run alone); browser check of both ends of the street and a word tap

## 13 Dec 2026: feedback round (phones, meanings, topics, café, tutors, street)

- Talk with Lotl on phones: hold the button while speaking, or tap once to start and tap again to send; the long-press menu and text selection no longer interrupt a hold (commit `7bc67e0`)
- 3D café and street on phones: a "Turn your phone sideways" card with Play full screen, which locks landscape where the browser allows it (`e0c1450`)
- Corrections now carry an English meaning for each fix and for the more natural wording (Malay in the English course); the browser voice prefers the "Natural" or Google voices, at a slightly higher pitch, and falls back to an installed voice if the natural one fails (`1a28cd4`)
- Talk with Lotl opens with one of ten topics, choosing the least recently used one; the learner can pick a topic on the call's start screen. Shadowing and Listening reopen at the last sentence and show how many are done, per course and device (`b90d69e`)
- Shadowing: after every round, what was heard, the words to work on (with their reading) and one tip (`7cf6bed`)
- 3D café: soft procedural piano music (Web Audio, no audio file) that dips while anyone speaks, starts on the first tap, and can be muted (`919cf52`)
- Tutors: a labelled Example of a tutor session from the learner's side, with a button to a live room; the real linking is unchanged (`19db817`)
- Lotl Street: a six-item hotbar (財布, スマホ, 傘, 鍵, 切符, かばん) chosen with 1–6, the wheel or a tap, shown in hand with its word and Save to cards; two walkers and a cyclist who wait if the learner is in the way; soft shadows under people; real sun shadows on laptops. Laptop check (1280×720): about 60 fps; draw calls 61 → 133 and triangles about 15k → 37.5k, mostly from the shadow pass. The head bob already existed and stays off with reduced motion. A crossing bell was planned and left out

## 14 Dec 2026: Lotl's memory, guided mode, café guidance, 3D tidy-up

- Talk with Lotl forgot earlier answers (said "no brother", later asked about the brother): only the last 10 messages reached the model. It now gets 30, short notes of older answers, and a rule not to re-ask what was answered (`22f5b0b`)
- Guided mode for complete beginners: a switch in Talk with Lotl; under each question, two easy replies at the learner's level with meaning and reading, tap to hear (and fill the box when typing). New endpoint `POST /api/conversations/<id>/suggest/` (`16e1da5`)
- Café ordering: every script state has its English (Malay for the English course), a goal and example phrases; the roleplay shows "Step n of m"; the barista says her line when you talk to her; "Back to the street" is a labelled button, also in her sheet (`ee5f9f2`)
- 3D: the hotbar waits until the world has drawn; the stick-figure walkers are removed; people move even when the computer asks for reduced motion (this laptop has Windows animation effects off, which is why people stood still on the laptop but not the phone); only the camera bob stops (`4206dd5`)
- Romaji / romaja / pinyin in the street's and café's drills, with the course's reading switch in the sheet; readings generated by `scripts/drill_readings.py` (`c652065`, `67ac014`)
- Soft street music (its own loop, shared mute), a labelled Exit on the street (`9b4ab27`)
- Street dressing from the furniture kit already in the app: plants, a café terrace, a bench (ベンチ) (`890680d`). Laptop (1280×720): about 58 fps, 110 draw calls
- Waiting on the user: Kenney "Mini Characters" (new street people and walkers) and the Car, City (Commercial) and Nature kits, downloaded into `mobile/assets/` (kenney.nl refuses scripted downloads)
- Not checked in the browser yet: guided mode and memory (they need the new API, live after the push)
- Later on 14 Dec, with the Kenney packs downloaded by the user (all CC0, licences read): the street has its own people (worker, two new characters) instead of the café's, three passers-by with the walk animation who stop for the learner, a parasol over the café terrace, a delivery truck (トラック, tappable) with a cone, and bushes and flowers at the park. Models copied by `scripts/import_kenney.py` with textures embedded (about 2.3 MB); credits in `mobile/assets/world/street/CREDITS.md`. Laptop (1280×720): about 58 fps, 106 draw calls, about 44k triangles
