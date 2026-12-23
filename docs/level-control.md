# How Lotl keeps the AI at the learner's certificate level

The question: *how do we know the AI follows each language's certificate and its levels?*

**Short answer.** The AI model has **not** been trained on any certificate. Lotl does not
trust the model to stay at the level. It **checks every reply word by word** against the
published list for the learner's level. If a reply is above the level, Lotl asks for a new
one. If the reply is still above the level, Lotl shows a line written in advance at that
level. Every AI reply is stored with the checker's verdict, so the claim can be counted
(see "Evidence" below). This is FR-CHAT-06/07 and ADR-019.

## 1. What happens to each AI reply

1. **Prompt.** The model is told the level, for example "answer in very simple N5
   Japanese, one or two short sentences" (`chat_prompt(level)` in
   `backend/core/languages/<code>.py`). A prompt is a request, not a guarantee. Small models
   often ignore it, which is why step 2 exists.
2. **Language filter (L-14).** A reply that is not in the course language is rejected.
3. **Level check** (`backend/dialogue/level.py`). The reply is split into words with the
   language's analyser. For Japanese, words are matched by dictionary form, so 食べました
   counts as 食べる. Each word is looked up in the curriculum for the learner's level and
   the levels below it. Grammar points above the level are detected by hand-written rules.
   Always allowed: names, numbers, a short list of interjections, words the learner used in
   this conversation, and the scenario's own vocabulary.
4. **Retry.** If any word is above the level, the model is asked again, with a note naming
   the words to avoid. Up to `LEVEL_MAX_RETRIES` retries: 2 by default, 1 on the hosted
   demo to stay inside the free Groq limits.
5. **Fallback.** If the reply is still above the level, Lotl replaces it with an authored
   line at the level (`LEVEL_ON_FAIL=fallback`). The learner never sees the above-level
   reply.
6. **Record.** The message is saved with `level`, `level_check` (the verdict),
   `out_of_level` (which words, at which level) and `level_retries`.

| Verdict | Meaning |
| --- | --- |
| `ok` | In level at the first attempt |
| `retried` | In level after one or more retries |
| `fallback` | Still above the level, so an authored line was shown instead |
| `glossed` | Still above the level, kept with glosses (only if `LEVEL_ON_FAIL=gloss`) |
| `reported` | Checked and stored, but not changed (English, report mode) |
| `off` | Not checked (Korean, or the check switched off) |

## 2. Which certificate list each language uses

| Course | Certificate and levels | Word list (source, licence) | Grammar | Mode |
| --- | --- | --- | --- | --- |
| Japanese | JLPT N5, N4 | Waller's JLPT lists via elzup/jlpt-word-list (N5 718 words, N4 668) | 52 hand-written detection rules; levels follow the Wikibooks JLPT grammar lists | **enforce** |
| Chinese | HSK 3.0 levels 1, 2 | drkameleon/complete-hsk-vocabulary (H1 294, H2 197) | Leveled function words only | **enforce** |
| English | CEFR A1, A2 | CEFR-J Wordlist 1.5 (A1 1,164, A2 1,411) | Rule-based word forms | **report** (checked, not changed) |
| Korean | TOPIK I (K1, K2) | none: no openly licensed TOPIK list exists | none | **off** (L-51) |

The lists are stored in `backend/content/<code>/curriculum/` with their sources in each
`SOURCES.md`. No official JLPT word list has been published since 2010, so all JLPT lists
are approximations. This is a limitation of every JLPT tool, not only Lotl.

## 3. What this does *not* prove (stated honestly)

- **The model was not fine-tuned.** A LoRA training pipeline exists for a JLPT-tuned
  model (FR-CHAT-08: `training/`, `jlpt_lora.ipynb`), but it has not been run. The laptop
  has no NVIDIA GPU. Level control comes from the checker, not from training.
- **The checker can be wrong (L-51).** Japanese grammar covers 52 listed points. A kana
  homophone of a known word passes. Chinese grammar is checked only through function
  words. A word missing from the list counts as out of level, even when a teacher would
  accept it.
- **The checker scores itself (L-53).** The in-level rate is measured by the same checker
  that enforces it. The independent check is a human audit in NFR-EVAL-03
  (`eval/level_ablation.py audit`). A rater marks above-level words without seeing the
  verdict, which gives the checker's precision and recall.
- **Korean is not controlled.** Only the prompt asks for simple Korean.
- **English is only measured.** English replies are shown even when they are above the
  level.

## 4. Evidence

| Evidence | How to produce it | What it shows |
| --- | --- | --- |
| Unit tests | `pytest -k "FR_CHAT_06 or FR_CHAT_07"` | Above-level words are caught, a retry happens, the fallback is used, the verdict is stored |
| Live compliance | `python eval/level_compliance.py` → `eval/results/level_compliance.csv` | For each language and level: how many real replies were in level at the first attempt (with a 95% Wilson interval), and how many were retried, replaced or shown in level |
| Ablation | `python eval/level_ablation.py run ...` (Japanese, needs Ollama) | Model alone vs. model with checker on ≥ 100 held-out prompts per level |
| Human audit | `eval/level_ablation.py audit` / `audit-score` | Checker precision and recall against a human rater |

`level_compliance.py` reads only verdicts and counts from the database, never message
text. Every stored reply names its model. The CSV in the repository is from 5 Dec 2026, when the
database held only 2 checked replies, both Japanese N5 and both replaced by the fallback.

The UAT ran on the hosted app, with the Groq model and one retry. In that period 93 replies to
13 accounts were checked in enforce mode (final report, Table 4.8):

| Level | n | Passed at first | Passed after retry | Replaced: level | Replaced: script |
| --- | --- | --- | --- | --- | --- |
| JLPT N5 | 25 | 15 | 5 | 2 | 3 |
| JLPT N4 | 7 | 3 | 0 | 3 | 1 |
| HSK 1 | 8 | 5 | 3 | 0 | 0 |
| HSK 2 | 53 | 17 | 23 | 13 | 0 |
| **Total** | **93** | **40** | **31** | **18** | **4** |

So 43.0% (95% CI 33.4–53.2) passed at the first attempt and 76.3% (66.8–83.8) after one retry.

**Two numbers to quote:**

- `model_in_level_first_try`: how often the model alone wrote at the level.
- `shown_in_level`: how often the learner saw a reply at the level.

The gap between them is what the checker adds.
