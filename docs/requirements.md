# Requirements Baseline

> **Status: Baseline v0.31 (10 Dec 2026).** The developer decided that no separate supervisor
> sign-off of this list is needed. This is the list that Verification & Validation is measured
> against; changes are recorded in the change log at the bottom.

**Priorities (MoSCoW):** **Must**: required for the prototype to meet
Objectives 2–3. **Should**: important; built if the schedule holds.
**Could**: desirable; first to be cut (see the scope ladder).
**Protected core** (never cut): conversation, voice practice, FSRS revision.

Each requirement has a measurable acceptance criterion (AC). Tests that verify
it are named after its ID (e.g. `test_FR_AUTH_02_...`) and tracked in
[traceability.md](traceability.md). "Prop." gives the proposal section that
motivates the requirement.

## Functional requirements

### Authentication and profile

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-AUTH-01 | Register, sign in, sign out and reset password by email (Supabase Auth). | Must | On a mid-range Android phone, a new user can register, sign out, sign in again and complete a password reset with the emailed code; wrong credentials show an error. TC-AUTH-01..04 pass. | 3.5.1 |
| FR-AUTH-02 | Profile with display name, target certification (default JLPT), level (N5/N4) and desired retention. | Must | `GET /api/me/` returns only the signed-in user's profile; `PATCH` saves valid changes, which persist across app restarts; an invalid level (e.g. `N3`) or retention outside 0.70–0.97 returns HTTP 400. Profile is laid out in groups (Account, Course and level, Learning preferences, Voice, Privacy) under a header card with the learner's name, course, level and streak; each preference saves as it changes with an inline Saving / Saved / error state, the display name saves on blur or with Save name, and the email is shown read-only. *(Phase 6, 9 Dec.)* | 3.5.1 |
| FR-AUTH-03 | First-run onboarding asks for the learner's level. | Must | A user without a level is routed to onboarding; after choosing, the level is saved through `/api/me/` and onboarding does not appear again. | 3.5.1 |
| FR-AUTH-04 | Sign in with an OAuth provider (e.g. Google). | Won't (removed 14 Dec) | The provider sign-in creates or reuses the same Supabase user and reaches the home screen. | 3.4, 3.5.1 |

### Learning content

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-CONT-01 | Seeded JLPT N5 starter content with recorded provenance. | Must | A reproducible seed command loads ≥ 100 N5 vocabulary items; every item has a non-empty source and licence. | 3.6.1, 1.6.2 |
| FR-CONT-02 | Hiragana and katakana for complete beginners: a chart with sounds, a quiz, and optional kana flashcards introduced before vocabulary. *(Added 11 Nov.)* | Could | 208 kana (46 basic + 25 voiced + 33 combinations per script) with Hepburn romaji; a learner who chooses kana gets them first in Review in teaching order; others never get kana; kana are not counted as JLPT coverage. | 1.6 (self-directed beginners) |
| FR-CONT-03 | Guided kana lessons, one row at a time, unlocked in order. *(Added 12 Nov.)* | Could | 36 lessons cover all 211 kana exactly once; each lesson introduces its kana (sound in a Japanese voice, memory hint, example), then matching, listen-and-pick and a mixed check; finishing adds its kana to Review and unlocks the next; kana never reach Review otherwise; the lesson road shows each lesson's letters as a small chart, shaded by the letters already learnt. *(Thumbnails added 9 Dec.)* | 1.6 (beginners) |
| FR-CONT-04 | Each vocabulary card shows an example sentence that uses the word, with its English, on the answer side. *(Added 5 Dec, from the user walkthrough.)* | Could | Sentences come from an openly licensed corpus (Tatoeba, CC BY 2.0 FR) with each sentence id kept for attribution; every chosen sentence contains the word and passes the level checker at the word's level (Japanese, Chinese, English); tapping it reads it aloud; a word with no suitable sentence shows none. | 1.6 (self-directed learners), 3.6.1 |

### FSRS flashcards and revision (protected core)

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-FSRS-01 | Show the user's due cards, scheduled by FSRS. | Must | The queue contains exactly the user's cards with `due ≤ now`, ordered by due date, and no other user's cards. | 3.5.3 |
| FR-FSRS-02 | Rate a card Again / Hard / Good / Easy; the card state is updated and the review logged. | Must | After a rating, the stored due date, stability, difficulty and state equal py-fsrs `review_card` output for the same inputs (unit test against the reference library); exactly one review-log row is appended. | 3.5.3, 3.7.1 |
| FR-FSRS-03 | User-adjustable desired retention (default 0.9). | Must | Values from 0.70 to 0.97 are accepted; changing it changes the next interval computed for an identical card (test). | 3.5.3 |
| FR-FSRS-04 | Reminder notification when reviews are due. | Could | With notifications allowed, a reminder appears when ≥ 1 card is due at the user's chosen time. | 2.4.1, 2.4.4 |
| FR-FSRS-05 | Review cached due cards offline; sync when back online. | Could | With the network off, cached due cards can be rated; on reconnect, ratings are submitted once and the server state matches. A rating made in Review or in deck study while the server is unreachable, failing or waking up (no connection, HTTP 5xx, 401, 408, 429) is kept on the device and retried in order; only other 4xx rejections are dropped. *(Widened 9 Dec: deck study and server errors.)* | 1.6.5 |
| FR-FSRS-07 | Deck options per language (Anki-style). *(Added 13 Nov.)* | Could | New cards per day and reviews per day (local day), learning/relearning steps, desired retention, maximum interval, leech threshold and new-card order are saved per learner and language and used by the scheduler; invalid values return 400; one learner's options never affect another's. | 3.5.3 |
| FR-FSRS-08 | The next interval is shown on each rating button. *(Added 13 Nov.)* | Could | Each queue card carries the due time for Again/Hard/Good/Easy from the same scheduler without fuzzing; rating Good gives exactly the previewed due time (test). | 3.5.3 |
| FR-FSRS-09 | Card browser and card info; suspend, bury, reset. *(Added 13 Nov.)* | Could | The learner's cards in the current language can be searched and filtered (state, tag, suspended); card info shows history, stability, difficulty, recall now and a forgetting curve; suspended and buried cards leave the queue; other learners' cards give 404. | 3.5.3 |
| FR-FSRS-10 | Leeches are detected and suspended. *(Added 13 Nov.)* | Could | A Review-state card rated Again as often as the leech threshold is suspended and tagged leech; learning-step failures are not lapses. | 3.5.3 |
| FR-FSRS-11 | Custom study (review ahead, forgotten cards, a tag, extra new cards). *(Added 13 Nov.)* | Could | Each mode returns the right cards with previews; ratings go through the normal FSRS update. | 3.5.3 |
| FR-FSRS-12 | Import Anki decks and CSV; export cards. *(Added 13 Nov.)* | Could | A .apkg or CSV (≤ 5 MB, ≤ 2,000 notes) becomes the learner's own notes, introduced at the new-cards pace, private to them, idempotent; the newer compressed format is refused with instructions; export lists only the caller's cards. | 1.6 (self-directed learners) |
| FR-FSRS-13 | Several card types per word: recognition, reverse, listening, cloze. *(Added 13 Nov.)* | Could | The deck chooses extra types for new words; each type is scheduled on its own; cloze cards need a context sentence. | 3.5.3 |
| FR-FSRS-14 | Decks: the learner creates, renames, describes and deletes their own flashcard decks; the course word list is a built-in deck. *(Added 8 Dec, supervisor review; ADR-029.)* | Should | Any number of decks per learner; a duplicate name is refused; deleting asks for confirmation and either keeps the cards (they move to the course deck) or deletes them with their history; every deck shows total, new, learning, review and due cards, cards studied today and the share learnt; another learner's deck is a 404. Review opens on a deck picker listing the course deck and the learner's own decks with their due counts and a Study button for each, and a "Study all due" action for everything due at once (the same number Home shows). *(Picker added 9 Dec.)* |
| FR-FSRS-15 | Own flashcards: front, back, optional reading, notes, example sentence and tags; edit, delete, move between decks, browse, search and filter. *(Added 8 Dec; ADR-029.)* | Should | Cards keep any Unicode text exactly; search matches front, reading and back; filters by state and tag; course words can be moved or tagged but not rewritten; a live preview shows the card before saving. |
| FR-FSRS-16 | Anki-style study sessions per deck with visible progress. *(Added 8 Dec; ADR-029.)* | Should | The session queue holds due reviews (most overdue first), learning cards and new cards up to the daily limit; question → Show answer → Again / Hard / Good / Easy, scheduled by FSRS (py-fsrs) through the existing rating endpoint; the header shows completed, left, position and a bar, updated on every rating; a rating cannot be sent twice; the completion screen shows reviewed, remembered, Again, time spent and what is left, and distinguishes "session finished", "nothing more due today" and "every card learnt". The same study screen serves every deck, "Study all due" and custom study (one implementation, ADR-029), with the interval of each rating, leech notice, learn-ahead, the offline queue (FR-FSRS-05) and the keyboard keys. *(Unified 9 Dec.)* |
| FR-FSRS-17 | Deck statistics. *(Added 8 Dec; ADR-029.)* | Should | Each deck's overview shows the counts, a progress ring, total reviews, Again count, the study streak and reviews per day for the last 14 days (learner's local days). |
| FR-FSRS-06 | The learner's own mistakes become review cards. *(Added 12 Nov; ADR-010.)* | Could | A rule-based grammar error (not an AI suggestion) in chat or roleplay creates one "Fix the sentence" card for that learner only, at most 5 a day, without using new-word slots; words missed in speaking or listening (at most 3 per attempt) become vocabulary cards; the Profile switch turns this off; `GET /api/weak-points/` lists recurring errors and missed words for the caller only. | 2.5 (adaptivity) |

