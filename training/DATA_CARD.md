# Data card: JLPT level-filtered dialogue (FR-CHAT-08, ADR-019)

**Status (23 Nov 2026):** the pipeline is built and tested. **No data has been generated
yet.** The counts below are filled in from `training/data/stats.json` and
`training/runs/run_info.json` after the developer runs the notebook. Until then they read
"pending".

## Purpose
This data fine-tunes Qwen2.5-1.5B-Instruct (LoRA) so that its chat replies stay within JLPT
N5, or N5 + N4. The tuned model is `lotl-jlpt` (FR-CHAT-08). The runtime level checker
(FR-CHAT-07) still guards every reply. Training is meant to reduce how often it has to retry
or fall back (L-52). The data is not used for any other purpose.

## Composition
| Part | What | Target size | Actual |
|---|---|---|---|
| Chat, N5 | Learner line → partner reply, in short conversations, system prompt = the app's N5 chat prompt + `<level=N5>` | ≈ 2,000 replies | pending |
| Chat, N4 | The same at N4 (N5 + N4 words), tag `<level=N4>` | ≈ 2,000 replies | pending |
| Grammar check | Learner sentence → the ADR-004 JSON check, with the app's grammar system prompt; 15% of the chat examples per level | ≈ 2 × 300 | pending |
| Evaluation prompts | Learner lines with their clean history from the 6 held-out topics, in `eval/data/level_prompts.jsonl` (NFR-EVAL-03) | ≥ 100 per level | pending |

**Topics** (`training/topics.json`): 40 everyday topics. They are split by hand **by topic**:
28 for training, 6 for validation and 6 for the held-out test (birthday, animals, clothes,
festival, phone, souvenirs). No test-topic conversation is used for training or validation.

## How it was made
1. **Generation** (notebook Part A, a free T4 GPU, one-off):
   - The teacher is `Qwen/Qwen2.5-14B-Instruct-AWQ` (Apache-2.0), revision `5395358`, run with
     vLLM 0.33.0 at temperature 0.8, top-p 0.9, seed 2026.
   - There are 1,600 conversation jobs: 40 topics × 2 levels × 20, with 6 exchanges each,
     and 8 rotating partner personas.
   - There are 68 grammar jobs of 10 sentences each (no test topics).
   - The teacher sees the level's full word list (N5 709 words; N4 adds 661), from
     `training/data/jlpt_words.json`.
   - The prompts ask for about one learner line in five to contain a small mistake, which the
     partner does not correct, as in the app.
2. **Filtering** (`training/build_dataset.py`, on the laptop, using the app's own code):
   - Language filter (L-14).
   - At most 60 characters and 2 sentences.
   - **Level checker** (FR-CHAT-07), with the learner's own words allowed exactly as at run
     time.
   - Each conversation is cut at every rejected partner line, and each clean run becomes one
     example.
   - The same partner line is kept at most 3 times.
   - A grammar item is kept only if every span is in its sentence and every fix changes it
     (`parse_llm_findings`).
3. **Human review:**
   - The developer reviewed 50 random training replies (25 per level) for naturalness, level
     and correctness (`training/review/review_sample.csv`).
   - Rejected examples are removed. A reject rate above 10% means tightening the prompt and
     regenerating.
   - Result: pending.

## Licence and provenance
- The generated text comes from an Apache-2.0 model. The project releases the dataset under
  the repository's licence.
- The word lists come from the curriculum (`backend/content/ja/curriculum/SOURCES.md`): MIT
  repository, data CC BY.
- The prompts, topics and filter were written for this project.
- **No participant data:** no learner text, recording or response is used or included.

## Known limitations and biases
- **Circularity (L-53):** the checker that filters this data also scores the tuned model.
  Words the checker wrongly accepts are taught to the model. NFR-EVAL-03 therefore measures
  the checker against human labels.
- The teacher's Japanese is good but not native-checked. Only 50 lines are reviewed, by the
  developer, who is not a native speaker.
- Generated learner lines are cleaner and more uniform than real beginner text. Mistakes are
  the teacher's idea of beginner errors.
- The grammar-check labels are the teacher's own judgement, kept only when they are
  verifiable against the text. They are mixed in so the model does not forget the JSON task;
  they are not a gold standard. `eval/grammar_eval.py` is rerun with the tuned model in
  Phase 3.
- Topics are everyday and polite (です/ます). Casual speech, keigo and regional speech are out
  of scope.

## Files
| File | In git | Notes |
|---|---|---|
| `training/topics.json`, `lotl_training.py`, `build_dataset.py`, `jlpt_lora.ipynb`, `Modelfile` | yes | pipeline |
| `training/data/jlpt_words.json` | yes | made by `build_dataset.py words` |
| `training/data/raw/raw.jsonl` | **no** (ignored) | teacher output, several MB |
| `training/data/train.jsonl`, `val.jsonl`, `stats.json`, `training/review/review_sample.csv` | yes | synthetic, small |
| `eval/data/level_prompts.jsonl` | yes | held-out prompts |
| `lotl-jlpt-q4_k_m.gguf`, `lotl-jlpt-lora.zip` | **no** | in `%USERPROFILE%\.cache\lotl\models` |
| `training/runs/run_info.json`, `versions.txt` | yes | the training record (loss, versions, GPU, SHA-256 of the GGUF) |
