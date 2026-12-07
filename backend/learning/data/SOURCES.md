# Learning content sources (FR-CONT-01)

## `n5_vocab.csv`: JLPT N5 vocabulary

| | |
|---|---|
| Original compiler | Jonathan Waller, JLPT resources at tanos.co.uk (community-compiled; the JLPT has not published official word lists since 2010) |
| Intermediate sources | jamsinclair/open-anki-jlpt-decks, then elzup/jlpt-word-list (`src/n5.csv`), MIT License, © 2020 Jamie Sinclair, © 2020 elzup |
| Retrieved | 30 Oct 2026, from `https://raw.githubusercontent.com/elzup/jlpt-word-list/master/src/n5.csv` |
| Licence | Repository: MIT. Underlying list: Creative Commons Attribution, as published by the original compiler. **To verify** against tanos.co.uk (unreachable on 30 Oct 2026). |
| Changes made | Kept the expression, reading and meaning columns; removed duplicate (expression, reading) pairs; extracted the Genki lesson number from the tags, which sets the order in which new words are introduced. |

Every `items` row stores this source and licence, so provenance survives in
the database (`python manage.py seed_n5`).

## Example sentences: `content/ja/examples.json` (FR-CONT-04)

- **Source:** Tatoeba (https://tatoeba.org), sentences and, where Tatoeba links one, their English translations. Written by Tatoeba
  contributors and downloaded 5 Dec 2026 from https://downloads.tatoeba.org/exports/per_language/.
- **Licence:** CC BY 2.0 FR (https://creativecommons.org/licenses/by/2.0/fr/). Attribution: each
  example keeps its Tatoeba sentence id (`id`, and `en_id` for the translation), so
  `https://tatoeba.org/sentences/show/<id>` names the sentence and its author.
- **Processing:** `python manage.py build_examples ja` (developer only) keeps one sentence per
  word. The sentence must contain the word and pass the level checker at the word's level
  (except Korean, L-51). Translated, polite and complete sentences are preferred, then the
  shortest. Only the chosen sentences are committed; the downloads stay in the git-ignored
  `backend/data/tatoeba/`. `seed_examples` copies them onto the cards.

## JLPT N4 vocabulary: `content/ja/curriculum/N4.json` (FR-CONT-01)

- **Source and licence:** the same as the N4 inventory of the level checker; see
  `content/ja/curriculum/SOURCES.md` (elzup/jlpt-word-list `src/n4.csv`, MIT; data CC BY,
  Jonathan Waller).
- **Processing:** `python manage.py seed_n4` creates one card item per N4 word (first spelling and
  reading; a kana-only word uses its kana as the reading) and skips words already at N5, so a
  learner at N4 gets N4 words. Each item stores this source and licence.
