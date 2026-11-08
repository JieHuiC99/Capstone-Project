# UAT data management plan (DRAFT)

Supports NFR-PRIV-01 and the "no participant data in the repository" rule. It reflects Malaysia's
PDPA principles (consent, purpose limitation, retention and security), and states exactly what the
built system does.

## What is collected, where, and for how long

| Data | Where it lives | Identifiable? | Retention | How it is removed |
|---|---|---|---|---|
| Consent forms | Paper or offline file held by the developer | Yes (name) | Until the project is marked | Shredded or deleted |
| Supabase Auth account (email, password hash) | Supabase Auth (Seoul region) | Yes (email) | Until the end of the study | "Delete account" in the app, or the developer deletes it in the Supabase dashboard |
| App data: profile, cards, review logs, conversations, mock tests, voice attempt text and timings | Supabase Postgres via Django, scoped by user id | Pseudonymous (user id) | Until the end of the study | Account deletion cascades all rows (FR-PRIV-01, tested) |
| Uploaded voice recordings | Laptop RAM only | — | **Not stored** (`audio_retained = false`) | — |
| Synthesised reply audio | Laptop disk, outside the repo (`VOICE_MEDIA_ROOT`) | No | 24 h | `purge_voice_audio`; voice-data deletion |
| Task notes and questionnaires | `eval/data/uat_tasks.csv`, `eval/data/sus_responses.csv` (local, **git-ignored**) | Coded (P01…) | Until the project is marked | File deletion |
| Results in the report | `eval/results/*.csv` (committed) | **No: aggregates only** | Permanent | — |

## Rules

1. Use a participant code (P01…) everywhere in study files. The only link between code and name is
   the consent form, kept offline.
2. Never commit raw participant files. `eval/data/sus_responses.csv` and `eval/data/uat_tasks.csv`
   are git-ignored; only `*.template.csv` files are in the repository.
3. Don't quote free-text comments that could identify someone. Report themes instead.
4. All AI processing stays on the developer's laptop; no third-party AI service receives participant
   data (ADR-003).
5. At the end of the study:
   - delete the participants' Supabase accounts (cascades all app data);
   - run `purge_voice_audio`;
   - delete the local raw CSVs after the aggregates are produced.
6. Withdrawal during the study: delete the participant's account and remove their rows from the local
   CSVs. Once aggregates are published they can't be traced back to individuals, so they can't be
   withdrawn.
