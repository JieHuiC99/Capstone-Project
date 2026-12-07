# English content: sources and licences (FR-CONT-01, ADR-011)

All English content in this folder was **authored for this project** by the developer.
The New General Service List was considered, but it was not used: confirming its licence was
not needed for a list this small.

| File | What | Source |
|---|---|---|
| `vocab.csv` | 185 words: 147 at A1 and 38 at A2 | Everyday words of the kind used at CEFR A1–A2, chosen by the developer. **Meanings are in Malay** because the intended learners are Malaysian. A card or mock test that glossed English in English would test nothing. |
| `sentences.json` | 20 voice-practice sentences (A1), with Malay translations | Authored. |
| `questions.json` | 12 grammar items and 4 translations from Malay (A1) | Authored from A1 grammar points: present simple, a/an, questions and be. |
| `scenarios/en-cafe-order.json` | A café roleplay | Authored, with the same structure as the Japanese café script. |

There are no alphabet lessons, because English uses the Latin alphabet that the app's own
interface is written in.

## Example sentences: `examples.json` (FR-CONT-04)

- **Source:** Tatoeba (https://tatoeba.org), sentences. Written by Tatoeba
  contributors and downloaded 5 Dec 2026 from https://downloads.tatoeba.org/exports/per_language/.
- **Licence:** CC BY 2.0 FR (https://creativecommons.org/licenses/by/2.0/fr/). Attribution: each
  example keeps its Tatoeba sentence id (`id`, and `en_id` for the translation), so
  `https://tatoeba.org/sentences/show/<id>` names the sentence and its author.
- **Processing:** `python manage.py build_examples en` (developer only) keeps one sentence per
  word. The sentence must contain the word and pass the level checker at the word's level
  (except Korean, L-51). Translated, polite and complete sentences are preferred, then the
  shortest. Only the chosen sentences are committed; the downloads stay in the git-ignored
  `backend/data/tatoeba/`. `seed_examples` copies them onto the cards.

## Limitations
- The CEFR levels are the developer's judgement and were not checked against a published
  list.
- The Malay glosses should be checked by a native speaker.
- Speech is scored as word error rate. Pronunciation within a word is not scored.