### AI chatbot (protected core)

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-CHAT-01 | Open-ended written conversation in Japanese. | Must | A user message receives a Japanese reply; the exchange is saved to that user's history; reply latency is logged. | 3.5.2 |
| FR-CHAT-02 | Corrective grammar feedback on learner messages. | Must | Feedback is shown for each learner message. On a verified set of ≥ 10 typical N5/N4 learner errors, the detection rate is measured and reported (target fixed after the Phase 3 grammar-tool spike). | 3.5.2, 4.4.3 |
| FR-CHAT-03 | Add an unknown word from a conversation to the flashcards. | Must | Tapping a word creates a new card for this user (no duplicate if the card exists); it appears in the review queue. | 3.5.2 |
| FR-CHAT-05 | The chat partner reuses the learner's weakest words. *(Added 12 Nov; ADR-010.)* | Could | Up to 5 of the learner's own cards with the lowest FSRS retrievability (or due within 2 days) are named in the prompt; each reply stores `targets` and `targets_used`; the app marks them; compliance and recall after exposure are reported by `eval/target_words.py` as observational results. | 2.5, 3.5.2 |
| FR-CHAT-04 | Report an incorrect AI response from inside the app. | Should | A "report" action on any AI message stores the message reference, an optional note and a timestamp; reports are visible to the developer in the admin. | 2.5.3, 4.4.3 |
| FR-CHAT-06 | Curriculum inventory per certificate level. *(Added 23 Nov, requested by the supervisor; ADR-019.)* | Should | `backend/content/<code>/curriculum/` holds each level's words (JLPT N5–N4, HSK 3.0 levels 1–2, CEFR A1–A2) and the Japanese grammar points, built from sources whose licence allows reuse and recorded in `SOURCES.md`; a higher level includes the lower ones; the levels above the course are listed so an out-of-level word reports its level. | 2.5, 3.5.2 |
| FR-CHAT-07 | Every AI reply is at the learner's level. *(Added 23 Nov, requested by the supervisor; ADR-019.)* | Should | Every model reply on every AI surface goes through the level checker: an out-of-level reply is retried up to 2 times with a note naming the words, then replaced by an authored in-level line (or glossed, a setting); names, numbers, the learner's own words and declared scenario words are allowed; each message stores level, result, out-of-level words, retries and model; authored roleplay and fallback lines are checked by a test. Enforced for Japanese and Mandarin, report-only for English, off for Korean (no list). | 2.5, 3.5.2 |
| FR-CHAT-08 | A dialogue model fine-tuned per certificate, with fallback to the base model. *(Added 23 Nov, requested by the supervisor; ADR-019.)* | Should | A LoRA adapter of Qwen2.5-1.5B-Instruct trained once on level-filtered data (data card in `training/DATA_CARD.md`), exported to GGUF and served by Ollama in place of the base model (never both loaded); if it is missing the base model is used and the reply records which model answered. | 3.5.2, 3.6.3 |
| FR-CHAT-09 | Feedback on every learner turn beyond grammar. *(Added 5 Dec, developer; no new model call.)* | Could | Under each learner message one summary line opens into: the grammar findings; whether the AI check ran (`checked_by` rules or rules+ai, so "no issues" is never claimed when only the rules ran); one more natural wording from the same grammar call, dropped if unchanged, much longer, in another language or above the learner's level; the listed words the learner used with their level, words above the level marked as a stretch; the number of mistake cards made. |  2.5 (feedback), 3.5.2 |
| FR-CHAT-10 | Conversation summary with a next step. *(Added 5 Dec, developer.)* | Could | `GET /api/conversations/{id}/report/` (owner only; another learner's conversation is 404) returns turns, spoken turns, grammar errors by category with an example, natural wordings, stretch words, out-of-level words met, mistake cards, simplified replies, the average "Say it again" score and one suggested next step; it uses no model call. | 2.5, 3.5.5 |
| FR-CHAT-11 | Subtitles in Talk with Lotl. *(Added 9 Dec, user feedback.)* | Could | Two switches, saved on the profile: **Translation** shows the meaning under each of Lotl's lines (English; Malay for the English course), fetched only while it is on (`POST /api/conversations/{id}/translate/ {"index": n}`, owner only, another learner's conversation is 404, only Lotl's messages, translated once and stored on the message); **Reading** shows romaji (ja), romanization (ko) or pinyin (zh); English has none. With the model unavailable the line simply has no subtitle (503, nothing stored). | 2.5 |

### Voice practice (protected core)

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-VOICE-01 | Record an utterance and get a transcript (ASR). | Must | A 3–5 s recording returns a Japanese transcript; a voice-attempt record stores the transcript, model version and per-stage latency. | 3.5.2, 3.6.2 |
| FR-VOICE-02 | Spoken reply (TTS). | Must | The reply text is synthesised and played on the phone; TTS latency is logged. | 3.5.2, 3.6.4 |
| FR-VOICE-03 | Recognition feedback against a reference sentence, with a score shown to the learner. | Must | For a practice sentence, the app shows a 0–100 score derived from kana-normalised CER and highlights mismatched characters; the score uses the same normalisation as the evaluation scripts. | 2.3.1, 3.5.2 |
| FR-VOICE-04 | Word- or mora-level pronunciation feedback. | Could | Feedback identifies the specific word or mora that differs from the reference. | 2.5.7 |
| FR-VOICE-05 | Listening practice: hear a sentence in the phone's Japanese voice, type it, get a score. *(Added 12 Nov.)* | Could | Typed answers scored with the same kana-normalised comparison as speaking practice; kana-only answers count in full; mismatched words marked; attempts removed by voice-data deletion; each result shows the score in a ring with a headline and the session's average. *(Result summary 9 Dec.)* | 2.5 (listening) |

### Roleplay scenarios

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-RP-01 | At least 1 human-authored, branching roleplay scenario per course runs as a finite-state machine, reached from the 3D street's café (v0.31; was at least 2). | **Must** *(seed list had Should; see Q1)* | Each scenario can be completed end to end; off-script input is redirected without leaving the scenario's defined states; unit tests cover every transition. | 3.5.4, 3.7.4, 4.4.3 |
| FR-RP-02 | Completing a scenario adds the practised vocabulary to the flashcards. | Should | On completion, the scenario's vocabulary list becomes cards for the user, without duplicates. | 3.5.4 |
| FR-WORLD-01 | A 3D shopping street (Lotl Street) the learner walks through, in the course's language. | Should | Opens from Learn and Home; walking is blocked by buildings; every spot is reachable from the start; a static scene is used when reduced motion is on. | 3.5.4 |
| FR-WORLD-02 | The street's signs and objects show their word in the learner's course (ja, zh, ko, en). | Should | Every sign and object has a word, reading or meaning in all four courses. | 3.5.4 |
| FR-WORLD-03 | Tapping a sign or object shows its word, reading and meaning, and can save it as a flashcard. | Should | Saving creates one card in the learner's course; saving again does not duplicate it. | 3.5.4 |
| FR-WORLD-04 | Passers-by give short speaking drills at the learner's level, including asking the way. | Could | Each drill's target is one of the course's seeded practice sentences. | 3.5.4 |
| FR-WORLD-05 | The café door leads into the café roleplay (FR-RP-01). | Should | Walking through the door opens the café scene with the same controls. | 3.5.4 |

### Certification preparation (reducible)

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-CERT-01 | N5/N4 mock questions with automatic scoring of objective items. | Should | ≥ 20 N5 questions; each attempt stores the score and a per-question breakdown; scoring is unit-tested. The mock test is run as an exam *(9 Dec)*: a cover page names the real exam (JLPT, TOPIK, HSK or the Cambridge exam of the English pack) with its sections, time limit and pass mark from `exams.json` (the exam's pace per question; the pass share of the maximum, and the section minimum for JLPT); four sections (vocabulary, grammar, reading comprehension on the course's own stories, translation); a countdown that sends the test as it stands at zero and survives a reload; one question at a time with a navigator; a result with pass or fail (none where the exam publishes no pass mark) and the score of each section; a score-history chart; and "Review the ones you missed", which saves every missed question as a flashcard once. | 3.5.5 |
| FR-CERT-02 | Japanese-BERT similarity scoring of free-text answers. | Could | Similarity scores for a labelled set of answers are reported against human judgements. | 3.6.3 |

### Progress dashboard (reducible)

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-DASH-01 | Activity and retention charts built from the review logs. Progress opens on a summary of the last seven days ("This week: 42 reviews · 3 talks · 68% ready", from `week` in `/api/stats/`), has a larger activity calendar and a words-learned bar with the next milestone, and explains that recall needs 10 reviews. *(9 Dec.)* | Should | Charts show reviews per day and measured retention for the signed-in user; values match an independent recomputation from the review logs. | 3.5.6 |
| FR-DASH-02 | Certification readiness estimate. | Could | A readiness figure is shown and its formula is documented. | 3.5.5, 3.5.6 |
| FR-DASH-04 | A year-long review heatmap with streaks. *(Added 13 Nov.)* | Could | Reviews per local day for up to 400 days, current and longest streak, only the caller's reviews; Progress shows it with a screen-reader summary. | 3.5.6 |
| FR-DASH-03 | An explainable learner model. *(Added 12 Nov; ADR-010.)* | Could | `GET /api/learner-model/` returns, for the caller's current language: cards due on each of the next 7 days (in the learner's time zone), mean expected recall, the words most at risk, and five skills each with n, shown only above a minimum n (vocabulary 10, grammar 5, listening 3, speaking 3); Progress shows the forecast, a skills chart and the at-risk list. | 3.5.6 |

