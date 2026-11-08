# User Acceptance Testing (UAT) pack

> **Status: DRAFT.** Waiting on the supervisor:
> - whether ethics clearance is needed (requirements Q2);
> - the 7–10 day review window (Q5);
> - the TTS naturalness item (Q7).
>
> Do not recruit participants until these are answered.

UAT evaluates Objective 3: usability (SUS, NFR-USAB-01), perceived usefulness, ASR accuracy on
learner speech (NFR-ACC-01), voice latency on a phone (NFR-PERF-01/02), TTS naturalness
(NFR-ACC-02) and FSRS retention over several days (NFR-EVAL-01). It also validates the Must
requirements with real users (V&V).

| Document | Purpose |
|---|---|
| [information-sheet.md](information-sheet.md) | Given to each participant before consent |
| [consent-form.md](consent-form.md) | Signed (or ticked) before any data is collected |
| [session-script.md](session-script.md) | Facilitator's step-by-step script and checklist; tasks mapped to requirements |
| [questionnaire.md](questionnaire.md) | SUS, TTS naturalness and usefulness items |
| [data-management.md](data-management.md) | What is collected, where it is kept, how it is anonymised and deleted |

## Plan in brief

- **Participants:** 10–15 self-directed learners of Japanese at about N5–N4, aged 18 or over.
  Recruited by invitation (non-probability sample; L-05).
- **Session:** about 45 minutes, one-to-one, in person or by screen share, on an Android phone with
  Expo Go connected to the developer's laptop.
- **Optional follow-up:** 7–10 days of daily flashcard reviews (about 5 minutes a day), for
  NFR-EVAL-01. Only if the supervisor agrees (Q5) and the participant opts in.
- **Outputs:** anonymised aggregates only, produced by these scripts:
  - `eval/sus_summary.py`;
  - `eval/asr_cer.py`;
  - `eval/voice_latency.py`;
  - `eval/fsrs_retention.py`;
  - task-completion summary from `eval/data/uat_tasks.csv`.
