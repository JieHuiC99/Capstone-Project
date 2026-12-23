# Evaluation

Scripts and aggregate results for the evaluation (Objective 3). The files in
`results/` hold the **development measurements** quoted in the final report:
speech, dialogue-model and grammar feasibility tests (Sections 4.2.2 and 4.2.6)
and the secrets scan.

The **UAT-period figures** in the report are not in this folder. They come from
counts, times and rates in the live database and from the questionnaire, which
are not published here:

| Figure | Final report |
|---|---|
| Voice response time: median 1.93 s (n = 25) | 4.2.3, Table 4.6 |
| CER on learner speech: mean 0.83, median 0.63 (n = 14) | 4.2.4, Table 4.7 |
| Level control: 43.0% at first, 76.3% after one retry (n = 93) | 4.2.5, Table 4.8 |
| Grammar findings in live use: 44, none from the rules | 4.2.6 |
| Flashcard ratings: 186, all in the learning stage | 4.2.7, Table 4.10 |
| SUS: mean 80.7, SD 15.3 (n = 30) | 4.2.9, Table 4.13 |

`results/level_compliance.csv` is an early run (5 Dec, 2 replies) and is not the
report's figure. Some outputs named below have no file yet, because the script has
not been run for this repository.

| Metric | Requirement | Output |
|---|---|---|
| ASR character error rate (CER) on learner speech | NFR-ACC-01 | `results/asr_cer.csv` (`asr_cer.py`, recordings in `audio/pNN.*`) |
| Voice round-trip latency, per stage and total (p50/p90) | NFR-PERF-01/02 | `results/voice_latency_<kind>.csv` (`voice_latency.py`, from the app's `voice_attempts`) |
| FSRS measured retention vs desired retention, with calibration | NFR-EVAL-01 | `results/fsrs_retention.csv`, `results/fsrs_calibration.csv` (`fsrs_retention.py`) |
| Camera-AR detection latency: upload, decode, detect, total (p50/p90) | NFR-PERF-04 | `results/ar_latency.csv` (`ar_latency.py`, from the app's `ar_frames`; laptop on mains power) |
| Camera-AR detector spike: load, p50/p90 inference, RAM, recall on own photos | ADR-016 | `results/ar_detector_spike.csv` (`vision_spike.mjs`; photos in git-ignored `raw/`) |
| Non-voice API latency (p50/p95) | NFR-PERF-03 | `results/api_latency.csv` (`api_latency.py`, test account only) |
| Free-text answer scoring vs human judgement | FR-CERT-02 | `results/cert_similarity_probe.csv`, `results/cert_similarity.csv` (`cert_similarity.py`) |
| Secrets in history, mobile env and app bundle | NFR-SEC-02 | `results/security_scan.csv` (`security_scan.py --bundle <export dir>`) |
| Grammar feedback detection and false-alarm rate (rules / LLM / hybrid) | FR-CHAT-02 | `results/grammar_detection_<model>.csv` (`grammar_eval.py`) |
| Target-word compliance and recall after exposure (observational) | FR-CHAT-05 | `results/target_words.csv` (`target_words.py`) |
| FSRS vs Leitner retention, paired per learner, workload, calibration gap | NFR-EVAL-02 | `results/fsrs_vs_leitner_arms.csv`, `results/fsrs_vs_leitner_summary.csv` (`fsrs_vs_leitner.py`; only once `EVAL_SCHEDULER_SPLIT` is on, after approval) |
| Level control ablation: out-of-level, not-Japanese, retry and fallback rates (Wilson 95% CI), latency, paired exact McNemar; checker precision/recall vs a human rater; blind A/B preference | NFR-EVAL-03 | `results/level_ablation.csv`, `results/level_ablation_pairs.csv`, `results/level_checker_audit.csv`, `results/level_ab.csv` (`level_ablation.py`; prompts in `data/level_prompts.jsonl` from `training/build_dataset.py`, pilot set `data/level_prompts_pilot.jsonl`) |
| Level compliance of live AI replies: ok / retried / fallback / reported / off per language and level, model in-level at first try (Wilson 95% CI), share shown in level (see docs/level-control.md) | FR-CHAT-07 | `results/level_compliance.csv` (`level_compliance.py`, from the stored conversation verdicts; counts only) |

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

## Data files that only the developer fills in (`data/`)

- `cert_similarity_labels.csv`: copy `cert_similarity_labels.template.csv`;
  write learners' (or your own varied) translation answers with the reference,
  and score each 0–5 for meaning **before** looking at the automatic scores.
