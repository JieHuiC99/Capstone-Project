# Week 6 (2–8 Nov 2026): Sprint 3, chatbot and roleplay

Factual record of work, decisions and problems. Recorded 6 Nov 2026.

## Work done

### Decisions recorded
- **ADR-003 accepted by the developer (6 Nov).** Piper is the primary TTS,
  Qwen2.5-1.5B is served through Ollama, and Whisper base runs through
  Transformers. Supervisor review (Q11) is still open.
- **ADR-004 (new).** Grammar feedback uses curated N5/N4 rules plus a
  constrained LLM JSON check, replacing LanguageTool (L-03).
- Requirements baseline bumped to v0.3.

### Backend: new `dialogue` app
- **Dialogue client.** Calls the local Ollama server over HTTP, so no ML
  library runs inside Django.
  - Language filter (L-14): rejects Latin words, kana-less CJK and Hangul,
    retries once with a stricter note, then falls back to an authored line.
    The outcome is stored with each reply.
  - `manage.py dialogue_check` runs a live smoke test.
- **Free chat (FR-CHAT-01/02/04).**
  - `conversations` and `ai_reports` tables; RLS is applied by the existing
    post-migrate hardening.
  - Each learner message gets grammar feedback. Each partner reply records
    its model, latency and filter outcome.
  - The model is called outside the database transaction; messages are then
    appended under a row lock.
  - If the model is unreachable, the API returns HTTP 503 and saves nothing.
- **Grammar rules.** 6 token-based rules (fugashi/UniDic) and 3 regular
  expressions:
  - double copula;
  - i-adjective past;
  - i-adjective + な;
  - na-adjective + い;
  - dictionary-form verb + です;
  - polite/plain mixing (shown as a hint only);
  - を with 行く/来る/帰る;
  - で with 住む;
  - future time word + ました.
- **Word → flashcard (FR-CHAT-03).**
  - Partner replies carry tokens (dictionary form and reading).
  - `POST /api/cards/from-word/` matches the curated N5 bank first. Otherwise
    it creates a learner-private item (new `items.added_by`).
  - No duplicate cards. `seed_n5` no longer touches learner items.
- **Roleplay (FR-RP-01/02).**
  - `scenarios` table; `seed_scenarios` validates each script and refuses
    edits without a version bump.
  - Two authored, branching N5 scripts: カフェで注文 (8 states) and 道を聞く
    (7 states).
  - A `transitions` machine allows only the authored moves. Input is matched
    by kana/kanji patterns; anything else gets the state's redirect line.
  - Finishing a scenario adds its vocabulary as cards once.
- **Tests:** 168 pass, 2 PostgreSQL-only skipped (41 at the end of Sprint 2).
  This includes one test per authored roleplay transition, and cross-user 404
  tests for conversations, roleplay and reports.

### Evaluation
- `eval/grammar_eval.py`: rules vs LLM-only vs hybrid, by model, on the
  development set (the 10 spike sentences).

| Method | Detected | Exact fix | False alarms (on corrected) | LLM median |
|---|---|---|---|---|
| Rules | 8/10 | 8 | 0/10 | — |
| LLM only, Qwen2.5-1.5B | 1/10 | 0 | 0/10 | 0.38 s |
| LLM only, Qwen2.5-3B | 2/10 | 1 | 0/10 | 1.2 s |
| Hybrid (1.5B) | 9/10 | 8 | 0/10 | 0.38 s |

The rules were written from these sentences' categories, so this is not a
test result. `eval/data/grammar_heldout.csv` is the empty held-out set.

### Mobile
- Conversation screen, shared with roleplay:
  - grammar feedback cards labelled "Grammar", "AI suggestion" or
    "Style tip";
  - underlined words in partner replies that can be tapped to add them as
    flashcards;
  - a Report action on AI replies.
- Roleplay list and session screens, with the scenario tip and a completion
  summary.
- Requests that wait on the model use a 60 s timeout (the default stays 10 s).
- `tsc` clean; Android bundle exports.

### Live end-to-end check (6 Nov)
- Backend on localhost with a throwaway HS256 test secret (Supabase not set
  up yet) and real Ollama.
- **Chat:** warm turns took 1.0–1.3 s in total (first turn 4.2 s), with the
  model taking 0.7–1.2 s. 難しいでした was corrected; 本が読みました got no
  feedback.
- **Roleplay:** the café scenario completed at about 0.4 s per turn, and 7
  cards were added.
- **Cold start:** the first model call after loading took 11.9 s.

## Decisions and reasons

| Decision | Reason | Record |
|---|---|---|
| Rules first; LLM findings dropped where they overlap a rule, and labelled "AI suggestion" | On the dev set the rules gave exact fixes; the 1.5B check found 1/10, and its one fix was wrong | ADR-004, L-16 |
| Roleplay model fallback **off by default** (`ROLEPLAY_MODEL_FALLBACK`) | Live check: it misread 3 of 8 off-pattern inputs; a wrong state jump is worse for a beginner than a redirect | L-15 |
| Short hiragana patterns (≤ 2 characters) must match a whole word | 甘いものはいいです contained はい ("yes") as a substring | `dialogue/roleplay.py` |
| Text with no Japanese is never sent to the classifier | The model mapped an English sentence to "ask distance" | `dialogue/roleplay.py` |
| Learner-added words are private items, not shared content | They have no verified provenance (FR-CONT-01) and must not enter other learners' queues | data-model change 11 |
| Cards added from chat/roleplay count toward the 10-new-cards-a-day limit | Keeps the daily workload bounded; noticed in the live run (8 added + 2 new = 10 due) | `learning/scheduling.py` |
| A scenario script change requires a version bump | Results must stay traceable to the exact script | `seed_scenarios` |

## Problems and how they were resolved

- **Substring false match in roleplay patterns** (は+いい read as はい). Fixed
  with whole-word matching for short kana patterns; a regression test was
  added.
- **LLM intent classification unreliable.** Prompt tightened and non-Japanese
  input skipped, but it still misread 3 of 8 inputs, so it was switched off
  by default (L-15).
- **The LLM grammar check adds little value with CPU-sized models.** Recorded
  in L-03 and L-16; the report must not claim the LLM check as a reliable
  mitigation.
- **`expo-doctor` now fails 1 of 21 checks.** Seven Expo packages are one or
  more SDK 57 patch versions behind, because Expo released patches after
  Sprint 2. This is not caused by Sprint 3 code; the bundle still exports.
  Fix: `npx expo install --fix` as a separate change.
- **Supabase still not set up**, so the M1/M2 device tests and all Sprint 3
  device tests (TC-CHAT-*, TC-RP-*) are pending.

## Next steps

1. Developer:
   - set up Supabase and `.env`, then run the M1 + M2 + Sprint 3 device tests
     on the phone;
   - write and verify the held-out grammar set (≥ 10 errors, without
     consulting the rule list), then run `python eval/grammar_eval.py`;
   - rate the dialogue replies (`eval/results/spike_llm_replies.csv`);
   - record the 5 reference sentences for Sprint 4.
2. Supervisor: requirements Q1–Q11, including ADR-003 (Q11), and agreement to
   revise the LanguageTool mitigation claim (4.4.3).
3. Align Expo SDK 57 patch versions (`npx expo install --fix`).
4. Sprint 4: voice pipeline (Whisper base → dialogue → Piper), voice attempts
   with per-stage latency, and CER feedback (FR-VOICE-01..03, NFR-PERF-01).
