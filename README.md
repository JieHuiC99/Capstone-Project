# Lotl

*Talk more. Forget less.* Lotl is the app built for this project. Its axolotl mascot regrows what
it loses, the way FSRS brings words back before you forget them ([brand guide](docs/brand/README.md)).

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
| 1 | Authentication and profile (Supabase Auth) | Core | Implemented; device tests in progress |
| 2 | AI chatbot and voice assistant (Whisper ASR → dialogue model → TTS) | **Protected core** | Implemented; evaluation in progress |
| 3 | FSRS flashcards and revision (py-fsrs) | **Protected core** | Implemented; retention data from UAT |
| 4 | Roleplay scenarios (human-authored, finite-state) | Core | Implemented |
| 5 | Certification preparation (N5/N4 mock questions) | Reducible | Implemented |
| 6 | Progress dashboard | Reducible | Implemented |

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
  the CPU; see ADR-003), with the model pulled once: `ollama pull qwen2.5:1.5b`. Optionally, the JLPT-tuned
  `lotl-jlpt` (made once with `training/jlpt_lora.ipynb`, ADR-019) replaces it for Japanese
  as soon as `ollama create lotl-jlpt -f Modelfile` has installed it

> The Python virtual environments live **outside** the repository, under `%USERPROFILE%\.venvs\`,
> so that environment files are never synced or committed: `capstone-core` (signed interpreter,
> pure-Python core API, used below) and, optionally, `capstone-project` for the voice and
> evaluation extras.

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
& $py manage.py runserver 127.0.0.1:8001   # localhost only (see below)
```

Speech input (Whisper) runs in a separate local service and is off unless
`VOICE_ASR_ENABLED=true`; server speech (Piper) is off by default. See "Voice" below.

Run the checks that CI runs:

```powershell
cd backend
ruff check .
ruff format --check .
pytest
```

Tests never connect to Supabase: they use `TEST_DATABASE_URL` (PostgreSQL in
CI, SQLite locally by default).

### Speech input: local ASR service (ADR-008)

Whisper base (int8 ONNX) and the AAC decoder run as **WebAssembly** inside Node, in
`services/asr`, so Smart App Control has no native file to block. The service listens on
127.0.0.1 only. `scripts/demo.ps1` does all of this for you; by hand:

```powershell
cd services\asr
npm ci --ignore-scripts
npm run fetch-model     # ~160 MB once, to ~/.cache/capstone, checksums verified
npm test                # 12 tests, no model needed
node server.mjs 8002    # then start Django with VOICE_ASR_ENABLED=true
```

`python manage.py sac_check` also checks the modules the running service has loaded.

The service takes `?language=ja|zh` per request. One Whisper recogniser switches language as
needed, so Mandarin costs no extra RAM. Whisper loads on the first request in a worker thread and
is unloaded after `ASR_IDLE_MIN` idle minutes (default 5; `0` keeps it loaded). The first turn
after a pause is a few seconds slower (L-49).

### Demo profiles and RAM (ADR-018)

The laptop has 7.7 GB of RAM, so start only what a demo needs and follow
[docs/demo/checklist.md](docs/demo/checklist.md):

```powershell
.\scripts\demo.ps1 -Profile core    # API, relay, Expo, Ollama, speech
.\scripts\demo.ps1 -Profile ar      # core + camera AR vision service
.\scripts\ram-report.ps1 -Scenario demo -Note "what was open"   # read-only RAM snapshot
```

`demo.ps1` prints free RAM before starting and warns when it is low. If Ollama is not already
running (quit the tray app), `demo.ps1` starts it with RAM-saving settings for that process only.
Django sends a fixed 2048-token context (`DIALOGUE_NUM_CTX`).

### Camera AR: local object-detection service (ADR-016)

Look & label, Lotl's hunt and Say it (FR-AR-01..03) send a small camera snapshot about once a
second. YOLOX-Nano runs as **WebAssembly** (onnxruntime-web) in `services/vision`, listening on
127.0.0.1 only. Frames are processed in memory and never stored (NFR-PRIV-02). Off by default;
`scripts/demo.ps1` switches it on when the model is present (`-NoAR` keeps it off). By hand:

```powershell
cd services\vision
npm ci --ignore-scripts
npm run fetch-model     # all candidates (63 MB) or `node fetch-model.mjs yolox-nano` (3.7 MB)
npm test                # 38 tests, no model needed
node server.mjs 8003    # then start Django with VISION_AR_ENABLED=true
```