### Languages *(added 12 Nov, pending supervisor; ADR-011)*

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-LANG-01 | Language-pack architecture: the learner chooses a target language; all content and statistics follow it. | Could | Japanese behaviour unchanged (existing suite green after the refactor); a learner sees only the current language's review cards, sentences, scenarios, mock questions and alphabet lessons; switching language clears a level from another language; an uninstalled language returns HTTP 400. | 1.6 (language-agnostic claim) |
| FR-LANG-02 | Korean (TOPIK I levels 1–2). | Could | Seeded with provenance; Hangul lessons; particle and copula rules that follow the final consonant (with negative cases such as 먹는 and 지하철로); jamo-level speech score; café roleplay and mock test complete end to end. | 1.6 |
| FR-LANG-03 | Mandarin Chinese (HSK 1–2). | Could | Seeded with provenance; pinyin and tone lessons; measure word, 二/两 and 是 + adjective rules with negative cases (他是很好的老师, 十二个, 那家饭店); toneless-pinyin speech score; café roleplay and mock test complete end to end. | 1.6 |
| FR-LANG-05 | Learners keep several languages and switch on Home. *(Added 13 Nov.)* | Could | Switching back restores the level chosen before (no repeated onboarding); a language dropdown in the laptop top bar and the phone Home header lists the offered languages, studied ones first (*9 Dec*); progress is kept per language; words can be added in each language's script. | 1.6 |
| FR-LANG-04 | English (CEFR A1–A2), glossed in Malay. | Could | Seeded with provenance; a/an, third-person -s and "am agree" rules with negative cases (an hour, a university, Does he like); word error rate with contractions and digits normalised; café roleplay and mock test complete end to end. | 1.6 |
| FR-LANG-06 | Every course shows its exam's full level path; the two taught levels can be chosen and the higher ones are listed locked. *(Added 9 Dec.)* | Could | Profile and the top-bar level dropdown list JLPT N5–N1, TOPIK I 1–2 and TOPIK II 3–6, HSK 1–6, CEFR A1–C2; only the two taught levels are selectable; a locked level shows what to finish first (e.g. "Finish N5 and N4 first"); the server still accepts only the taught levels. |

