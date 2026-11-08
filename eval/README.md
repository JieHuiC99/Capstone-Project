# Evaluation

Reproducible scripts that produce the numbers reported in the final report
(Objective 3). Every metric in the Results chapter must be regenerable from a
script in this folder.

| Metric | Requirement | Output |
|---|---|---|
| ASR character error rate (CER) on learner speech | NFR-ACC-01 | `results/asr_cer.csv` (`asr_cer.py`, recordings in `audio/pNN.*`) |
| Voice round-trip latency, per stage and total (p50/p90) | NFR-PERF-01/02 | `results/voice_latency_<kind>.csv` (`voice_latency.py`, from the app's `voice_attempts`) |
| FSRS measured retention vs desired retention | NFR-EVAL-01 | `results/*.csv` |
| System Usability Scale (SUS) summary | NFR-USAB-01 | `results/*.csv` |
| Grammar feedback detection and false-alarm rate (rules / LLM / hybrid) | FR-CHAT-02 | `results/grammar_detection_<model>.csv` (`grammar_eval.py`) |

## Rules

- Scripts write **aggregate** CSVs to `results/`. Raw outputs go to `results/raw/`
  and audio to `audio/`; both are git-ignored.
- **No participant data is ever committed.** Recordings, transcripts and
  questionnaire responses that identify a participant stay outside the repo;
  only anonymised aggregates may be committed.
- Each CSV records the model name/version, hardware (CPU/GPU) and date, so a
  result can be traced to the configuration that produced it.

## Grammar feedback sets (`data/`)

- `grammar_dev.csv`: the 10 spike sentences. The rule categories were written
  from them, so results on this set are **development figures, not a test**.
- `grammar_heldout.csv`: the developer writes N5/N4 learner errors and their
  corrections **without consulting the rule list**, and verifies each one.
  Only this set gives a fair detection rate for FR-CHAT-02.

## Recordings for ASR accuracy (`audio/`, git-ignored)

Record each practice sentence (`backend/voice/data/practice_sentences.json`) as
`audio/p01.m4a` … `audio/p20.m4a` (WAV, MP3 and FLAC also work); p01–p05 are
the reference sentences s1–s5. To report CER by proficiency, put each
speaker group in a subfolder, e.g. `audio/developer/p01.m4a`.
