# ADR-010: Adaptive learning loop and a controlled scheduler study

- **Status:** Accepted by the developer on 2026-11-12. The study arm is **off until supervisor and
  ethics approval**.
- **Date:** 2026-11-12
- **Deciders:** Developer; supervisor review pending (requirements Q12, Q13)
- **Related requirements:** FR-FSRS-06, FR-CHAT-05, FR-DASH-03, NFR-EVAL-02; NFR-EVAL-01, NFR-PRIV-01

## Context

By 12 Nov every proposed module existed, but each worked on its own:
- chat feedback did not reach revision;
- the chat partner did not know what the learner was forgetting;
- the dashboard showed totals, not a model of the learner.

The developer's assessment was that this felt "like a hackathon project". Similar apps already offer
chat, flashcards and speech, so the project's distinct contribution has to come from how the parts
inform each other, and from measuring that.

The proposal's retention evaluation (NFR-EVAL-01) also compares FSRS only with its own target and
with published results. Without a baseline, it cannot show that FSRS does better than a simpler
scheduler for these learners.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. More separate features | Visible progress | Adds breadth, not depth; nothing new to evaluate |
| B. Connect the modules through the FSRS memory state (chosen) | One idea that runs through the system; each link can be tested and measured; uses data already stored | More cross-module code; observational effects only, unless there is a control |
| C. B plus a between-groups FSRS vs baseline study | Simple analysis | 10–15 participants split in two groups: individual differences swamp the effect |
| D. B plus a **within-learner** FSRS vs Leitner split (chosen, off by default) | Each learner is their own control; arms are assigned per card | Needs consent and ethics approval; a few weeks of reviews before anything can be shown |

## Decision

The FSRS memory state is the shared model of the learner. Three links and one controlled
comparison use it:

1. **Mistakes become reviews (FR-FSRS-06).**
   - A rule-based grammar finding in chat becomes a learner-owned "Fix the sentence" card
     (`Item.kind = grammar`), at most 5 a day. These don't use up new-word slots.
   - Words missed in speaking or listening become vocabulary cards.
   - Profile switch `mistakes_to_reviews`, on by default; `GET /api/weak-points/`.
   - Only rule findings are used, not LLM suggestions, so a wrong AI fix is never drilled.
2. **Memory-aware chat partner (FR-CHAT-05).**
   - Up to 5 of the learner's weakest words (lowest FSRS retrievability, or due within 2 days)
     are added to the chat prompt as words to reuse.
   - The transcript stores `targets` and `targets_used` per reply, and the app marks them
     ("Practising").
   - `eval/target_words.py` measures how often the model complies, and recall after exposure.
     This is reported as **observational**.
3. **Learner model (FR-DASH-03).** `GET /api/learner-model/` gives an explainable view:
   - a 7-day forgetting forecast (cards due per day);
   - mean expected recall now;
   - the words most at risk;
   - five skills (vocabulary, grammar, listening, speaking, alphabet). Each skill is shown only
     with a minimum n, and the n is shown with it.
4. **Controlled scheduler study (NFR-EVAL-02).**
   - **Assignment:** for learners who ticked the optional retention-study consent item, each new
     vocabulary card is assigned to **FSRS** or a **Leitner baseline**. Leitner uses boxes of
     1, 2, 4, 8 and 16 days: Again goes back to box 1 and is seen again in 10 minutes.
   - **Arm:** a stable SHA-256 hash of (learner, item) chooses the arm. It never changes, does not
     depend on order, and puts about half of each learner's cards in each arm.
   - **Shadow FSRS:** Leitner cards keep an FSRS memory state too. Both arms therefore have
     `retrievability_before` predictions and the same retention definition; only the due date
     differs.
   - **Logging:** `review_logs.scheduler` records the arm.
   - **Switch:** `EVAL_SCHEDULER_SPLIT = 0` (off) until supervisor and ethics approval, then 0.5.
   - **Analysis:** `learning/study.py` (unit-tested) and `eval/fsrs_vs_leitner.py` report:
     - retention per arm with Wilson 95% CIs;
     - the FSRS − Leitner difference with a Newcombe interval;
     - the **paired per-learner difference with an exact sign test** (the main test, because
       reviews cluster by learner);
     - workload (reviews per card);
     - the calibration gap (predicted − observed recall).

## Consequences

- **Performance:** one extra query per chat turn (target words) and per rating (arm check);
  negligible next to the model call.
- **Security:** every new endpoint filters by `request.user.id` (isolation tests per endpoint).
  Learner-owned grammar items are visible only to their owner.
- **Ethics and privacy:**
  - The study changes the schedule a learner gets, so it needs consent (item 7 of the consent
    form) and ethics approval before it is switched on.
  - Learners cannot see which arm a card is in (blinding).
  - Results are aggregates only.
  - The Leitner arm may give worse recall on half of a participant's vocabulary for the length of
    the study. This must be stated in the information sheet.
- **Usability:** learners see why a card exists ("from your chat"), what is about to be forgotten,
  and which words the partner is practising.
- **Cost and maintainability:** no new dependencies; all logic is in pure functions with tests.

## Verification

- `test_FR_FSRS_06_*` (8), `test_FR_CHAT_05_*` (6), `test_FR_DASH_03_*` (6) and
  `test_NFR_EVAL_02_*` (11) cover:
  - the study is off by default;
  - only consenting learners' vocabulary is split, about 50/50 and stable;
  - the Leitner boxes;
  - the shadow FSRS state and the arm being logged;
  - FSRS cards unchanged;
  - the analysis statistics. The Newcombe interval reproduces Newcombe (1998), Table II example (a)
    to 4 decimal places.
- Running `eval/fsrs_vs_leitner.py` refuses to report while the study is off.
- **Success criterion for the study (pre-registered here):** the paired per-learner retention
  difference, with its sign test, is reported together with workload. FSRS is "better" only if
  its retention is not lower **and** its reviews per card are not higher. A null result is
  reported as such.

## References

- Ye, J., Su, J. and Cao, Y. (2022) 'A stochastic shortest path algorithm for optimizing spaced
  repetition scheduling', *KDD '22*.
- Leitner, S. (1972) *So lernt man lernen*. Freiburg: Herder.
- Newcombe, R.G. (1998) 'Interval estimation for the difference between independent proportions',
  *Statistics in Medicine*, 17(8), pp. 873–890.
- Settles, B. and Meeder, B. (2016) 'A trainable spaced repetition model for language learning',
  *ACL 2016* (Duolingo's half-life regression: a learner model driving review choice).