To save RAM, YOLOX and CLIP each load on first use in their own worker thread, and the worker
ends after `VISION_IDLE_MIN` minutes without requests (default 5; `0` keeps them loaded). The
first request after a pause takes about 1 s longer for `/detect` and 2 s for `/identify`.
`GET /health` shows which models are loaded.

**What's this?** (FR-AR-04, ADR-017) uses CLIP ViT-B/32 (MIT, 607 MB) for objects the detector
cannot box. `node fetch-model.mjs clip` downloads it and `npm run build-concepts` encodes the
concept list; then, from `backend`, `python manage.py seed_ar_words` loads the "Around me" words.
`demo.ps1 -Prepare` does all three.

Run the laptop on mains power: on battery, detection was about 8× slower (ADR-016).
Spike: `node eval/vision_spike.mjs` (photos for the accuracy check go in git-ignored
`eval/raw/ar_photos/` with labels in `eval/raw/ar_labels.csv`). Phone latency:
`python eval/ar_latency.py` after an AR session.

### Server speech and in-process voice (optional dependencies, ADR-005)

Speech synthesis (Piper) and the older in-process engines (PyTorch Whisper, a bundled
FFmpeg) are installed only on a machine that serves them and where Smart App Control
allows them; CI and the tests run without them.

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
   `exp://**` (Expo Go during development), `lotl://**` (the APK) and
   `https://lotl-cp.vercel.app/**` (the hosted web demo; set the Site URL to
   `https://lotl-cp.vercel.app` too).

On the web, Google's page opens in a popup that returns to `/auth-callback`; allow popups
for the site if the browser blocks it.

## Run on an Android phone (no firewall or security changes)

The project never changes firewall or security settings. Django listens on
**localhost only**; the phone reaches it through a tiny relay written for Node.js
(`scripts/api-relay.mjs`, built-in modules only), and Node already has its own
inbound rule from its installation, as does Expo, which also runs on Node.

1. Phone and laptop on the same Wi-Fi (or the phone's hotspot if the network blocks
   device-to-device traffic). Install **Expo Go** on the phone.
2. From the repository root:
   ```powershell
   .\scripts\demo.ps1
   ```
   It warms up the model, prepares the database, and opens a window for each part: the speech and
   vision services (when switched on), the API (127.0.0.1:8001), the relay (Wi-Fi port 8000) and
   Expo with the **QR code**.
3. Scan the QR code with Expo Go. On the phone's browser,
   `http://<laptop IP>:8000/api/health/` should return `{"status": "ok", ...}`.

If Windows ever shows an "Allow access?" prompt for this project, choose **Cancel**:
nothing in the project should listen on the network except Node.

## Share with evaluators: hosted demo on Vercel (ADR-031)

The main route needs no laptop:
- **Web (main link):** `https://lotl-alpha.vercel.app` in any browser, on a laptop or a phone (Chrome
  or Edge for the microphone). Vercel serves both the web app and the API (`api/index.py`, a
  Python function), so there is no server to wake up. The product is web-first (ADR-028): no
  app install.
- **Android:** install the Lotl APK once and open it from the home screen. No Expo Go or QR code.
  It talks to the same hosted server.

The hosted demo uses cloud models (Groq) because the free server cannot run the local ones. Every
evaluated result comes from the laptop setup with the local models.

What differs on the hosted demo:
- **Camera AR** runs in the browser on the learner's own device (ADR-030); Groq's vision model is
  only the fallback for browsers without WebGL.
- **Speech input** covers Japanese, Mandarin, Korean and English (Groq Whisper); the laptop's
  service covers Japanese and Mandarin.
- **Live rooms** signal through Supabase Realtime; messages still go through Django (ADR-031).
- **Database updates** run from GitHub: Actions → **Migrate hosted database** → Run workflow. It
  migrates, then loads any missing course content (all steps skip what is already there).
- Replies are spoken by the phone's or browser's own voice (no Piper).

**Build the APK** (from `mobile/`, after creating a free Expo account):

```powershell
npx eas-cli@latest login
```

```powershell
npx eas-cli@latest init
```

```powershell
npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --visibility plaintext
```

```powershell
npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --visibility plaintext
```

```powershell
npx eas-cli@latest build -p android --profile preview
```