### Privacy and interface

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-PRIV-01 | The user can delete their voice data and their account. | Must | "Delete voice data" removes all of the user's stored audio and voice transcripts; "Delete account" removes the profile, all user rows and the Supabase Auth user; the old token then gets 401. | 3.4 |
| FR-UI-01 | Reading aids on/off per course: furigana and romaji (Japanese), pinyin (Chinese), romaja (Korean). *(Romanization added 5 Dec, user walkthrough.)* | Could | With furigana on, kanji in lesson text show readings; pinyin goes above Chinese characters; with romaji / romaja on, Lotl's replies show a Latin-letter line (Hepburn for Japanese, Revised Romanization for Korean). Each course keeps its own setting (`profile.romanization`), and the settings persist. | 2.5.1 |
| FR-UI-02 | Daily goal and review streak on Home and Progress. *(Added 11 Nov.)* | Could | Goal = 10 reviews + 1 conversation turn or speaking attempt today; streak = consecutive days with ≥ 1 review in the learner's own time zone; both computed from existing tables. Home shows the goal ring with Streak, Words learned (`coverage.in_review / coverage.items`), Due today and Exam readiness (with an explanation); measured recall is on Progress, shown from 10 reviews (*9 Dec*). | 2.5 (motivation) |
| FR-UI-03 | A study-buddy mascot on empty, loading and finish states. *(Added 11 Nov.)* | Could | The Lotl axolotl (ADR-012): ten emotion poses from the developer's character brief, shown only in the states listed in `docs/brand/README.md`; every pose has a screen-reader label or is marked decorative; animation stops with the phone's reduce-motion setting. | 2.5 |
| FR-UI-04 | A first-run walkthrough of the three main areas. *(Added 11 Nov.)* | Could | Shown once per device after consent and the level choice; can be skipped; never shown before consent. | 3.7 (UAT unguided use) |
| FR-UI-05 | Badges for learning milestones. *(Added 12 Nov.)* | Could | Ten badges computed from existing data (no stored badges); progress shown before a badge is earned; newly earned badges celebrated once. | 2.5 (motivation) |

