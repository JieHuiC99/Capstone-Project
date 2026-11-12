# Mandarin content: sources and licences (FR-CONT-01, ADR-011)

All Mandarin content in this folder was **authored for this project** by the developer.
No third-party word list was copied.

| File | What | Source |
|---|---|---|
| `vocab.csv` | 176 words (140 at H1, 36 at H2), with pinyin and the measure word for counted nouns | Common beginner words of the kind tested at HSK 1–2, chosen and glossed by the developer. Pinyin uses tone marks. |
| `alphabet.json`, `lessons.json` | 41 pinyin units in 10 lessons: the four tones plus the neutral tone, the 21 initials, and simple, paired and nasal finals | Standard pinyin teaching order. Each unit is spoken as a common character (b → 玻 bō). The hints are the developer's own. |
| `sentences.json` | 20 voice-practice sentences (H1) | Authored from the vocabulary above. |
| `questions.json` | 12 grammar items and 4 translations (H1) | Authored from HSK 1 grammar points. |
| `scenarios/zh-cafe-order.json` | A café roleplay | Authored, with the same structure as the Japanese café script. |

## Libraries
- `jieba` 0.42 (MIT) segments words.
- `pypinyin` 0.55 (MIT) gives readings and the scoring units.

Both are pure Python (ADR-006), and `manage.py sac_check` stays clean.

## Limitations
- The vocabulary has not been checked against the official HSK list, so level labels are
  approximate.
- Speech is scored without tones: a wrong tone counts as right. Homophones that recognition
  confuses (他/她) also count as right.