Each `env:create` asks for the value: paste it from `mobile/.env`. These are public values. The
API address is already in `mobile/eas.json`.

**Set up the hosted demo once** (the developer types every secret; none is in the repository):
1. Vercel project → Settings → General → **Root Directory**: empty (the repository root, where
   `vercel.json` and `api/` are).
2. Vercel project → Settings → Environment Variables (Production and Preview):
   `DJANGO_SECRET_KEY`, `DATABASE_URL` (Supabase session pooler, `?sslmode=require`),
   `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GROQ_API_KEY`, plus the web build's
   `EXPO_PUBLIC_API_BASE_URL=same-origin`, `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. GitHub → Settings → Secrets and variables → Actions: secrets `DATABASE_URL` and
   `DJANGO_SECRET_KEY` (same values), then run **Migrate hosted database**.

**Supabase pause:** the free project pauses after 7 days without activity; the weekly
**Keep hosted demo awake** workflow pings `/api/health/` once the repository variable `PUBLIC_URL`
is set to the Vercel address.
`/api/health/?deep=1` also checks that the AI model answers.

## Fallback: public link to the laptop (ADR-022)

If the hosted demo is down, the laptop can share itself through a public HTTPS link. It works in any
browser, on mobile data too. Run:

```powershell
.\scripts\demo.ps1 -Profile live -Tunnel
```

What happens:
- The relay serves the web app, the API and live rooms on one port.
- `cloudflared` (a Cloudflare quick tunnel) connects **out** to Cloudflare and gets a link like
  `https://quiet-river-1234.trycloudflare.com`. Nothing on the laptop's firewall or router changes.
- The script prints the link and copies it to the clipboard.

Limits (L-64):
- The link works only while this laptop runs the demo.
- It changes on every start.
- Quick tunnels have no uptime guarantee.

Evaluators use demo accounts. The UAT stays on the Wi-Fi setup above.

**One-time setup.** Download `cloudflared-windows-amd64.exe` from Cloudflare's official GitHub releases
(`github.com/cloudflare/cloudflared/releases`) and save it as `%LOCALAPPDATA%\Programs\cloudflared\cloudflared.exe`.
It is signed by Cloudflare, so Smart App Control allows it. Check it with
`Get-AuthenticodeSignature`.

The web build calls whatever address it was opened on (`EXPO_PUBLIC_API_BASE_URL=same-origin`), so
one build works on every link. If a free Linux server becomes available, `deploy/server/` runs
the same app there with a fixed link.

## Web (secondary target)

The product is the mobile app; the same code also runs in a browser (react-native-web), which is the
demo fallback and works on a laptop:

```powershell
cd mobile
npx expo export --platform web      # static build in mobile/dist
# serve mobile/dist with any static server bound to 127.0.0.1, e.g. python -m http.server --bind 127.0.0.1 8081 -d dist
```

Set `EXPO_PUBLIC_API_BASE_URL=http://localhost:8000` (or the relay address) before exporting. On wide
screens the app uses a sidebar layout (`docs/hci-review.md`). The microphone in a browser needs
`localhost` or HTTPS: it works on the laptop itself and on the hosted demo (HTTPS); phones can also use
the app.

## Content builders (developer only)

- `python manage.py build_examples ja ko zh en` picks one Tatoeba example sentence per word from the
  exports in the git-ignored `backend/data/tatoeba/` and writes `backend/content/<code>/examples.json`
  (sources and licence in each `SOURCES.md`). Only the chosen sentences are committed.
- `python manage.py seed_examples` copies them onto the cards; `seed_n4` adds the JLPT N4 words. Both
  are idempotent and run on every hosted start and in `scripts/demo.ps1`.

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
| [docs/level-control.md](docs/level-control.md) | How AI replies are kept at the learner's certificate level, its limits and evidence |
| [docs/report-evidence.md](docs/report-evidence.md) | Map from objectives and requirements to evidence, results and deviations |
| [docs/demo/](docs/demo/) | Demo script, checklists (including the phone checklist) and remaining checks |
| [docs/uat/](docs/uat/) | UAT pack: information sheet, consent form, session script, questionnaire |

## Data protection

Voice recordings, transcripts and questionnaire responses from study
participants are **never** stored in this repository. Only anonymised,
aggregate results are committed (see [eval/README.md](eval/README.md)).
Secrets live only in local `.env` files; the client holds only the Supabase
URL and publishable key.
