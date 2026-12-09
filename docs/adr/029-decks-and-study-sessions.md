# ADR-029: Decks, own flashcards and Anki-style study sessions on the existing FSRS tables

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Developer; requested by the supervisor (7 Dec 2026)
- **Related requirements:** FR-FSRS-14..17; FR-FSRS-01/02/07/13; ADR-002, ADR-013

## Context

The FSRS module (ADR-002, ADR-013) had one review queue per language, built from the course word
list plus words the learner saved, with deck options per language, a browser, custom study, Anki
import and export, and learn-ahead. The supervisor asked for real deck management, as in Anki:
- several named decks;
- own cards with notes, examples and tags;
- a focused study session that counts down;
- a completion screen;
- deck statistics.

The constraints: keep the existing data and scheduling, add no new database or dependency, and
keep user isolation.

## Options considered

1. **A separate flashcard subsystem** (new card and review tables). Duplicates scheduling and
   history, and splits the evaluation data (NFR-EVAL-01).
2. **Decks as a grouping on the existing cards (chosen).**
3. **Tags only, no deck table.** No names, descriptions or per-deck counts, and no clear "delete
   deck".

## Decision

- **Data:**
  - a `decks` table;
  - a nullable `cards.deck_id`; null means the built-in course deck, which the API shows as deck 0;
  - own cards are `items` owned by the learner (`added_by`), so every existing path keeps working: `apply_rating` (one transaction, row lock, idempotent client ids), `review_logs`, learn-ahead, the browser and export.
- **Scheduling:**
  - unchanged: py-fsrs with the language's `DeckSettings` (desired retention, steps, daily new-card and review limits);
  - the session endpoint builds the queue from due reviews (most overdue first), then learning cards, then new cards up to the daily limit (counted from first reviews today, in the learner's local day).
- **API:** `/api/decks/` (list, create), `/api/decks/<id>/` (get, rename, delete with or without cards), `/api/decks/<id>/cards/` (browse, search, filter, add), `/api/deck-cards/<id>/` (edit, move, delete), `/api/decks/<id>/session/`, `/api/decks/<id>/stats/`.
- **App:**
  - Decks page;
  - deck overview (counts, progress ring, 14-day activity);
  - card browser;
  - card editor with a preview;
  - focused study screen (progress header and bar, Show answer, four ratings with interval previews, Space and 1–4 keys on the web);
  - completion screen that tells the three endings apart.
  - The existing Review tab stays as the quick all-in-one queue, with a Decks entry.

## Consequences

- **Good:**
  - one scheduler and one history for every card, so the FSRS evaluation includes own decks;
  - additive migration only;
  - isolation is enforced by the same "filter by caller" rule, with tests.
- **Bad:**
  - deck options are per language, not per deck;
  - course words cannot be rewritten, only moved or tagged;
  - search over JSON content uses `icontains`, which is fine at this scale (hundreds of cards per learner).
- The decks page lists the current course's decks only; switching course switches the deck list.

## Amendment, 9 Dec 2026: one study screen

Review and deck study had grown two separate study screens (the Review tab's flip card, interval
previews, leech notice and keys; the deck screen's progress header and three endings), which had
already drifted apart over offline rating. They are now one component, `components/study-session.tsx`,
fed by a *source*: `dueSource` (everything due, or a custom study session, with the offline cache) or
`deckSource` (a deck's session). The routes `/study` and `/decks/[id]/study` only choose the source.
The Review tab became a deck picker (the course deck and the learner's own decks, due counts, a Study
button each) with "Study all due". FSRS scheduling and the rating endpoint are unchanged. Old links
to `/review?custom=...` are forwarded to `/study`.