### Exam preparation, reading and tutors *(added 13 Nov, pending supervisor; ADR-013..015)*

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-CERT-03 | Official past papers on the learner's own copy. | Could | For each language the app links to the official paper page and gives a timed answer sheet per section with the official timings; marking against the learner's key applies the official pass rules (section minimums for JLPT, levels for TOPIK); results are labelled estimates; no question text is stored; attempts are private. | 3.5.5 |
| FR-CERT-04 | Exam-date planner from the memory model. | Could | With an exam date set, the plan reports days left, coverage on exam day, recall if reviewing continues or stops, predicted words known and the new cards per day needed, with the formulas documented; without a date it shows the 14-day workload. The Exam centre *(9 Dec)* leads with the countdown ("23 days to JLPT N5"), shows the readiness estimate with its three parts, the study pace, the path Mock exam → Past paper → Weak points with the learner's own counts, and every mock exam and paper sat with a pass or fail badge; a learner with no history sees what to do first, never invented figures. | 3.5.5, 3.5.6 |
| FR-READ-01 | Reading and sentence mining. | Could | A pasted or sample text is split into words with known words marked; tapping a new word creates a note with its sentence plus a recognition and a cloze card; notes are private; graded sample texts exist for each language; every story has its own original picture, drawn in code (`art` key in `texts.json`), on its library card and above the story. *(Pictures added 9 Dec.)* | 2.5 (input-based learning) |
| FR-TUTOR-01 | A learner links a tutor with consent. | Could | A single-use invite code links a tutor account; the learner chooses and can change the shared scopes and revoke the link at any time. | 1.6 |
| FR-TUTOR-02 | A tutor sees only what is shared and can send word lists. | Could | A tutor sees a linked learner's progress, weak points or exam results only for scopes that are on; otherwise 404; word lists become cards only when the learner accepts. | 1.6 |
| FR-TUTOR-03 | Tutor directory and lesson requests, without payment. *(Won't, 5 Dec: removed. A directory of fictional tutors and an unpaid booking flow made the prototype look unfinished, and payments and finding tutors are outside the proposal; tutors are invited by code under FR-TUTOR-01.)* | Won't (this project) | Listed tutors (demo profiles marked) can be requested for a lesson; the fee is shown but no payment is taken and no payment details are asked for; tutors accept or decline their own requests. | 1.6 |
| FR-VOICE-06 | Shadowing practice. | Could | Recording starts after the sentence is spoken and stops after a time set by its length; three scored rounds per sentence; attempts are stored as shadowing and count towards the speaking skill; after the third round a summary shows whether the learner got smoother (first to last score). *(Summary 9 Dec.)* | 2.5.7 |
| FR-VOICE-08 | "Say it again" in a conversation. *(Added 5 Dec, developer.)* | Could | Under the newest learner message the learner can hear and then record the more natural wording (else the corrected sentence, else their own); `POST /api/conversations/{id}/repeat/` accepts only a sentence from that conversation, scores it like speaking practice (kana/jamo/pinyin CER, highlighted words) and stores a `repeat` voice attempt. | 2.5.7 |
| FR-VOICE-07 | Talk with Lotl by voice. *(Added 5 Dec, user walkthrough; 9 Dec: one Talk feature with chat, push-to-talk.)* | Could | Talk with Lotl has a Voice / Type switch that keeps the conversation (the last choice is remembered on the device; `/practice` opens Voice). Voice starts with Lotl's authored opening question in the course language (`POST /api/conversations/ {"mode": "voice"}`); Lotl says each line aloud; the microphone never opens by itself: the learner presses and holds the button (or Space on a laptop) while speaking and releases it to send; a hold under 0.4 s or with no sound above the speech threshold is not sent and says why; holding while Lotl talks cuts it off. Each answer goes through the normal voice turn (speech recognition, grammar feedback, level-checked reply). The Japanese, Chinese and English openers pass the level checker at N5 / HSK 1 / A1. | 2.5.7 |

### Camera AR *(added 23 Nov, pending supervisor; ADR-016, Q16)*

"Camera-based AR": tags follow object detections on snapshots taken about once a second; there
is no surface tracking. Off by default (`VISION_AR_ENABLED`); the app hides the entry when it is
off and explains a denied camera permission.

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-AR-01 | **Look & label.** The camera labels detected objects with the word in the learner's current language plus the English term, marked new / learning / known for this learner. Tapping a tag opens a word sheet (word, reading, meaning, English term, language, exam-list or "Around me" badge) with Hear it and Save to my review deck. | Could | **In a browser (ADR-030, 10 Dec):** labels appear by themselves on every frame, detected on the learner's device (MediaPipe EfficientDet-Lite2) with no frame uploaded and no button; boxes are tracked and smoothed, a new label needs 3 frames in a row, at most 8 are shown, people are never labelled; the words come once from `GET /api/ar/vocabulary/`. Otherwise: Each mapped detection at or above the confidence threshold (0.4) returns the pack's word, preferring the course word and otherwise an "Around me" word (151 concepts, a word in each of the 4 languages); people are labelled only with the generic word for person; boxes have a halo and the label sits on the box edge (cover mapping, unit-tested); Save creates exactly one card (no duplicate); "Around me" words never enter the new-card queue or coverage; only the caller's card states are used; a word that is not an AR word in the caller's language is 404. | 2.5 (multimodal input); Ibrahim et al. (2018) |
| FR-AR-02 | **Lotl's hunt.** Lotl asks the learner to find objects whose words are due or most at risk; finding one counts as an FSRS review. | Could | Targets come only from the caller's due, then lowest-retrievability, recognition cards that have a mapping (not suspended); found without hint = Good, found after hint = Hard, gave up = Again, skip = no review; "found" is accepted only if the server detected that object for this learner in the last 30 s (else 409); the rating goes through the single-transaction `select_for_update` path and appends exactly one review log with source `ar` (equal to py-fsrs); another user's card is 404; a resent result is applied once. | 2.5.6.2 |
| FR-AR-04 | **What's this?** *(Added 23 Nov, ADR-017.)* Tapping any spot of the preview, or the button, asks Lotl what the object is, including objects the detector cannot box (tablet, earphones, stage). | Could | A fresh snapshot and a normalised crop go to CLIP on the laptop; the best three mapped concepts come back with the caller's card states and English terms, shown as the word plus "or maybe" alternatives; the best match counts as seen for the hunt; the frame is never stored; 400 for a bad crop, 413 over 500 KB, 429 over the rate, 503 when off. Laptop spike: top-1 8/10 and top-3 10/10 on the developer's photos, p50 ≈ 0.25–0.3 s. | 2.5 (multimodal input) |
| FR-AR-03 | **Say it to catch it.** A tag's word is hidden; the learner says it; the existing ASR and the pack's FR-VOICE-03 scoring mark it, then the word is revealed. | Could | Offered for Japanese (kana-normalised CER) and Mandarin (toneless-pinyin CER), with the pack's ASR language passed to the service; other languages get 400 and the mic is hidden; stored as a voice attempt of kind `ar` with per-stage latency; removed by "Delete voice data". | 2.5.7 |

### Live rooms *(added 25 Nov, requested by the supervisor; ADR-020)*

Two signed-in learners talk live in the language they are learning, one on the laptop (the web
build in a browser) and one on the phone (Expo Go). Lotl facilitates and is not a third speaker:
its hints, grammar feedback and summaries are private to one person and never enter the
transcript. Off by default (`LIVE_ROOMS_ENABLED`); every live endpoint is 404 while it is off.

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| FR-LIVE-01 | **Rooms.** A learner opens a room and the partner joins with its code. | Should | The code has 6 characters (no 0/O or 1/I) and is also shown as a QR code; it works for 15 minutes while the room waits. At most 2 members: a third person gets 409 `room_full`; a wrong or expired code gets 404; a non-member gets 404 for every room endpoint. | 1.4 |
| FR-LIVE-02 | **Live text and push-to-talk voice.** | Should | Typed messages and push-to-talk turns (recognised by the existing ASR in the room's language and shown as text; the receiver can play them with the device's TTS) reach the partner; typing indicator; every message has a per-room sequence number, so a reconnect resumes with no loss or duplicates and a resend with the same client id is stored once. Each voice turn is a voice attempt of kind `live` with per-stage latency. | 1.4, 2.5.6.1 |
| FR-LIVE-03 | **Lotl as facilitator.** | Should | The room starts with a level topic card or a roleplay card; after `LIVE_HINT_SECONDS` (20 s) of silence the app can show the next authored hint; grammar feedback (ADR-004 rules; the model only if `LIVE_GRAMMAR_LLM` is on) goes to the author only; tapping a word adds a card; at the end each person gets a private summary, and cards are created only for the words they accept. | 2.5.7, 3.4 |
| FR-LIVE-04 | **Tutor mode.** | Should | A tutor room is only for the two people of an active tutor link (FR-TUTOR-01); in it the tutor sees a panel with only the scopes the learner shares; a revoked link, the learner, or anyone else gets 404 for the panel. | 1.6 |

## Non-functional requirements

| ID | Requirement | Priority | Acceptance criterion | Prop. |
|---|---|---|---|---|
| NFR-PERF-01 | Voice round-trip ≤ 5 s (target 3–5 s), end of utterance to feedback. | Must | Over ≥ 30 utterances on a named mid-range Android phone, p50 and p90 are reported per stage (upload, ASR, dialogue, TTS) and in total; p50 ≤ 5 s. | 3.7.3 |
| NFR-PERF-02 | TTS synthesis latency reported separately. | Should | TTS p50/p90 per utterance reported (Objective 3 names "TTS latency"). | 1.4, 2.5.6.1 |
| NFR-PERF-04 | Camera-AR detection latency. *(Added 23 Nov, ADR-016.)* | Could | Over ≥ 30 frames on a named Android phone, with the laptop on mains power, p50 and p90 of upload, decode, detect and total (snapshot taken -> tags shown) are reported (`eval/ar_latency.py`); target p50 total ≤ 1.0 s. Laptop spike (23 Nov, mains): YOLOX-Nano p50 38 ms inference + ~40 ms decode. On-device browser detector (10 Dec, ADR-030): EfficientDet-Lite2 on Intel Iris Xe GPU, p50 78 / p90 100 ms per frame (about 13 fps). | 3.7.3 |
| NFR-PERF-05 | Live-room delivery latency. *(Added 25 Nov, requested by the supervisor; ADR-020.)* | Should | Phone (Expo Go) ↔ laptop (web build) over the LAN: message delivery p50 ≤ 1 s and p90 reported over ≥ 50 messages; voice turn (end of recording to text shown to the partner) p50/p90 over ≥ 20 turns; results in `eval/results/`. | 3.7.3 |
| NFR-PERF-03 | Responsive non-voice API. | Should | p95 < 500 ms for profile, queue and rating endpoints under normal single-user LAN load. | 3.7.3 |
| NFR-ACC-01 | ASR accuracy on learner speech measured. | Must | Kana-normalised CER reported overall and by proficiency, with n; discussed against published Whisper Japanese results (Radford et al., 2023). | 2.5.6.1, 3.6.2 |
| NFR-ACC-02 | TTS naturalness rated by users. | Should | Mean opinion score (1–5) from UAT participants reported with n and SD (requires adding a MOS item to the questionnaire; see Q7). | 2.5.6.1, 3.6.4 |
| NFR-EVAL-01 | FSRS retention measured from review logs. | Must | Measured retention (share of Review-state reviews not rated Again) reported with n and 95% CI and compared with the desired retention of 0.9 and published FSRS results (Ye et al., 2022; Su et al., 2023). | 2.5.6.2 |
| NFR-EVAL-02 | Controlled comparison of FSRS with a Leitner baseline. *(Added 12 Nov; ethics approval needed before use; ADR-010.)* | Could | Off by default (`EVAL_SCHEDULER_SPLIT=0`); when on, only consenting learners' new vocabulary cards are split about 50/50 by a stable hash; each review log records its arm; the report gives retention per arm with 95% CIs, the paired per-learner difference with a sign test, reviews per card and the calibration gap. | 2.5.6.2, 3.7 |
| NFR-EVAL-03 | Ablation of level control. *(Added 23 Nov, requested by the supervisor; ADR-019.)* | Should | On ≥ 100 held-out prompts per level, base+prompt, base+checker, tuned and tuned+checker are compared on the share of out-of-level replies (95% CI, paired test), retries, fallbacks and latency; the checker's own precision and recall are measured against human labels; a blind A/B on ≥ 30 pairs rates the replies. | 2.5.6, 3.7 |
| NFR-SEC-01 | Every request authenticated; users' data isolated. | Must | Automated tests: valid token accepted; expired, forged, wrong-audience and wrong-issuer tokens get 401; user A cannot read or change user B's data (404). | 3.4 |
| NFR-SEC-02 | No secrets in the client or the repository; TLS outside local development. | Must | Repository history contains no secrets; the app bundle contains only `EXPO_PUBLIC_` values; every non-local endpoint uses HTTPS. | 3.4 |
| NFR-SEC-03 | App tables cannot be reached through the Supabase Data API with the publishable key. | Must | RLS is enabled on every app table and anon/authenticated grants are revoked; a direct Data API request with the publishable key returns no rows (TC-SEC-03). | 3.4 (corrected; ADR-001) |
| NFR-PRIV-01 | Voice data kept only as long as needed; deleted on request; consent captured. | Must | Retention period documented and enforced; deletion verified (FR-PRIV-01); consent recorded before any UAT recording (the signed consent form, checked at the start of each session; the in-app consent screen is off by default since v0.21). | 3.4, 3.7.4 |
| NFR-PRIV-02 | Camera frames are never stored. *(Added 23 Nov, ADR-016.)* | Could | A test proves that no table, log, cache entry or file contains a frame's bytes; frames > 500 KB get 413 before parsing; each learner is rate-limited (default 90 frames/min, 429); the phone deletes each snapshot after upload; the consent form and UAT information sheet mention camera use; only timings and the device model are kept per frame (`ar_frames`). | 3.4, 3.7.4 |
| NFR-PRIV-03 | Live rooms: consent, members only, deletion, retention. *(Added 25 Nov, requested by the supervisor; ADR-020.)* | Should | A room starts only after both members consent (no message is accepted before); transcripts are readable by the two members only (404 otherwise); "Delete voice data" blanks the caller's push-to-talk messages and deletes their live voice attempts; deleting an account removes the caller's messages, memberships and summaries but not the partner's; recordings are never stored; rooms are deleted after `LIVE_RETENTION_DAYS` (30) by `purge_live`. | 3.7.4 |
| NFR-USAB-01 | Usability measured with the System Usability Scale. | Must | Mean SUS reported with n, SD and 95% CI and compared with the benchmarks 70.09 (educational technology) and 73.62 (mobile apps) from Vlachogianni & Tselios (2022). | 2.5.6.3, 3.7.4 |
| NFR-RES-01 | The prototype fits the laptop's 7.7 GB of RAM. *(Added 23 Nov by the developer, Workstream R, ADR-018.)* | Should | Speech and vision models load on first use and unload after an idle timeout (`ASR_IDLE_MIN`, `VISION_IDLE_MIN`, default 5 min), returning their memory (unit tests with a fake clock); each `demo.ps1` profile's per-component private memory is reported with `scripts/ram-report.ps1` in `eval/results/ram_profile.csv`; with the demo checklist applied, at least 1 GB stays free during a voice turn in the `core` profile; each later workstream adds at most 300 MB at rest or replaces a loaded component. | 3.7.3 |
| NFR-ACCESS-01 | Evaluators can use the app without a development setup. *(Added 30 Nov by the developer, ADR-022.)* | Should | A fixed public link (hosted demo with cloud engines, ADR-023) serves the web app, the API and live rooms from one origin with the laptop switched off; from a phone on mobile data a demo account can sign in, chat, speak, review and join a live room; an installable APK uses the same link. The laptop tunnel (ADR-022) remains a fallback. Limits are documented (TC-ACCESS-01, L-64). | 3.7.4 |
| NFR-COST-01 | Zero recurring cost. | Must | Every component is free/open-source and runs without a paid plan or usage-capped service (see Q4). | Table 3.2 |
| NFR-COMPAT-01 | Runs as a web app in a modern browser on a laptop and on a phone. *(Reworded 8 Dec, ADR-028: web-first; the native Android build is descoped.)* | Must | All Must requirements pass on the hosted link in Chrome or Edge on a laptop and in Chrome on an Android phone (browser and device recorded in test-cases.md); no app install needed. | 3.7.3 |
| NFR-COMPAT-02 | iOS build verified. *(Won't, 27 Nov: no iOS device is available.)* | Won't (this project) | The Must flows run on an iOS device through Expo Go. Not tested: the app is built with Expo/React Native, which targets iOS from the same code, but no iPhone or Mac is available, so iOS support is not claimed (L-61); future work. | 1.5.4 |
| NFR-MAINT-01 | Automated quality checks. | Must | CI runs lint and tests on every push and `main` stays green; tests are named after requirement IDs. | 3.3.3 |

## Open questions for the supervisor

> **Closed 27 Nov 2026.** The developer decided that these questions do not need supervisor
> sign-off; each is settled by the decision recorded in the ADRs and the change log
> (Q8: NFR-COMPAT-02 is Won't, as there is no iOS device). Whether the UAT needs
> institutional ethics clearance (Q2) is a university procedure, not a requirements question,
> and is still to be confirmed before the UAT.

1. **Must list.** Do you agree with this baseline? In particular, **FR-RP-01 (roleplay) is
   proposed as Must** because the UAT tasks (3.7.4) and the main mitigation for
   misleading AI output (Table 4.2) depend on it.
2. **Ethics.** Proposal 3.7.4 refers to "institutional ethics clearance". Is an ethics
   application required for this UAT? If so, it must be submitted by the end of Week 5.
3. **Hardware.** The development laptop has no NVIDIA GPU (7.7 GB RAM). Is a faculty
   GPU machine available? Without one, NFR-PERF-01 may not be reachable locally.
4. **Cost vs fallback.** The proposal names a managed speech API as the fallback
   (2.3.4, 3.6.4, Table 4.2), but NFR-COST-01 excludes usage-capped services. Is a
   free-tier hosted service acceptable as a documented fallback?
5. **FSRS retention data.** Can UAT participants use the app over 7–10 days so that
   NFR-EVAL-01 has enough reviews? Is the developer's own review log (from Week 5)
   acceptable as supplementary data?
6. **Pronunciation detail.** Must word- or phoneme-level feedback (2.5.7) be built
   (FR-VOICE-04), or should the report be reworded to CER-based feedback?
7. **Questionnaire.** May a TTS naturalness (MOS) item be added to the UAT
   questionnaire (Appendix B) for NFR-ACC-02?
8. **iOS.** Is iOS verification (NFR-COMPAT-02) required, or is Android sufficient?
9. **Data model.** Is replacing the CP1 `progress` table with queries over the source
   tables acceptable (see [data-model.md](data-model.md))?

10. **Email for UAT.** Supabase's free built-in email only reaches project team
   members (about 2 per hour), so participants would receive no sign-up or reset
   emails. Is a free third-party email sender acceptable under NFR-COST-01, or
   should UAT accounts skip email confirmation?
11. **Stack changes from the inference spike.** Do you agree with ADR-003: Piper
   instead of XTTS-v2 for real-time speech (XTTS took 22–31 s per sentence on
   CPU), Ollama as the dialogue-model runtime, and Whisper base?

12. **Scope: extra languages (ADR-011).** The proposal scopes a Japanese demo. On 12 Nov Korean,
   Mandarin and English packs were added as Could requirements (FR-LANG-01..04), and
   Japanese stays the only language evaluated with learners. Do you accept them as a
   demonstration of the language-agnostic claim, or should they be left out of the report?
13. **Ethics for the scheduler study (NFR-EVAL-02).** May the FSRS vs Leitner split be switched on
   for consenting UAT participants? It changes how half of their vocabulary is scheduled, so the
   information sheet would need to say so.

14. **Tutor role (ADR-015).** Is a tutor role with learner-consented data sharing acceptable
   for the UAT, and should it be in the evaluated scope or demonstrated only? No payments are
   taken; directory tutors are fictional demo profiles. *(5 Dec: the directory and bookings were
   removed, FR-TUTOR-03 Won't; only the consented sharing remains.)*
15. **Past papers (ADR-014).** Do you agree with the bring-your-own approach (links to the
   official papers; only the learner's answers are stored) rather than embedding papers?
16. **Camera AR scope and ethics (ADR-016).** The proposal does not mention AR or the camera. Do you
   agree to camera-based AR (FR-AR-01..04, NFR-PRIV-02, NFR-PERF-04) as a Could-level addition,
   demonstrated and timed, but outside the evaluated core? On ethics: snapshots may show
   bystanders, so frames are never stored, and a person is shown only with the generic word for
   "person" (no face recognition, no identification; developer's decision, 23 Nov), and the
   consent form gains a camera item. Should UAT sessions use AR only in a controlled room with no
   bystanders? Is labelling people generically acceptable, or should it stay off for UAT?

17. **Live rooms (ADR-020).** You asked for two learners to talk live with Lotl as facilitator.
   They are Should-level (FR-LIVE-01..04, NFR-PERF-05, NFR-PRIV-03). Should a live session be
   part of the UAT tasks, or demonstrated only? Both people see each other's messages for the
   room's lifetime (30 days); is that acceptable for UAT pairs, and should the consent form gain
   a live-room item?

## Change log

| Version | Date | Change |
|---|---|---|
| 0.31 | 10 Dec 2026 | Phase 4: the 3D Lotl Street (FR-WORLD-01..05) in all four courses, with the café inside it. The 2D asking-for-directions roleplay is removed from the app (developer decision 10 Dec), so FR-RP-01 now asks for at least 1 branching scenario per course instead of 2; asking the way lives on as passers-by drills (FR-WORLD-04). L-86 added. |
| 0.30 | 10 Dec 2026 | Hosting moves entirely to Vercel (ADR-031): the API is a Vercel function, live rooms signal through Supabase Realtime instead of a WebSocket service, and Render is removed. No requirement wording changes; L-66 closed, L-85 added. |
| 0.29 | 10 Dec 2026 | Camera AR in a browser is live and automatic, detected on the device (ADR-030): FR-AR-01 and NFR-PERF-04 updated; `AR_ON_DEVICE` switch; word list endpoint. |
| 0.28 | 9 Dec 2026 | Demo polish (Phase 6): the mock test becomes an exam (FR-CERT-01: cover page, timer, sections including reading comprehension, one question at a time, pass or fail, score history, missed questions as flashcards), the Exam centre a preparation dashboard (FR-CERT-04), Review opens on a deck picker and one study screen serves every deck (FR-FSRS-14, FR-FSRS-16), Profile is grouped with inline saving (FR-AUTH-02), Progress opens on a weekly summary (FR-DASH-01), every story has a picture (FR-READ-01), and Shadowing, Listening and Kana have the shared hero, result summaries and lesson thumbnails (FR-VOICE-05, FR-VOICE-06, FR-CONT-03). |
| 0.27 | 9 Dec 2026 | Chat and speaking practice are one feature, Talk with Lotl, with a Voice / Type switch; FR-VOICE-07 is now push-to-talk (hold to speak, release to send) instead of listening by itself. Added FR-CHAT-11 (translation and reading subtitles). |
| 0.26 | 9 Dec 2026 | All four courses are offered again (`OFFERED_LANGUAGES` defaults to ja, ko, zh, en; L-78 withdrawn): the supervisor's 7 Dec point was about focus, not removing the packs. Added FR-LANG-06 (full exam level path with locked higher levels, level dropdown in the top bar). FR-READ-01 now covers every course: ko, zh and en have six summarised stories each, and the Chinese and English ones pass the level check (two Chinese stories were corrected; English keeps accented words such as café whole). |
| 0.25 | 9 Dec 2026 | Fixes from the developer's walkthrough of the hosted app: FR-FSRS-05 also covers deck study and keeps ratings through server errors and cold starts (5xx, 401, 408, 429); FR-UI-02 Home figures changed to Streak, Words learned, Due today and Exam readiness, with recall on Progress from 10 reviews; FR-LANG-05 adds a language dropdown to the laptop top bar and the phone Home header. FR-AUTH-02 unchanged (the display name now saves on its own, and reminder permission no longer blocks a save). |
| 0.24 | 8 Dec 2026 | From the supervisor's review (7 Dec): NFR-COMPAT-01 reworded for a web-first product (ADR-028); live rooms are part of every demo run; the demo and evaluation offer Japanese only (`OFFERED_LANGUAGES`); the Read aloud screen was removed (its scoring lives in Shadowing, FR-VOICE-03/04 unchanged). Added Should requirements FR-FSRS-14..17 (decks, own flashcards, study sessions with progress, deck statistics; ADR-029) and widened FR-VOICE-07 to a hands-free voice call. Camera AR (FR-AR-01..04, NFR-PERF-04) was first moved to Won't and the same day kept as Could (developer's decision, 8 Dec). |
| 0.23 | 5 Dec 2026 | FR-UI-01 widened from furigana to a reading aid per course (romaji, pinyin, romaja), from the user walkthrough. Added Could requirement FR-VOICE-07 (Speaking practice becomes a spoken back-and-forth conversation that Lotl opens), from the user walkthrough: the old Speaking practice duplicated Shadowing. The sentence-reading screen is kept as "Read aloud", so FR-VOICE-03/04 and the CER evaluation are unchanged. Added Could requirement FR-CONT-04 (an example sentence on each vocabulary card, from Tatoeba), from the user walkthrough. FR-TUTOR-03 (tutor directory and bookings) moved to Won't and removed, to keep the product focused. |
| 0.22 | 5 Dec 2026 | Added Could requirements FR-CHAT-09 (feedback on every turn: AI-check status, a more natural wording from the same model call, the learner's level words, mistake cards), FR-CHAT-10 (conversation summary with a next step) and FR-VOICE-08 ("Say it again" pronunciation scoring inside a conversation), from the developer's completion audit (`docs/audit-2026-12.md`). FR-CHAT-01: a send carries a turn id so a retry after a timeout is not saved twice. FR-CHAT-07: the app now shows when a reply was simplified or adjusted and marks out-of-level words with their level and meaning. FR-FSRS-06: mistake cards are tagged `mistake` and can be filtered in Browse and studied in Custom study. |
| 0.21 | 3 Dec 2026 | NFR-PRIV-01: UAT consent is captured on the signed consent form before each session; the in-app consent screen is switched off by default (`STUDY_CONSENT_VERSION=0`), so the app opens straight to the level choice. TC-PRIV-03 no longer applies. Developer decision. |
| 0.20 | 1 Dec 2026 | NFR-ACCESS-01 now targets a hosted demo with cloud engines (ADR-023): the laptop tunnel was blocked on both available networks (port 7844). The hosted demo is for evaluators only; the evaluated results stay on the laptop setup. |
| 0.19 | 30 Nov 2026 | Added NFR-ACCESS-01 (Should): evaluator access without a dev setup through a public link (laptop + Cloudflare quick tunnel, ADR-022), after Hugging Face Spaces became paid and Azure for Students refused the account. |
| 0.18 | 27 Nov 2026 | No separate supervisor sign-off needed (developer decision); the list is now the baseline and the open questions are closed (ethics clearance for the UAT still to be confirmed). NFR-COMPAT-02 (iOS) set to Won't: no iOS device is available (L-61). |
| 0.17 | 25 Nov 2026 | Added Should requirements FR-LIVE-01..04 (live rooms: codes and QR, live text and push-to-talk voice, Lotl as facilitator, tutor mode), NFR-PERF-05 (live delivery latency) and NFR-PRIV-03 (live-room consent, deletion and retention), requested by the supervisor; ADR-020; question Q17. Backend and realtime service built (Phase 2); app screens follow. |
| 0.16 | 23 Nov 2026 | Added Should requirements FR-CHAT-06 (curriculum inventory), FR-CHAT-07 (level-constrained replies on every AI surface), FR-CHAT-08 (certificate-tuned model with fallback) and NFR-EVAL-03 (ablation of level control), requested by the supervisor ("an AI trained on the certificate"); ADR-019. HSK lists use HSK 3.0 (2026 syllabus); English targets Cambridge A2 Key, not IELTS. |
| 0.15 | 23 Nov 2026 | Added NFR-RES-01 (RAM budget, Should), added by the developer for Workstream R; ADR-018. Speech and vision models now load lazily and unload when idle; one speech recogniser serves every language; Ollama gets a fixed 2048-token context; `demo.ps1` gains profiles and a free-RAM pre-flight. |
| 0.14 | 23 Nov 2026 | After the first phone test: added FR-AR-04 (What's this?, CLIP, ADR-017); FR-AR-01 now shows the English term, opens a word sheet with an explicit Save, uses "Around me" words beyond the exam list (never in the new-card queue or coverage), labels people generically, and uses a 0.4 threshold; Q16 reworded. |
| 0.13 | 23 Nov 2026 | Added Could requirements FR-AR-01..03 (camera AR: look & label, Lotl's hunt, say it to catch it), NFR-PRIV-02 (camera frames never stored) and NFR-PERF-04 (AR detection latency), requested by the developer; ADR-016; supervisor question Q16. FR-AR-03 uses each pack's own FR-VOICE-03 scoring, not kana CER for every language; the ASR service now takes a per-request language (ja, zh). |
| 0.12 | 13 Nov 2026 | Added Could requirements FR-LANG-05 (switch languages on Home), FR-FSRS-07..13 (deck options, interval preview, browser and card info, leeches, custom study, Anki import/export, card types), FR-DASH-04 (heatmap), FR-READ-01 (reading and mining), FR-CERT-03 (bring-your-own past papers), FR-CERT-04 (exam-date planner), FR-TUTOR-01..03 (tutors, no payments) and FR-VOICE-06 (shadowing), requested by the developer; ADR-013..015; supervisor questions Q14–Q15. |
| 0.11 | 12 Nov 2026 | The app is named Lotl (ADR-012); the whole interface uses the Lotl pink palette with contrast checked by a test; FR-UI-03 mascot is now the Lotl axolotl (image poses) instead of the SVG rice ball. |
| 0.10 | 12 Nov 2026 | Added Could requirements FR-FSRS-06 (mistakes become reviews), FR-CHAT-05 (memory-aware chat partner), FR-DASH-03 (learner model), FR-LANG-01..04 (language packs: architecture, Korean, Mandarin, English) and NFR-EVAL-02 (controlled FSRS vs Leitner study, off by default), requested by the developer; pending supervisor (Q12, Q13). ADR-010, ADR-011. |
| 0.9 | 12 Nov 2026 | Added Could requirements FR-CONT-03 (guided kana lessons), FR-VOICE-05 (listening practice) and FR-UI-05 (badges), requested by the developer; pending supervisor. Kana flashcards now come only from completed lessons. FR-FSRS-02: an implausible answer time is stored as unknown instead of rejecting the rating. FR-VOICE-02: a Japanese device voice is selected explicitly; without one nothing is spoken. |
| 0.8 | 11 Nov 2026 | Added Could requirements FR-CONT-02 (kana for complete beginners), FR-UI-02 (daily goal and streak), FR-UI-03 (mascot) and FR-UI-04 (walkthrough), requested by the developer; pending supervisor. ADR-008 speech recognition in WebAssembly; ADR-009 animated purple–turquoise design system. |
| 0.7 | 10 Nov 2026 | ADR-006: core API is pure Python on the signed python.org interpreter (Smart App Control). FR-VOICE-02 spoken replies use the phone's text-to-speech; speech input (FR-VOICE-01/03/04) is off by default and enabled only where Whisper can load. Local demo database is SQLite; Supabase remains the login provider. |
| 0.6 | 8 Nov 2026 | All Could requirements implemented except NFR-COMPAT-02 (needs an iPhone). FR-FSRS-04 uses local notifications scheduled when the app is opened; FR-FSRS-05 reviews only cards cached at the last online fetch; FR-AUTH-04 uses Supabase's Google provider with PKCE and needs the provider configured by the developer. |
| 0.5 | 8 Nov 2026 | FR-CERT-02 uses a Japanese Sentence-BERT model combined with kana similarity (pure BERT scored correct all-kana answers 0.30–0.51); thresholds provisional until compared with human judgements (L-20). Measured retention (NFR-EVAL-01, FR-DASH-01) uses the new `review_logs.state_before`. FR-DASH-02 readiness formula documented in `backend/dashboard/stats.py`. |
| 0.4 | 8 Nov 2026 | ADR-005: the phone records AAC, decoded on the server with a bundled FFmpeg. FR-VOICE-03/04 feedback is recognition-based (kana-level CER alignment), not acoustic phoneme scoring; long-vowel length is not scored (L-18). FR-PRIV-01 account deletion uses the Supabase Auth Admin API with a backend-only secret key, and a token blocklist so the old token gets 401. |
| 0.3 | 6 Nov 2026 | ADR-003 accepted by the developer (Q11 still open for the supervisor). FR-CHAT-02 uses curated rules plus a constrained LLM check instead of LanguageTool (ADR-004); its detection-rate target is fixed after the held-out grammar evaluation. |
| 0.2 | 28 Oct 2026 | FR-AUTH-01 reset uses an emailed code; questions 10 (UAT email) and 11 (ADR-003 stack changes) added. |
| 0.1 | 14 Oct 2026 | First draft from the CP1 proposal and the kickoff seed list. |
