# JLPT curriculum: sources and licences (FR-CHAT-06, ADR-019)

The JLPT has published no official word or grammar lists since 2010 (L-02). The inventory
below comes from community lists whose licences allow reuse. It approximates the exam; it
does not reproduce it.

| File | What | Source | Licence |
|---|---|---|---|
| `N5.json` | Points at `learning/data/n5_vocab.csv` (718 rows), the existing flashcard list, so the two never disagree | see `learning/data/SOURCES.md` (source id `elzup-jlpt-word-list`) | MIT; data CC BY (Jonathan Waller) |
| `N4.json` | 668 N4 words with readings and English meanings | `elzup/jlpt-word-list`, `src/n4.csv` (source id `elzup-jlpt-word-list`), retrieved 2026-11-23 from https://github.com/elzup/jlpt-word-list | Repository MIT (© 2020 Jamie Sinclair, © 2020 elzup). The words come from Jonathan Waller's tanos.co.uk lists, published as CC BY. tanos.co.uk was unreachable on 30 Oct and 23 Nov 2026, so that licence is taken from the repository and from mirrors (to verify) |
| `beyond.json` | 6,586 N3–N1 words, used to report the level of an out-of-level word and to gloss it | the same repository, `src/n3.csv` … `src/n1.csv` | as above |
| `rules.json` | Level order, grammar detection rules, allow-list, retry note and authored fallback lines | written for this project | same licence as the repository |
| `scenarios.json` | Situational words each roleplay scenario may use above its level | written for this project | same licence as the repository |

## Grammar points
The detection rules in `rules.json` were written for this project. Each point's level follows
the grammar lists of the Wikibooks *JLPT Guide* (pages "JLPT N5 Grammar", "JLPT N4 Grammar"
and "JLPT N3 Grammar", read 2026-11-23, CC BY-SA 4.0). Only point names and levels were used.
No explanations or examples were copied. Where Wikibooks and the N4 word list disagree
(〜始める, 〜ばかり and 〜によると are N3 in Wikibooks but are listed as N4 words), the word
list wins, so that the word check and the grammar check agree.

## Changes made by `scripts/build_curriculum.py`
- Split alternatives (`いい; よい`), removed list markers (`～`, `(する)`, `(かん)`) and kept
  expression, reading and meaning only.
- The N5 file is a pointer, not a copy.

Rebuild after a source update with:
`python -I scripts/build_curriculum.py --elzup DIR --retrieved YYYY-MM-DD`.

## Known gaps (see docs/limitations.md)
- The community list files some first-lesson set phrases at higher levels (こんにちは at N3).
  These phrases are on the allow-list in `rules.json`, which names each one.
- Many everyday loanwords (コンビニ, アイス) are in no list. A scenario declares them in
  `scenarios.json` when it needs them.
- Words are matched by dictionary form or reading. A homophone written in kana therefore
  counts as known.
