# Week 3 (12–18 Oct 2026): Sprint 1 start

Factual record of work, decisions and problems. Sprint 1 (environment,
authentication, app skeleton) starts this week, two weeks later than the CP1
Gantt chart (Figure 4.2) because of a late start; see the re-baselined
schedule.

## Work done (14 Oct)

1. **Inspection before building.** Read the CP1 proposal and the CP2 rubric;
   confirmed the GitHub repository was an empty clone on `main`; audited the
   development toolchain.
2. **Environment.**
   - Moved the repository out of the OneDrive-synced Documents folder to
     `C:\Users\User\dev\Capstone-Project` (before any commits).
   - Replaced Node.js 25.9 with **Node.js 24.20 LTS**.
   - Installed **Python 3.12.13** with uv; virtual environment at
     `%USERPROFILE%\.venvs\capstone-project` (outside the repository).
3. **Repository conventions.** `.gitattributes` (LF line endings), `.gitignore`
   (secrets, university documents, audio, model weights, raw evaluation
   output), README with setup steps, `eval/` folder rules.
4. **Backend skeleton.** Django 5.2.18 LTS + DRF 3.18.3; settings read entirely
   from environment variables; secure DRF defaults; separate test settings
   that refuse to connect to Supabase; pinned dependencies.
5. **Continuous integration.** GitHub Actions on every push and pull request:
   ruff lint and format check, Django system check, pytest against a
   disposable PostgreSQL 17 service, and a commit-message hygiene check.
6. **Mobile skeleton.** Expo SDK 57 (React Native 0.86, TypeScript, Expo
   Router); template demo code removed; public-only `.env.example`.
7. **Documentation.** Draft requirements baseline (FR/NFR, MoSCoW, acceptance
   criteria), traceability matrix, manual test-case table, limitations log,
   revised data model, ADR template, ADR-001 and ADR-002.

## Decisions and reasons

| Decision | Reason | Record |
|---|---|---|
| Repository moved out of OneDrive | Synchronising `node_modules` (≈ 600 packages) causes file-lock (EPERM) errors and uses cloud storage; the move cost nothing while the repo was empty. | — |
| Node.js 24 LTS instead of 25 | Node 25 is an odd-numbered release past end-of-life; Expo supports LTS lines. | — |
| Python 3.12 | Widest compatibility with the planned ML libraries (Whisper runtimes, TTS, spaCy). | — |
| Django 5.2 LTS | Long-term support until April 2028, beyond the project. | — |
| Django scopes every query; RLS is defence in depth | Django connects as the table owner, which bypasses RLS; the publishable key in the app can reach the Supabase Data API, so RLS must still be enabled. | ADR-001 |
| Profiles keyed by the Supabase user UUID | Supabase identifies users by UUID; avoids a duplicate identity. | ADR-001 |
| BIGINT keys; FSRS state in a `cards` table | Django default; due-queue query becomes one indexed lookup; history kept for evaluation. | ADR-002 |
| Tests never use Supabase | Protects real data; CI uses a throwaway PostgreSQL service. | — |
| Roleplay proposed as a Must requirement | The UAT tasks and the misleading-output mitigation in the proposal depend on it. | requirements.md Q1 |

## Problems and how they were resolved

- **Node.js uninstall failed (MSI error 1603)** when run silently. It
  succeeded when run interactively with administrator approval.
- **Expo template contents.** The template included a vendor licence file and
  demo assets; these were removed before the first mobile commit.
- **Generated Django settings contained a hard-coded secret key and
  `DEBUG = True`.** Replaced by environment variables; verified that the
  server refuses to start without `DJANGO_SECRET_KEY`.

## Verification run

| Check | Result |
|---|---|
| `ruff check` / `ruff format --check` (backend) | Passed |
| `python manage.py check` | No issues |
| `pytest` (2 smoke tests, NFR-MAINT-01) | 2 passed |
| `npx tsc --noEmit` (mobile) | No errors |
| `npx expo-doctor` | 21/21 checks passed |
| Reference documents excluded from git (`git check-ignore`) | Confirmed |

## Findings that affect later sprints

- **Hardware:** no NVIDIA GPU (Intel Iris Xe), 7.7 GB RAM. The voice
  round-trip budget may not be reachable locally; the Phase 3 spike will
  measure it (limitation L-01).
- **FSRS retention** needs multi-day review data; a single UAT session is not
  enough (L-06).
- **Proposal inconsistencies to fix in the final report:** cover page semester
  ("January 2024"); roleplay authorship in 3.6.1; XTTS licence in Table 3.2;
  no naturalness (MOS) item in the Appendix B questionnaire; RLS wording in 3.4.

## Next steps

1. Supervisor meeting: agree the requirements baseline and the open questions
   in [requirements.md](../requirements.md).
2. Create the Supabase project; confirm its JWT signing method.
3. Sprint 1 build: Supabase JWT authentication class, `profiles` model,
   `GET/PATCH /api/me/`, `GET /api/health/`, mobile sign-in, onboarding and
   profile screens; tests for NFR-SEC-01 and FR-AUTH-02.
4. M1 exit test on an Android phone (TC-M1-01).
