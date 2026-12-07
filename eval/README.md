# Evaluation

Reproducible scripts that produce the numbers reported in the final report
(Objective 3). Every metric in the Results chapter must be regenerable from a
script in this folder.

| Metric | Requirement | Output |
|---|---|---|
| ASR character error rate (CER) on learner speech | NFR-ACC-01 | `results/asr_cer.csv` (`asr_cer.py`, recordings in `audio/pNN.*`) |
| Voice round-trip latency, per stage and total (p50/p90) | NFR-PERF-01/02 | `results/voice_latency_<kind>.csv` (`voice_latency.py`, from the app's `voice_attempts`) |
| FSRS measured retention vs desired retention, with calibration | NFR-EVAL-01 | `results/fsrs_retention.csv`, `results/fsrs_calibration.csv` (`fsrs_retention.py`) |
| System Usability Scale (SUS) summary | NFR-USAB-01 | `results/sus_summary.csv` (`sus_summary.py`, from `data/sus_responses.csv`) |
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

- `sus_responses.csv`: copy `sus_responses.template.csv`; one row per UAT
  participant with an anonymous code (P01, P02, …) and answers q1–q10 (1–5).
- `cert_similarity_labels.csv`: copy `cert_similarity_labels.template.csv`;
  write learners' (or your own varied) translation answers with the reference,
  and score each 0–5 for meaning **before** looking at the automatic scores.
