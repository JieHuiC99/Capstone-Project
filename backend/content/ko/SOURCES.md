# Korean content: sources and licences (FR-CONT-01, ADR-011)

All Korean content in this folder was **authored for this project** by the developer.
No third-party word list was copied, so no external licence applies.

| File | What | Source |
|---|---|---|
| `vocab.csv` | 157 words: 127 at K1 and 30 at K2 | Common beginner words of the kind tested at TOPIK I levels 1–2, chosen and glossed by the developer. Romanization follows the official Revised Romanization of Korean. |
| `alphabet.json`, `lessons.json` | 46 Hangul letters and syllables in 9 lessons | Letter names and sounds follow standard Hangul teaching order. The memory hints are the developer's own. |
| `sentences.json` | 20 voice-practice sentences (K1) | Authored from the vocabulary above. |
| `questions.json` | 12 grammar items and 4 translations (K1) | Authored from TOPIK I grammar points: particles, copula and past tense. |
| `scenarios/ko-cafe-order.json` | A café roleplay | Authored, with the same structure as the Japanese café script. |

## Example sentences: `examples.json` (FR-CONT-04)

- **Source:** Tatoeba (https://tatoeba.org), sentences and, where Tatoeba links one, their English translations. Written by Tatoeba
  contributors and downloaded 5 Dec 2026 from https://downloads.tatoeba.org/exports/per_language/.
- **Licence:** CC BY 2.0 FR (https://creativecommons.org/licenses/by/2.0/fr/). Attribution: each
  example keeps its Tatoeba sentence id (`id`, and `en_id` for the translation), so
  `https://tatoeba.org/sentences/show/<id>` names the sentence and its author.
- **Processing:** `python manage.py build_examples ko` (developer only) keeps one sentence per
  word. The sentence must contain the word and pass the level checker at the word's level
  (except Korean, L-51). Translated, polite and complete sentences are preferred, then the
  shortest. Only the chosen sentences are committed; the downloads stay in the git-ignored
  `backend/data/tatoeba/`. `seed_examples` copies them onto the cards.

## Limitations
- The vocabulary has not been checked against the official TOPIK list, so level labels are
  approximate. Before any claim about levels, it should be checked by a Korean speaker.
- The Korean tokenizer is a heuristic. It splits particles only after nouns in `vocab.csv`.
