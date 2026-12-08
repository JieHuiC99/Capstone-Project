# Data Model

Revised entity-relationship model for CP2, and every change from the CP1
proposal's ERD (Figure 3.2), so the report figure can be updated. Rationale for
the main decisions is in [ADR-001](adr/001-identity-and-authorization.md) and
[ADR-002](adr/002-primary-keys-and-fsrs-card-state.md).

> Tables are created sprint by sprint. Implemented so far: `profiles` (Sprint 1);
> `items`, `cards` and `review_logs` (Sprint 2); `scenarios`, `conversations` and
> `ai_reports` (Sprint 3); `voice_attempts`, `practice_sentences` and
> `deleted_accounts` (Sprint 4); `cert_attempts` (Sprint 5). All tables are now implemented.

## Entity-relationship diagram

```mermaid
erDiagram
    PROFILES ||--o{ CARDS : owns
    ITEMS ||--o{ CARDS : "scheduled as"
    CARDS ||--o{ REVIEW_LOGS : "history of"
    PROFILES ||--o{ REVIEW_LOGS : records
    PROFILES ||--o{ CONVERSATIONS : holds
    SCENARIOS |o--o{ CONVERSATIONS : "instantiated as"
    PROFILES ||--o{ VOICE_ATTEMPTS : makes
    CONVERSATIONS |o--o{ VOICE_ATTEMPTS : contains
    PROFILES ||--o{ CERT_ATTEMPTS : submits
    PROFILES ||--o{ AI_REPORTS : files
    CONVERSATIONS ||--o{ AI_REPORTS : "reported in"

    PROFILES {
        uuid user_id PK "= Supabase Auth user id (JWT sub)"
        varchar display_name
        varchar target_cert "default JLPT"
        varchar level "N5 or N4"
        float desired_retention "default 0.9, range 0.70-0.97"
        timestamptz created_at
        timestamptz updated_at
    }
    ITEMS {
        bigint id PK
        varchar kind "vocab, kanji, grammar"
        varchar key "expression|reading, unique per kind and level"
        int sequence "introduction order"
        varchar level "N5 or N4"
        jsonb content
        varchar source "where the item came from"
        varchar licence "licence of the source list"
        uuid added_by FK "nullable: learner-added word (Sprint 3)"
    }
    CARDS {
        bigint id PK
        uuid user_id FK
        bigint item_id FK
        smallint state "py-fsrs State"
        smallint step "learning step, nullable"
        float stability "nullable for new cards"
        float difficulty "nullable for new cards"
        timestamptz due
        timestamptz last_review "nullable"
        timestamptz created_at
    }
    REVIEW_LOGS {
        bigint id PK
        uuid user_id FK
        bigint card_id FK
        smallint rating "1 Again, 2 Hard, 3 Good, 4 Easy"
        timestamptz reviewed_at
        int review_duration_ms "nullable"
        float retrievability_before "predicted recall at review time"
        smallint state_before "card state when rated (Sprint 5)"
        smallint state_after
        float stability_after
        float difficulty_after
        timestamptz due_after
        varchar scheduler_version "py-fsrs version"
    }
    SCENARIOS {
        bigint id PK
        varchar slug "unique"
        varchar title
        varchar level
        jsonb script "states and transitions"
        int version
    }
    CONVERSATIONS {
        bigint id PK
        uuid user_id FK
        bigint scenario_id FK "nullable: free chat"
        int scenario_version "nullable: script version used"
        varchar mode "chat, voice, roleplay"
        varchar state "current roleplay state"
        jsonb transcript "messages with feedback, latency, filter outcome"
        timestamptz completed_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    VOICE_ATTEMPTS {
        bigint id PK
        uuid user_id FK
        bigint conversation_id FK "nullable"
        bigint sentence_id FK "nullable: practice sentence"
        varchar kind "practice or conversation"
        text reference_text "empty for free speech"
        text transcript
        float cer "kana-normalised, nullable"
        smallint score "0-100, practice only"
        float audio_seconds
        int decode_ms
        int asr_ms
        int dialogue_ms "nullable"
        int tts_ms "nullable"
        int server_ms "all server-side work"
        int client_total_ms "phone: end of recording to reply playing"
        jsonb models "model names and versions"
        jsonb device "device and OS info"
        boolean audio_retained "always false: uploads are not stored"
        varchar reply_audio "file name; deleted after 24 h"
        timestamptz created_at
    }
    CERT_ATTEMPTS {
        bigint id PK
        uuid user_id FK
        varchar level
        jsonb questions "as generated, incl. answer key"
        jsonb answers
        numeric score "nullable until submitted"
        numeric max_score
        jsonb breakdown "per-question results"
        varchar scorer "scorer and similarity model"
        timestamptz started_at
        timestamptz submitted_at "nullable"
    }
    AI_REPORTS {
        bigint id PK
        uuid user_id FK
        bigint conversation_id FK
        int message_index
        text note "nullable"
        timestamptz created_at
    }
```

## Changes from the CP1 ERD

