# Manual Test Cases

The test-case table promised in proposal Section 3.7. Each case verifies one
requirement from [requirements.md](requirements.md). Automated tests are listed
in [traceability.md](traceability.md); this table holds cases run by hand on
the device (and the planned automated security cases, for completeness).

**Device under test:** the developer's Android phone, Expo Go for SDK 58 (Play Store); model and
Android version to be added by the developer. Laptop: i5-1240P, 7.7 GB, Windows 11 with Smart App
Control on. Connection: home Wi-Fi via the Node relay (ADR-006).

**First run, 10 Nov 2026 (22:58–23:13):** results below come from the API log and the database
after the developer's walk-through. Steps the server cannot observe (colours, layout, restart
behaviour) are marked *not observed*; re-run them while watching the screen.

| ID | Module | Requirement | Precondition | Steps | Expected result | Actual result | Pass/Fail | Date |
|---|---|---|---|---|---|---|---|---|
| TC-AUTH-01 | Auth | FR-AUTH-01 | App installed; email not registered | 1. Open app 2. Choose Sign up 3. Enter email and password 4. Confirm via email link | Account created; user lands in onboarding | Sign-up on the phone created the account and opened onboarding (email confirmation is off during development, so step 4 not run) | Partial | 2026-11-10 |
| TC-AUTH-02 | Auth | FR-AUTH-01 | Registered user signed in | 1. Sign out 2. Sign in with the same credentials | Sign-out returns to the sign-in screen; sign-in restores the session | | | |
| TC-AUTH-03 | Auth | FR-AUTH-01 | Registered user signed out | 1. Choose Forgot password 2. Enter email 3. Enter the emailed code and a new password 4. Sign in with it | Password changed; sign-in with the new password succeeds | | | |
| TC-AUTH-04 | Auth | FR-AUTH-01 | Registered user signed out | 1. Sign in with a wrong password | Clear error shown; no session created | | | |
| TC-PROF-01 | Profile | FR-AUTH-03 | New user, first sign-in | 1. Sign in 2. Choose level N5 on onboarding 3. Restart app | Level saved; onboarding not shown again | Level N5 chosen and stored (`profiles.level = N5`); restart *not observed* | Partial | 2026-11-10 |
| TC-PROF-02 | Profile | FR-AUTH-02 | Signed-in user with a profile | 1. Open Profile 2. Change display name and level 3. Save 4. Restart app | Changes shown after restart (loaded from Django `/api/me/`) | | | |
| TC-SEC-01 | Backend | NFR-SEC-01 | Backend running | 1. Call `/api/me/` with an expired token 2. With a token signed by another key 3. With no token | 401 for all three | | | |
| TC-SEC-02 | Backend | NFR-SEC-01 | Two users A and B exist | 1. As A, request or modify B's resources by ID | 404; B's data unchanged | | | |
| TC-SEC-03 | Database | NFR-SEC-03 | App tables migrated to Supabase | 1. Call the Supabase Data API for an app table using only the publishable key | No rows returned / request denied | | | |
| TC-M1-01 | Mobile | NFR-COMPAT-01, FR-AUTH-02 | Backend on laptop LAN IP; phone on same network | 1. Sign in on the phone 2. Open Profile | Profile data loads from Django (milestone M1 exit test) | Profile, review queue and stats loaded from Django over Wi-Fi through the relay; all requests 200/201 | Pass | 2026-11-10 |
| TC-FSRS-01 | FSRS | FR-FSRS-01 | Onboarded user (N5), no cards yet; content seeded | 1. Open Home 2. Note the due count 3. Open Review | Up to 10 new N5 words shown; count matches | 10 new N5 cards served in the first session | Pass | 2026-11-10 |
| TC-FSRS-02 | FSRS | FR-FSRS-02 | Review session open | 1. Tap the card to reveal 2. Rate Good 3. Rate the next card Again | The next card appears each time; a summary at the end; a card rated Again returns within minutes | 10 ratings applied (6 × Easy, 4 × Good); Again not tried, end summary *not observed* | Partial | 2026-11-10 |
| TC-FSRS-03 | FSRS | FR-FSRS-01 | All of today's cards reviewed | 1. Return to Home 2. Open Review | 'Nothing due right now'; due count 0 | | | |
| TC-CHAT-01 | Chat | FR-CHAT-01 | Onboarded user; Ollama running with `qwen2.5:1.5b`; backend on LAN | 1. Home → Conversation practice 2. Send 週末に映画を見ました。 | A Japanese reply appears; reopening the conversation shows both messages | Japanese replies to 3 messages; reopening keeps the conversation (since 6f6d9c3, Chat reopens the latest one); warm turns 1.6–2.1 s, first 11.3 s (model unloaded) | Pass | 2026-11-10 |
| TC-CHAT-02 | Chat | FR-CHAT-02 | Conversation open | 1. Send 日本語は難しいでした。 2. Send 私は学生です。 | 1: "Grammar" card 難しいでした → 難しかったです. 2: "No grammar issues found" | | | |
| TC-CHAT-03 | Chat | FR-CHAT-03 | A partner reply is shown | 1. Tap an underlined word 2. Choose Add 3. Tap the same word again and Add | 1–2: "Added … to your flashcards"; 3: "already in your flashcards"; the word appears in Review | | | |
| TC-CHAT-04 | Chat | FR-CHAT-04 | A partner reply is shown | 1. Tap Report 2. Choose "Not natural" 3. Open Django admin → AI reports | Confirmation shown; the report lists the reply text and time | | | |
| TC-CHAT-05 | Chat | FR-CHAT-01 | Ollama stopped | 1. Send a message | "The conversation partner is not available right now" shown; the app does not crash; message can be resent after restarting Ollama | | | |
| TC-RP-01 | Roleplay | FR-RP-01, FR-RP-02 | Scenarios seeded (`seed_scenarios`) | 1. Home → Roleplay → カフェで注文 2. Answer 一人です → 紅茶をお願いします → いいえ、けっこうです → はい → カードで | Each partner line follows the script; tip updates; completion screen lists new flashcards; Review shows them | Asking-directions completed. Café stuck at the greeting: さにんです / よん unrecognised → fixed in 54fc60f (1–10 people, example in redirect); café re-run pending | Fail → fixed, re-test | 2026-11-10 |
| TC-RP-02 | Roleplay | FR-RP-01 | Café roleplay at the drink question | 1. Send 今日はいい天気ですね。 | Partner repeats the drink question (redirect); state does not change | | | |
| TC-VOICE-01 | Voice | FR-VOICE-01, FR-VOICE-03 | `scripts/demo.ps1` started with the ASR service (ADR-008); `seed_practice_sentences` run | 1. Home → Speaking practice 2. Tap Listen 3. Tap to speak, read the sentence, tap Stop | Model reading plays; a score 0–100 and "We heard: …" appear within a few seconds | | | |
| TC-VOICE-02 | Voice | FR-VOICE-03, FR-VOICE-04 | Practice screen open | 1. Read the sentence but say a different word in the middle | Score below 100; that word shown in red with the wrong kana underlined | | | |
| TC-VOICE-03 | Voice | FR-VOICE-01, FR-VOICE-02, NFR-PERF-01 | Conversation open; Ollama running | 1. Tap 🎤 2. Say 週末に映画を見ました 3. Tap Stop | Your words appear with 🎤; the partner's reply appears and is spoken aloud; repeat ≥ 30 times across sessions for the latency report | | | |
| TC-VOICE-04 | Voice | FR-VOICE-01 | Microphone permission denied in Android settings | 1. Tap to speak | Clear message that microphone permission is needed; no crash | | | |
| TC-PRIV-01 | Privacy | FR-PRIV-01, NFR-PRIV-01 | At least one spoken message and one practice attempt | 1. Profile → Delete voice data → Delete | Confirmation with counts; spoken messages show "Voice message deleted"; typed messages remain | | | |
| TC-PRIV-02 | Privacy | FR-PRIV-01 | `SUPABASE_SECRET_KEY` set in backend/.env; a throwaway test account | 1. Profile → Delete account → confirm 2. Try to sign in again | App returns to sign-in; signing in fails (user removed in Supabase Auth → Users) | | | |
| TC-PRIV-03 | Privacy | NFR-PRIV-01 | A new account (or `STUDY_CONSENT_VERSION` raised) | 1. Sign up / sign in 2. Read the consent screen 3. Tap Not now 4. Sign in again, switch on the optional item, tap I agree 5. Restart the app | 3: signed out, nothing recorded. 4: level onboarding (or Home) opens. 5: consent screen not shown again | | | |
| TC-CERT-01 | Certification | FR-CERT-01 | Onboarded N5 user; N5 content seeded | 1. Home → Mock test → Start 2. Answer all questions 3. Submit 4. Reopen it from Past tests | Score out of 22 shown; correct options green, wrong red, with explanations; the same result reappears from history; Submit is not offered again | Mock test submitted and scored (8.5 / 22); colours and history view *not observed* | Partial | 2026-11-10 |
| TC-CERT-02 | Certification | FR-CERT-02 | A test open at a translation question | 1. Type the answer in kana only 2. Submit | Full credit for a correct kana answer; the model answer and similarity are shown | | | |
| TC-DASH-01 | Dashboard | FR-DASH-01, FR-DASH-02 | A learner with several days of reviews and one mock test | 1. Home → Progress | Readiness, measured recall (with n and CI), reviews-per-day chart, card stages and mock-score chart shown; numbers match Django admin counts | | | |
| TC-AUTH-05 | Auth | FR-AUTH-04 | Google provider configured in Supabase (README) | 1. Sign in → Continue with Google 2. Choose a Google account | Returns to the app signed in (onboarding for a new user); Supabase Auth → Users shows the Google identity | | | |
| TC-FSRS-04 | FSRS | FR-FSRS-04 | Notifications allowed; at least one card due | 1. Profile → Review reminders on, choose a time 2 minutes ahead (use a custom time via `reminder_time` in admin if needed) 2. Return to Home, close the app | A "Time to review" notification appears at the chosen time | | | |
| TC-FSRS-05 | FSRS | FR-FSRS-05 | Due cards loaded once while online | 1. Turn on airplane mode 2. Open Review and rate 3 cards 3. Turn the network back on and open Home | Offline banner shown while rating; after reconnecting, the 3 ratings appear once each in Django admin (Review logs) | | | |
| TC-UI-01 | Interface | FR-UI-01 | A conversation with kanji in replies | 1. Profile → furigana off → Save 2. Open a chat 3. Turn it on again | Readings appear above kanji only when on; the setting survives an app restart | | | |
| TC-UI-02 | Interface | FR-UI-02 | Onboarded learner | 1. Review 10 cards 2. Send one chat message 3. Open Home | The goal ring fills to 100% with a count-up, 'Goal met' appears, the streak chip shows ≥ 1 day | | | |
| TC-UI-03 | Interface | FR-UI-03 | Any screen with the mascot | 1. Finish a review session 2. Turn on Android 'Remove animations' and repeat | 1: mascot cheers with confetti; 2: final state shown with no motion | | | |
| TC-UI-04 | Interface | FR-UI-04 | New account after consent and level | 1. Swipe through the walkthrough 2. Close and reopen the app | 1: three cards then Home; 2: walkthrough not shown again | | | |
| TC-KANA-01 | Content | FR-CONT-02 | New account | 1. Onboarding → 'Not yet: start me with kana' 2. Open Review | The first cards are あ い う え お…, kana face large, back shows romaji, example and Listen | | | |
| TC-KANA-02 | Content | FR-CONT-02 | Any learner | 1. Learn → Hiragana & katakana 2. Tap か 3. Quiz → Start, answer 10 | 2: か pops, is spoken, detail card shows 'ka'; 3: right answers turn green, wrong ones shake; score with confetti at ≥ 70% | | | |
| TC-KANA-03 | Content | FR-CONT-03 | Japanese voice installed on the phone | 1. Learn → Hiragana & katakana → Lesson 1 2. Go through Meet, Match, Listen, Check 3. Back to the kana screen 4. Open Review | 1-2: each kana spoken in Japanese, wrong matches shake; 3: lesson 1 done, lesson 2 unlocked and pulsing; 4: あいうえお appear as cards | | | |
| TC-LISTEN-01 | Voice | FR-VOICE-05 | Any learner | 1. Learn → Listening 2. Play, type the sentence in kana 3. Next, type one word wrong | 2: score 100 in a ring; 3: score below 100, the wrong word in red | | | |
| TC-UI-05 | Interface | FR-UI-05 | A learner who has not reviewed yet | 1. Review 10 cards 2. Open Home 3. Open Progress | 2: 'New badge: First steps' with confetti, once; 3: First steps in colour, others grey with progress | | | |
| TC-FSRS-06 | FSRS | FR-FSRS-06 | Japanese learner, "Turn my mistakes into reviews" on | 1. Conversation: send 日本語は難しいでした 2. Open Review 3. Progress → Weak points | 2: a "Fix the sentence" card for this error is in the queue; 3: the error is listed with its count | | | |
| TC-CHAT-05 | Chatbot | FR-CHAT-05 | A learner with several cards at low recall | 1. Start a new conversation 2. Send 3 messages | A reply that uses one of the weak words shows a "Practising" chip naming it; the transcript stores the targets for every reply | | | |
| TC-DASH-03 | Dashboard | FR-DASH-03 | A learner with a week of reviews | 1. Open Progress | The 7-day forecast bars grow in; the skills chart animates; skills without enough data say "not enough data"; at-risk words listed with recall % | | | |
| TC-LANG-01 | Languages | FR-LANG-01 | Japanese learner with cards | 1. Profile → language 한국어 2. Choose level K1 3. Open Review, Learn, Progress 4. Switch back to 日本語 | 3: only Korean cards, scenarios and lessons; 4: Japanese cards and progress as before | | | |
| TC-LANG-02 | Languages | FR-LANG-02 | Learner on Korean K1 | 1. Learn → Hangul → lesson 1 2. Conversation: send 저는 학생는 아니에요. 3. Roleplay café to the end | 1: letters spoken in a Korean voice; 2: feedback 는 → 은; 3: roleplay completes | | | |
| TC-LANG-03 | Languages | FR-LANG-03 | Learner on Mandarin H1 | 1. Learn → Pinyin and tones → lesson 1 2. Conversation: send 我有一书。 3. Mock test, submit | 1: mā má mǎ mà spoken in a Chinese voice; 2: feedback 一书 → 一本书; 3: pinyin reading questions scored | | | |
| TC-LANG-04 | Languages | FR-LANG-04 | Learner on English A1 | 1. Conversation: send She like coffee. 2. Review a card 3. Roleplay café to the end | 1: feedback like → likes; 2: the card shows the Malay meaning; 3: roleplay completes; no alphabet card on Learn | | | |
| TC-FSRS-06 | FSRS | FR-FSRS-02 | Review tab open on a card | 1. Switch to another tab for > 10 minutes 2. Return and rate the card | The rating is accepted and the next card appears (no 'duration' error) | | | |
| TC-AR-01 | Camera AR | FR-AR-01 | Laptop on mains power; `demo.ps1` shows "Camera AR on"; learner on N5 | 1. Learn → Look & label 2. Allow the camera 3. Point at a cup, a chair and a book | 2: camera preview; 3: tags カップ, 椅子, 本 appear inside each object within about 2 s, marked New | | | |
| TC-AR-02 | Camera AR | FR-AR-01 | As TC-AR-01, tags visible | 1. Tap the カップ tag 2. Tap it again 3. Browse cards | 1: the word is spoken in a Japanese voice and "saved to your cards" shows; the chip becomes Learning; 3: exactly one カップ card | | | |
| TC-AR-03 | Camera AR | FR-AR-02 | At least one due AR word (e.g. 本 from TC-AR-02, due) | 1. Lotl's hunt 2. Point at the object | 1: Lotl asks for the word; 2: "You found it!"; Card info shows a new review | | | |
| TC-AR-04 | Camera AR | FR-AR-02 | A hunt target that is not in the room | 1. Tap Hint 2. Tap "Can't find one" 3. On the next target, tap Give up | 1: the meaning is shown; 2: next target, no review logged; 3: the card is rated Again | | | |
| TC-AR-05 | Camera AR | FR-AR-03 | Speech input on; learner on N5 (then H1) | 1. Say it 2. Tap a hidden tag 3. Record the word | 3: the word is revealed with a score; Profile → Delete voice data removes it | | | |
| TC-AR-06 | Camera AR | FR-AR-01, NFR-PRIV-02 | Fresh install | 1. Open Look & label, deny the camera twice 2. Reopen 3. Stop the vision service 4. Start the API with `-NoAR` | 2: message and Open settings button; 3: "Try again" after three failed frames; 4: no Look & label entry on Learn | | | |
| TC-PRIV-04 | Privacy | NFR-PRIV-02 | After TC-AR-01 | 1. Check the app's cache size before and after 20 frames 2. Search `backend` and the temp folder for new image files | 1: the cache does not grow with frames; 2: none | | | |
| TC-VOICE-05 | Voice | FR-VOICE-02 | Phone without Japanese text-to-speech data | 1. Open Kana and tap あ 2. Install the Japanese voice as the notice says 3. Tap Test voice | 1: nothing spoken, the install notice shows; 3: あいうえお spoken in Japanese, notice disappears | | | |


**Observed but not yet covered by a rule (FR-CHAT-02, L-16):** in the 10 Nov chat, こんばんわ
(for こんばんは) and 日本語て (for 日本語って) got no grammar feedback. Add them to the held-out set
or the rules.
