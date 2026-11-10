# Multimodal Conversational AI for Language Learning

**A Multimodal Conversational AI Approach for Language Learning with Voice Practice and FSRS-Based Revision**

A cross-platform mobile app for self-directed learners preparing for a language
certification. It combines open-ended conversation with an AI tutor, spoken
practice with automatic feedback, and flashcard revision scheduled by the Free
Spaced Repetition Scheduler (FSRS). The prototype is demonstrated with Japanese
JLPT N5–N4 content; the architecture is language-agnostic.

Final-year capstone project (BSc Computer Science). Private academic repository.

## Modules

| # | Module | Core / reducible | Status |
|---|---|---|---|
| 1 | Authentication and profile (Supabase Auth) | Core | In progress (Sprint 1) |
| 2 | AI chatbot and voice assistant (Whisper ASR → dialogue model → TTS) | **Protected core** | Planned |
| 3 | FSRS flashcards and revision (py-fsrs) | **Protected core** | Planned |
| 4 | Roleplay scenarios (human-authored, finite-state) | Core | Planned |
| 5 | Certification preparation (N5/N4 mock questions) | Reducible | Planned |
| 6 | Progress dashboard | Reducible | Planned |

Requirement IDs, priorities and acceptance criteria are in
[docs/requirements.md](docs/requirements.md).

## Architecture

Three tiers: a **React Native (Expo, TypeScript)** client, a **Django REST
Framework** API, and **Supabase** (hosted PostgreSQL + Auth). The mobile app
uses Supabase only to sign in; every data request goes through Django, which
verifies the Supabase JWT and scopes each query to the signed-in user. AI
models (ASR, dialogue, TTS) sit behind the same API. See
[docs/adr/](docs/adr/) for the reasoning behind each decision.

## Repository layout

```
backend/   Django + DRF API (Python 3.12)
mobile/    Expo app (TypeScript)
eval/      Reproducible evaluation scripts; aggregate results in eval/results/
docs/      Requirements, traceability, test cases, data model, ADRs, sprint notes
```

## Prerequisites (Windows)