| # | Change | Reason | Ref. |
|---|---|---|---|
| 1 | `users(id INT)` replaced by **`profiles(user_id UUID PK)`**, keyed by the Supabase Auth user id. `email` is no longer stored here. | Supabase Auth identifies users by UUID, which an INT column cannot hold. Supabase Auth already owns the email; copying it would duplicate personal data. | ADR-001 |
| 2 | All other primary keys are **BIGINT** (Django `BigAutoField`), not INT. | Django's default; `review_logs` is append-only and grows fastest; negligible storage cost. Code and diagram now match. | ADR-002 |
| 3 | New **`cards`** table, one row per user × item, holding the current FSRS state. Unique on (`user_id`, `item_id`); index on (`user_id`, `due`). | CP1 kept FSRS state only in the review history, so finding due cards meant replaying logs. The due-queue query becomes a single index range scan. | ADR-002 |
| 4 | **`review_logs`** now references `card_id` (not `item_id`) and adds `review_duration_ms`, `retrievability_before`, the post-review state and `scheduler_version`. | Keeps a complete, reproducible history; `retrievability_before` allows predicted recall to be compared with actual recall when evaluating FSRS (NFR-EVAL-01). | ADR-002 |
| 5 | **`items`** gains `source`, `licence`, a natural `key` and an introduction `sequence`; `type` is renamed `kind`. | Content provenance must be recorded because JLPT lists are community-compiled (FR-CONT-01, L-02). | — |
| 6 | New **`cert_attempts`** table. | The certification module scores answers but CP1 had nowhere to store them (FR-CERT-01). | — |
| 7 | New **`voice_attempts`** table with per-stage and total latency, CER, model versions and device info. | The Results chapter depends on this data (NFR-PERF-01, NFR-ACC-01). | — |
| 8 | `conversations` gains `mode`; `scenarios` gains `version`. | Distinguishes free chat, voice and roleplay; scenario edits stay traceable to results. | — |
| 9 | New **`ai_reports`** table. | Stores in-app reports of incorrect AI output, a mitigation named in proposal 4.4.3 (FR-CHAT-04). | — |
| 10 | **`progress` removed** (proposed; supervisor question 9). | It stored values derivable from `review_logs`, `voice_attempts` and `cert_attempts`. Storing them twice risks inconsistency; the dashboard computes them with queries instead. Can be reintroduced as a cache if performance requires. | — |
| 11 | **`items.added_by`** (nullable FK to `profiles`), with uniqueness split into curated items (kind, level, key) and learner items (added_by, kind, key). | Words tapped in a conversation that are not in the curated list (FR-CHAT-03) belong to that learner only and never enter other learners' new-card queues. Deleting the learner deletes them. | — |
| 12 | `conversations` gains `state`, `scenario_version`, `completed_at`, `updated_at`; `scenarios` gains `slug`. | The roleplay state machine's current state and the exact script version are stored with each conversation, so results stay traceable (FR-RP-01). | — |
| 13 | `voice_attempts`: `upload_ms` and `total_ms` replaced by `decode_ms`, `server_ms` and `client_total_ms`; adds `kind`, `sentence_id`, `score`, `audio_seconds`, `reply_audio`. New **`practice_sentences`** and **`deleted_accounts`** tables. | The server cannot time the upload itself; the phone reports its end-to-end time and the network share is derived (client − server). Account deletion must invalidate tokens that are still unexpired (FR-PRIV-01). | ADR-005 |
| 14 | `review_logs` gains `state_before`; `cert_attempts` gains `questions`, `answers`, `scorer`, `started_at` (`submitted_at` nullable). | Measured retention counts only reviews of cards already in the Review state (NFR-EVAL-01). Storing the generated questions with their answer key keeps every score reproducible even if the item bank changes. | — |

## Notes

- **Ownership.** Every user-owned table has `user_id`. Django scopes every query
  by it (primary control); RLS is enabled on every table as defence in depth
  for the Supabase Data API (ADR-001).
- **Time.** All timestamps are `timestamptz` in UTC (py-fsrs requires
  timezone-aware UTC datetimes).
- **Audio.** Raw audio is not stored in these tables. Where audio is kept
  (if at all) is decided in the voice sprint, subject to NFR-PRIV-01.

## Additions on 12 Nov 2026 (ADR-010, ADR-011)

| Table | Column | Type | Purpose |
|---|---|---|---|
| `profiles` | `target_language` | varchar(2): ja / ko / zh / en | The language being learnt; the level must belong to it (check constraint). Levels: N5, N4, K1, K2, H1, H2, A1, A2 |
| `profiles` | `mistakes_to_reviews` | boolean, default true | FR-FSRS-06 switch |
| `conversations` | `language` | varchar(2) | Language of the chat or roleplay; free chats resume per language |
| `items` | `kind = grammar`, `added_by` set | — | Learner-owned "Fix the sentence" cards from the learner's own errors (FR-FSRS-06) |
| `cards` | `scheduler` | varchar(8): fsrs / leitner, default fsrs | Study arm, fixed at creation (NFR-EVAL-02) |
| `cards` | `leitner_box` | smallint, null | Leitner box 1–5 for the baseline arm |
| `review_logs` | `scheduler` | varchar(8), default fsrs | Arm that set `due_after` |

