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
