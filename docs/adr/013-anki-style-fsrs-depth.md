# ADR-013: Anki-style FSRS depth (deck options, card management, card types, import)

- **Status:** Accepted by the developer on 2026-11-13. Supervisor review pending.
- **Date:** 2026-11-13
- **Deciders:** Developer
- **Related requirements:** FR-FSRS-07..13, FR-DASH-04, FR-READ-01, FR-CERT-04, FR-LANG-05

## Context
The developer judged the prototype "too similar to Duolingo". The revision side exposed FSRS
only through Again/Hard/Good/Easy, with one global new-card limit. Serious self-directed
learners, the proposal's target users, expect what Anki offers:
- per-deck options;
- interval previews;
- a calendar;
- a card browser with card info;
- suspend, bury and leeches;
- custom study;
- several card types per word;
- import and export.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| Keep the simple queue | No work | Weak differentiation; FSRS is invisible to the learner |
| **Anki-level controls on the existing py-fsrs scheduler (chosen)** | Uses py-fsrs's own parameters; learners see and steer the memory model | More endpoints and screens |
| Optimise FSRS parameters per learner | Personalised model | py-fsrs's Optimizer needs PyTorch (native code; Smart App Control, ADR-006) |

## Decision
- **`DeckSettings`** per learner and language:
  - new cards per day and reviews per day, counted in the learner's local day;
  - learning and relearning steps;
  - desired retention, falling back to the Profile;
  - maximum interval;
  - leech threshold;
  - new-card order;
  - exam date;
  - extra card types.

  `scheduler_from()` passes these to `fsrs.Scheduler`.
- **Interval preview:** each queue card carries `preview {1..4: due}`, from a *non-fuzzed* copy of
  the same scheduler (`review_card` copies the card). The rating buttons show "10m · 1d · 5d · 2mo".
- **Card management:**
  - new Card fields: `suspended`, `buried_until`, `lapses`, `tags`;
  - actions suspend, unsuspend, bury (until the local next day), unbury and reset;
  - card info shows history, stability, difficulty, recall now and a forgetting curve;
  - leeches: a Review-state card rated Again `leech_threshold` times is suspended and tagged.
- **Custom study:** review ahead, forgotten, cram a tag and extra new cards. Ratings use the normal
  update, so FSRS accounts for early reviews.
- **Card templates:** recognition, reverse, listening and cloze; one note (Item) can have several
  cards, unique on (user, item, template). Mined words (FR-READ-01) always get a cloze card.
- **Import and export:**
  - `.apkg` is read with the standard library (`zipfile` + `sqlite3`): notes' fields split on
    0x1F, HTML stripped;
  - CSV/TSV also accepted;
  - imported notes are introduced at the new-cards-per-day pace;
  - export is CSV.
  - The zstd `.anki21b` format is refused with instructions.
  - The phone picks files with `expo-document-picker` (Expo first-party, approved 13 Nov).
- **Heatmap:** `GET /api/stats/heatmap/` gives up to 400 local days, current and longest streak.

## Consequences
- **Usability:** learners can see why a card is due and act on it. Counts of "cards" now include
  extra templates.
- **Evaluation:** deck options change the schedule, so the FSRS retention analysis (NFR-EVAL-01/02)
  records the scheduler version. Studies should keep options at defaults or report them.
- **Security:** every endpoint filters by `request.user.id`; isolation tests cover each one.
- **Limitations:** no parameter optimisation (needs PyTorch); `.anki21b` and media aren't
  imported; there are no per-sub-deck presets, only one per language.

## Verification
`tests/test_anki.py` (20), `tests/test_mining.py` (11), plus app tests for interval labels,
heatmap shading and rendering.