Chat transcripts also store `targets` and `targets_used` per partner reply (FR-CHAT-05). No new
tables, so the RLS hardening (NFR-SEC-03) still covers every app table.

## Additions on 13 Nov 2026 (ADR-013..015)

| Table | Column / change | Purpose |
|---|---|---|
| `profiles` | `levels` JSON {language: level} | FR-LANG-05: restore the level when switching back |
| `profiles` | `role` learner / tutor | FR-TUTOR-01 |
| `cards` | `suspended`, `buried_until`, `lapses`, `tags`, `template` | FR-FSRS-09/10/13; unique (user, item, template) replaces unique (user, item) |
| `deck_settings` (new) | user, language, limits, steps, retention, max interval, leech threshold, order, exam date, card types | FR-FSRS-07, FR-CERT-04 |
| `paper_attempts` (new) | user, exam, language, label, sections, answers, answer_key, seconds, result | FR-CERT-03 (no question text) |
| `voice_attempts` | kind `shadowing` | FR-VOICE-06 |
| `tutor_links`, `tutor_assignments` (new) | consented links with scopes, word lists (`tutor_profiles` and `tutor_bookings` dropped 5 Dec 2026, migration `tutoring/0002`, with FR-TUTOR-03) | FR-TUTOR-01/02 |

New tables are in the public schema, so `core/security.py` enables RLS on them after `migrate`
(NFR-SEC-03); every view filters by the caller and has isolation tests.

## Additions on 25 Nov 2026 (ADR-020, live rooms)

| Table | Column / change | Purpose |
|---|---|---|
| `live_rooms` (new) | code (6 chars, unique among rooms not ended), host (SET NULL), language, level, mode peer / tutor, tutor link, topic or scenario, status waiting / active / ended, expires_at, started_at, ended_at, last_seq | FR-LIVE-01, FR-LIVE-04 |
| `live_members` (new) | room, user, role host / guest, joined_at, consented_at; unique (room, user); at most 2, checked under a row lock | FR-LIVE-01, NFR-PRIV-03 |
| `live_messages` (new) | room, seq (unique per room), author (CASCADE), text, via text / voice, client_msg_id (unique per room and author), feedback (author only), deleted | FR-LIVE-02, FR-LIVE-03 |
| `live_summaries` (new) | room, user, payload (words used, findings, suggested words), accepted_at; unique (room, user) | FR-LIVE-03 |
| `voice_attempts` | kind `live` | FR-LIVE-02, NFR-PERF-05 |
| `review_logs` | source `live` (reserved; live rooms rate no cards yet) and `world` (Workstream D) | FR-LIVE-03 |

The host is SET NULL rather than CASCADE, so deleting the host's account keeps the partner's own
messages; the host's messages, membership and summary go with their profile (NFR-PRIV-03). Rooms
older than `LIVE_RETENTION_DAYS` (30) are deleted by `manage.py purge_live`.

## Additions on 5 Dec 2026 (FR-VOICE-07/08, FR-UI-01, FR-CONT-04)

| Table | Column / change | Purpose |
|---|---|---|
| `profiles` | `romanization` JSON {ja, ko, zh: bool} (migration `accounts/0010`) | FR-UI-01: romaji, romaja and pinyin switch per course |
| `conversations` | mode `voice` | FR-VOICE-07: Speaking practice as a spoken conversation that Lotl opens |
| `voice_attempts` | kind `repeat` | FR-VOICE-08: "Say it again" on a sentence of the conversation |
| `items` | `content.example`, `content.example_en`, `content.example_id` (data only, no migration) | FR-CONT-04: Tatoeba example sentence and its id for attribution; letter items keep their own example *word* object under `example` |
| `items` | level `N4` vocabulary rows (data only) | FR-CONT-01: JLPT N4 cards (`seed_n4`) |
| `tutor_profiles`, `tutor_bookings` | dropped (migration `tutoring/0002`) | FR-TUTOR-03 moved to Won't |

The review source `world` stays in the enum, reserved; nothing writes it since the 3D spike was removed.

## Additions on 8 Dec 2026 (FR-FSRS-14..17, ADR-029)

| Table | Column / change | Purpose |
|---|---|---|
| `decks` (new) | user (CASCADE), name (unique per user), description, language, created_at, updated_at | A learner's own decks |
| `cards` | `deck_id` nullable FK to `decks` (SET NULL); null = the built-in course deck | Organise cards into decks |
| `items` | learner-created cards are items with `added_by` = the learner and `content` front/back/reading/notes/example/tags (no migration) | Own flashcards reuse the existing scheduling, history and rating path |

`decks` is in the public schema, so `core/security.py` enables RLS on it after `migrate`; every deck view
filters by the caller.
