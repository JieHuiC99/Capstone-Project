# ADR-014: Bring-your-own official past papers, and an exam-date planner

- **Status:** Accepted by the developer on 2026-11-13. Supervisor review pending (copyright
  approach, Q15).
- **Date:** 2026-11-13
- **Deciders:** Developer
- **Related requirements:** FR-CERT-03, FR-CERT-04

## Context
Practising on real past papers was the original goal of the application. Official papers and
sample tests are copyrighted by the exam bodies:
- JLPT by the Japan Foundation and JEES;
- TOPIK by NIIED;
- HSK by the Center for Language Education and Cooperation;
- A2 Key by Cambridge.

The developer has no licence to redistribute them, and some are no longer published at all.
TOPIK reportedly stopped official publication after its 64th test.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| Ship scanned past papers | Most convenient | Copyright infringement; not allowed |
| Author look-alike papers | Self-contained | Large authoring effort; not "real" papers |
| **Bring your own paper (chosen)** | Learners use the genuine paper from the official site; nothing copyrighted is stored | The learner must download the paper and type the answer key |

## Decision
- **`content/<code>/exams.json`** holds only the official *structure*:
  - sections, minutes and question counts;
  - score groups and pass rules;
  - a link to the official download or sample page;
  - the date it was checked.

  The figures were checked on 13 Nov 2026:
  - **JLPT** (jlpt.jp):
    - N5 sections 20/40/30 minutes, N4 25/55/35;
    - pass marks 80 and 90 out of 180, with section minimums 38/120 and 19/60.
  - **HSK 1 and 2** (chinesetest.cn): 20+20 and 35+25 questions, pass 120/200.
  - **TOPIK I:** listening 40 minutes with 30 questions, reading 60 minutes with 40 questions,
    100 points each; level 1 at 80, level 2 at 140.
  - **A2 Key:** 30 reading and 25 listening questions; percentages only, because Cambridge
    publishes no raw-score pass mark.
- **`PaperAttempt`** stores the learner's own label for the paper, their option numbers, the key
  they typed, the time per section and the marked result. **No question text.**
- **Marking:**
  - correct answers per section;
  - an estimated score per group (raw share × group maximum), labelled as an estimate because
    the scaled conversions aren't published;
  - pass or fail including section minimums (JLPT), or the level reached (TOPIK).
- **Wrong answers:** a learner's note on a wrong answer becomes a review card.
- **Planner** (`learning/planner.py`): from the deck's exam date, it works out:
  - coverage on exam day;
  - recall if the learner keeps reviewing (≈ desired retention);
  - recall if they stop today (FSRS retrievability at the exam date);
  - predicted words known (coverage × retention);
  - the new cards per day needed;
  - a 14-day workload.

  The formulas are documented in the module.

## Consequences
- **Legal and ethics:** no copyrighted exam content is stored or distributed; the app links to
  the official sources.
- **Accuracy:** scores are estimates (equal question weights; scaled scores not published). The
  planner is a heuristic. Both are labelled as such in the app and in the limitations.
- **Effort:** the learner downloads the paper and types the key, which is acceptable for a
  self-directed learner.

## Verification
`tests/test_papers_and_plan.py` (14): the figures match the official guidelines, section minimums
are applied, keys parse, isolation holds, no question text is stored, and the planner formulas
are correct.
