# HSK curriculum: sources and licences (FR-CHAT-06, ADR-019)

**Version: HSK 3.0, 2026 exam syllabus.** Chinese Testing International moved HSK 1–6 to the
HSK 3.0 syllabus from the sitting on 13 Dec 2026. The last HSK 2.0 sitting was 7 Nov 2026
(reported by several study guides; not yet checked on chinesetest.cn). Learners after the
UAT therefore sit HSK 3.0.

| File | What | Source | Licence |
|---|---|---|---|
| `H1.json` | 294 HSK 3.0 level-1 words with pinyin | `drkameleon/complete-hsk-vocabulary`, `complete.json`, levels `newest-1` (source id `complete-hsk-vocabulary`), retrieved 2026-11-23 from https://github.com/drkameleon/complete-hsk-vocabulary | MIT (© 2026 Yanis Zafirópulos) |
| `H2.json` | 197 new level-2 words (level `newest-2`); with H1 that makes 491 words | as above | MIT |
| `beyond.json` | 9,566 words of levels 3 to 7–9 (`newest-3` … `newest-7`), used to report the level of an out-of-level word | as above | MIT |
| `rules.json`, `scenarios.json` | Level order, allow-list, retry note, fallback lines, situational words | written for this project | same licence as the repository |

## Notes
- The repository describes its HSK 3.0 lists as transcriptions of the official standard. The
  `newest-*` levels were added in March 2026 "matching 2026 syllabus" (merged pull request
  #24). They have not been checked line by line against the official syllabus.
- **Meanings are not copied.** In the source they come from CC-CEDICT (CC BY-SA), which this
  project does not redistribute. So Chinese out-of-level words are reported with their level
  and pinyin only, without a gloss.
- Grammar is mostly carried by function words, and the list levels them (比, 着, 过 at H2;
  把, 被 at H3), so the word check covers it. There are no extra grammar patterns yet.
- The app's own `vocab.csv` (176 words, written by the developer) is a separate flashcard list
  and is not changed. Its H1/H2 labels follow the older lists (L-28).

Rebuild with `python -I scripts/build_curriculum.py --hsk complete.json --retrieved YYYY-MM-DD`.
