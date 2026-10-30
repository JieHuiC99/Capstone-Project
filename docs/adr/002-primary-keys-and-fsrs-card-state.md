# ADR-002: Primary-key type and FSRS card state

- **Status:** Accepted (developer); amended 2026-10-30; to be reviewed with the supervisor
- **Date:** 2026-10-14
- **Deciders:** Developer; supervisor review pending
- **Related requirements:** FR-FSRS-01, FR-FSRS-02, FR-FSRS-03, NFR-EVAL-01

## Context

1. **Key type mismatch.** Django's default primary key is `BigAutoField`
   (BIGINT), while the CP1 ERD specifies INT. Code and diagram must agree.
2. **No current card state.** The CP1 ERD stores stability and difficulty only
   in `review_logs`, an append-only history. To find the cards due today, the
   app would have to find the latest log for every user × item pair and
   reconstruct its state, which is slow and error-prone.
3. **The FSRS library's model.** py-fsrs represents each card's memory state as
   a `Card` (state, learning step, stability, difficulty, due date, last
   review) and each review as a `ReviewLog`. In recent versions, new cards
   have no stability or difficulty until their first review. Field names have
   changed between major versions, so they must be checked against the
   installed version.

## Options considered

**Primary keys**

| Option | Advantages | Disadvantages |
|---|---|---|
| INT (`AutoField`) | Matches the CP1 diagram | Must override Django's default; 2.1 billion row ceiling on the fastest-growing table |
| **BIGINT (`BigAutoField`)** | Django's default (fewer surprises); no realistic ceiling; Supabase's own default for new tables | 4 extra bytes per key (negligible at prototype scale) |
| UUID everywhere | Globally unique, non-sequential | Larger indexes, no natural ordering; unnecessary because every query is user-scoped (ADR-001) |

**FSRS state storage**

| Option | Advantages | Disadvantages |
|---|---|---|
| History only (CP1) | Single source of truth | Due-queue query needs "latest log per card"; complex and slow |
| **Current state in `cards` + history in `review_logs`** | Due queue is one indexed query; history kept for evaluation | Current state duplicates the last log (kept consistent by a transaction) |

## Decision

1. `DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"`; all app tables use
   BIGINT keys **except** `profiles`, whose key is the Supabase UUID
   (ADR-001). The ERD is updated to BIGINT.
2. A **`cards`** table holds one row per user × item with the py-fsrs card
   state: `state`, `step`, `stability`, `difficulty`, `due`, `last_review`.
   Constraints: **unique (`user_id`, `item_id`)**; **index (`user_id`, `due`)**.
3. **`review_logs`** stays append-only and records, per review: `card_id`,
   `rating`, `reviewed_at`, `review_duration_ms`, `retrievability_before` (the
   recall probability the scheduler predicted at review time), the
   post-review state, and `scheduler_version`.
4. A rating is applied in **one database transaction**: lock the card row
   (`select_for_update`), compute the new state with py-fsrs, update the card,
   append the log. A double-tap therefore cannot apply a rating twice.
5. Exact py-fsrs field names are confirmed against the installed version in
   Sprint 2; this ADR is amended if they differ.

## Consequences

- **Performance:** the due queue is an index range scan on (`user_id`, `due`);
  each review costs one update and one insert.
- **Security:** both tables carry `user_id` and follow ADR-001 scoping.
- **Ethics and privacy:** review data is learning behaviour only; deleted with
  the account (FR-PRIV-01).
- **Usability:** fast queue loading on a mid-range phone.
- **Cost and maintainability:** the duplicated current state is a deliberate
  cache, kept consistent by the transaction and checked by tests.
- **Evaluation:** storing `retrievability_before` with the actual rating lets
  the Results chapter compare predicted and actual recall, the way FSRS's own
  benchmark evaluates schedulers (NFR-EVAL-01).

## Verification

- `test_FR_FSRS_02_*`: after each rating, stored state equals py-fsrs
  `review_card` output for the same card, rating and time; exactly one log row
  is added.
- `test_FR_FSRS_01_*`: the queue returns only the user's cards with
  `due <= now`, in due order.
- A database constraint test confirms a second card for the same user × item
  is rejected.

## References

- py-fsrs (Open Spaced Repetition), GitHub.
- Ye, Su & Cao (2022); Su et al. (2023), as cited in the CP1 proposal, Section 2.4.
- CP1 proposal, Figure 3.2 and Section 3.5.3.

## Amendment (2026-10-30, Sprint 2 implementation)

- **py-fsrs version confirmed:** 6.3.2. Its `Card` fields are `card_id`,
  `state` (Learning=1, Review=2, Relearning=3), `step`, `stability`,
  `difficulty`, `due` and `last_review`, as assumed. A new card has `step=0`
  and no stability or difficulty. `review_duration` is in milliseconds.
  Retrievability comes from `Scheduler.get_card_retrievability(card, now)`.
- **Fuzzing:** on in the app (`FSRS_ENABLE_FUZZING=True`), so cards do not
  cluster on the same day. Off in tests, so stored state can be compared
  exactly with py-fsrs output.
- **New cards:** up to 10 a day (`FSRS_NEW_CARDS_PER_DAY`) for the learner's
  level. They are introduced in Genki lesson order, then list order. A
  learner who has not chosen a level gets none. Days are counted in UTC
  (a simplification; local-time days are future work).
- **Locking:** `select_for_update(of=("self",))` locks only the card row,
  not the learner's profile row.
- **Extra fields:**
  - `review_logs.due_after` (the scheduled due date) makes interval analysis
    possible without replaying history.
  - `items.key` (expression|reading) provides idempotent seeding.
  - `items.sequence` sets the introduction order.
- **Verified by:** `tests/test_fsrs.py`. Stored state equals py-fsrs output
  across a Good, Good, Again, Good, Easy sequence.