- **Python 3.12** via [uv](https://docs.astral.sh/uv/)
- **Node.js 24 LTS** and npm
- **Expo Go** on an Android phone, on the same Wi-Fi network as the laptop
- A Supabase project (URL and keys go in `.env` files, never in git)
- **[Ollama](https://ollama.com/)** for the conversation partner (runs locally on
  the CPU; see ADR-003), with the model pulled once: `ollama pull qwen2.5:1.5b`

> The Python virtual environment lives **outside** the repository, at
> `%USERPROFILE%\.venvs\capstone-project`, so that environment files are never
> synced or committed.

## Backend setup

Windows Smart App Control can block unsigned native code, so the core API runs on the **signed
python.org interpreter** with pure-Python packages only (ADR-006):

```powershell
winget install -e --id Python.Python.3.12 --scope user
& "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe" -m venv $env:USERPROFILE\.venvs\capstone-core
$py = "$env:USERPROFILE\.venvs\capstone-core\Scripts\python.exe"

cd backend
& $py -m pip install --no-binary charset-normalizer -r requirements-dev.txt
& $py manage.py sac_check          # every native module must show a valid signature
Copy-Item .env.example .env      # then fill in the values
& $py manage.py check
& $py manage.py runserver 0.0.0.0:8000
```

Speech input (Whisper) and server speech (Piper) are optional and off by default
(`VOICE_ASR_ENABLED`, `VOICE_SERVER_TTS_ENABLED`); see "Voice" below.

Run the checks that CI runs:

```powershell
cd backend
ruff check .
ruff format --check .
pytest
```

Tests never connect to Supabase: they use `TEST_DATABASE_URL` (PostgreSQL in
CI, SQLite locally by default).

### Voice (optional dependencies, ADR-005)

Speech recognition (Whisper base), speech synthesis (Piper) and audio decoding
(a bundled FFmpeg) are installed only on the machine that serves voice; CI and
the tests run without them.

```powershell
cd backend
uv pip install -r requirements-voice.txt --python $env:USERPROFILE\.venvs\capstone-project\Scripts\python.exe --extra-index-url https://download.pytorch.org/whl/cpu --index-strategy unsafe-best-match
python manage.py seed_practice_sentences
python manage.py voice_check        # downloads the models once, then speaks and recognises a sentence
```

`runserver` loads the voice models in the background at start-up (about 30 s).
Reply audio is stored outside the repository (`VOICE_MEDIA_ROOT`) and deleted
after 24 hours; run `python manage.py purge_voice_audio` daily or before a
session. With all models loaded the laptop's 7.7 GB RAM is nearly full: close
browsers during demos.

## Mobile setup

```powershell
cd mobile
npm install
Copy-Item .env.example .env      # Supabase URL, publishable key, API base URL
npx expo start
```

Scan the QR code with Expo Go. `EXPO_PUBLIC_API_BASE_URL` must point to the
laptop's LAN IP (for example `http://192.168.1.20:8000`), not `localhost`.

## Supabase project setup (one-time)

1. Create a free project (region: Southeast Asia / Singapore). Store the
   database password in a password manager.
2. **Authentication → Sign In / Providers → Email:** turn **Confirm email**
   off for development (the built-in email service sends only to project
   team members, about 2 emails per hour).
3. **Authentication → Emails → Reset password:** add `Your code: {{ .Token }}`
   to the template. The app resets passwords with this code, not a link.
4. **Integrations → Data API:** turn **Enable Data API** off. The app never
   uses it; all data goes through Django (see ADR-001).
5. **Settings → JWT Keys:** note whether tokens are signed with an asymmetric
   key (ECC/RSA) or the legacy secret. Only the legacy case needs
   `SUPABASE_JWT_SECRET` in `backend/.env`.
6. Fill in `backend/.env` (session-pooler `DATABASE_URL`, `SUPABASE_URL`) and
   `mobile/.env` (URL, publishable key, API base URL).

## Google sign-in (optional, FR-AUTH-04)

1. Google Cloud Console → APIs & Services → Credentials → **Create credentials →
   OAuth client ID** → type **Web application**. Under *Authorized redirect
   URIs* add `https://<project-ref>.supabase.co/auth/v1/callback`. (First set up
   the OAuth consent screen as *External*, in testing mode, and add your own
   Google account as a test user.)
2. Supabase → Authentication → Sign In / Providers → **Google**: enable it and
   paste the client ID and client secret. Never put these in the repository.
3. Supabase → Authentication → URL Configuration → **Redirect URLs**: add
   `exp://**` (Expo Go during development) and `languagecoach://**` (a
   standalone build).

## Run on an Android phone

1. Find the laptop's Wi-Fi IPv4 address with `ipconfig`, and make sure the
   Wi-Fi network profile is **Private**.
2. Allow the API port through Windows Firewall (admin PowerShell, once):
   ```powershell
   New-NetFirewallRule -DisplayName "Capstone Django dev (8000)" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -Profile Private
   ```
3. Add the IP to `DJANGO_ALLOWED_HOSTS` in `backend/.env`, and set
   `EXPO_PUBLIC_API_BASE_URL=http://<IP>:8000` in `mobile/.env`.
4. Create the tables on Supabase and verify the database hardening:
   ```powershell
   cd backend
   python manage.py migrate
   python manage.py check_rls
   python manage.py seed_n5          # N5 vocabulary (idempotent)
   python manage.py seed_scenarios   # roleplay scripts (idempotent)
   python manage.py seed_practice_sentences  # speaking-practice sentences (idempotent)
   python manage.py dialogue_check   # Ollama reachable? prints a reply and latency
   python manage.py runserver 0.0.0.0:8000
   ```
5. On the phone's browser, open `http://<IP>:8000/api/health/`; expect
   `{"status": "ok", "database": "ok"}`.
6. `cd mobile`, `npx expo start`, and scan the QR code with Expo Go. If the
   network blocks device-to-device traffic (common on campus Wi-Fi), connect
   both devices to a phone hotspot instead.

## Documentation

| Document | Purpose |
|---|---|
| [docs/requirements.md](docs/requirements.md) | Numbered FR/NFR with MoSCoW priority and acceptance criteria |
| [docs/traceability.md](docs/traceability.md) | Requirement → module → tests → status → evidence |
| [docs/test-cases.md](docs/test-cases.md) | Manual test-case table |
| [docs/data-model.md](docs/data-model.md) | Entity-relationship model and changes from the original design |
| [docs/adr/](docs/adr/) | Architecture decision records |
| [docs/limitations.md](docs/limitations.md) | Running log of known limitations |
| [docs/sprint-notes/](docs/sprint-notes/) | Dated weekly record of work and decisions |

## Data protection

Voice recordings, transcripts and questionnaire responses from study
participants are **never** stored in this repository. Only anonymised,
aggregate results are committed (see [eval/README.md](eval/README.md)).
Secrets live only in local `.env` files; the client holds only the Supabase
URL and publishable key.
