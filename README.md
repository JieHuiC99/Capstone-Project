# Lotl

**Learn a language by talking, and remember what you learn.**

Lotl is a web app for people preparing for a language certificate on their own. You talk with an AI
partner at your level, practise speaking aloud, and review vocabulary with a spaced-repetition
scheduler that brings each word back before you forget it.

**Live app:** <https://lotl-cp.vercel.app> (Chrome or Edge, on a laptop or a phone)

Final-year capstone project, BSc Computer Science, Sunway University:
*A Multimodal Conversational AI Approach for Language Learning with Voice Practice and FSRS-Based
Revision.*

## Contents

[Problem](#problem) · [Features](#features) · [Screenshots](#screenshots) · [Technology](#technology) ·
[Architecture](#architecture) · [Project structure](#project-structure) ·
[Getting started](#getting-started) · [Environment variables](#environment-variables) ·
[Tests](#tests) · [Evaluation](#evaluation) · [Deployment](#deployment) · [Limitations](#limitations) ·
[Documentation](#documentation) · [Licence and credits](#licence-and-credits)

## Problem

Self-directed learners often study with separate tools: flashcards that never make them speak, a
chatbot that ignores their level, and practice papers that do not feed back into revision. Lotl joins
these up. A mistake in a conversation becomes a review card, replies are checked against the learner's
level, and missed exam questions go into the review queue.

## Features

| Area | What it does |
|---|---|
| **Talk with Lotl** | Typed or spoken conversation at the learner's level, with grammar feedback, a more natural wording, translations, reading aids (romaji, romaja, pinyin), suggested replies and a recap |
| **Flashcards** | FSRS scheduling, course decks and your own decks, custom study, a card browser, deck options, Anki or CSV import and CSV export |
| **Voice practice** | Short speaking drills with characters in the 3D street and "Say it again" in conversation, scored by how closely the recognised speech matches the sentence |
| **3D roleplay** | A street and a café to walk around, with scripted conversations such as ordering a drink |
| **Camera vocabulary** | Point the camera at an object to learn its name; in the hosted app, objects are detected on the learner's own device |
| **Live rooms** | Two learners, or a learner and a tutor, talk in a shared room with topics, hints and private tips |
| **Exam centre** | Timed mock exams, score history, weak points, an exam-date plan and a log for official past papers |
| **Writing and sounds** | Kana lessons for Japanese, Hangul for Korean, pinyin and tones for Mandarin |
| **Progress** | Streak, words learned, recall and a review heatmap |
| **Tutor sharing** | A learner can share chosen progress with a tutor, who can send back word lists |

Four courses are available: **Japanese** (JLPT), **Korean** (TOPIK I), **Mandarin** (HSK) and
**English** (CEFR). Japanese N5–N4 is the main course; the others show that the design does not depend
on one language.

## Screenshots

The account and its study history are sample data.

| Home | Conversation with feedback |
|---|---|
| ![Home page with today's reviews, streak and activities](docs/screenshots/home.png) | ![Chat with a corrected sentence and a more natural wording](docs/screenshots/chat.png) |
| **Flashcards** | **Progress** |
| ![Flashcard with four ratings and the next review time](docs/screenshots/study.png) | ![Progress page with exam readiness and a study calendar](docs/screenshots/progress.png) |

![3D street with Japanese shop signs and a quest list](docs/screenshots/street.png)

## Technology

| Layer | Tools |
|---|---|
| Web app | TypeScript, React Native Web, Expo SDK 58, Expo Router, Three.js (React Three Fiber), D3, MediaPipe |
| API | Python 3.12, Django 5.2 LTS, Django REST Framework, py-fsrs, `transitions`, Janome, jieba |
| Data and sign-in | Supabase (PostgreSQL, Auth, Realtime) |
| AI, hosted app | Groq API: Qwen3.8 27B (conversation, image fallback), gpt-oss-20b (grammar check), Whisper large-v3 (speech) |
| AI, local setup | Ollama with Qwen2.5-1.5B; Whisper base, YOLOX-Nano and CLIP in WebAssembly |
| Hosting and CI | Vercel, GitHub Actions |

## Architecture

```mermaid
flowchart LR
    app["Web app<br/>(Expo, React Native Web)"]
    auth["Supabase Auth<br/>and Realtime"]
    api["Django REST API"]
    db[("PostgreSQL<br/>(Supabase)")]
    ai["AI models<br/>(Groq or local)"]
    app -- "sign-in, live-room signals" --> auth
    app -- "HTTPS + JWT" --> api
    api --> db
    api --> ai
```

- The app uses Supabase only for sign-in and for "new message" signals in live rooms. All data goes
  through the API, which verifies the Supabase token and limits every query to the signed-in user.
- Grammar feedback combines written rules with a constrained model check. A level checker rejects
  replies above the learner's level ([details](docs/level-control.md)).
- Environment variables choose the AI engines, so the same code runs with cloud or local models.

The reasoning behind each decision is in the [architecture decision records](docs/adr/README.md).

## Project structure

```text
api/        Entry point of the Vercel Python function
backend/    Django API: accounts, learning, dialogue, voice, cert, live, ar, tutoring
mobile/     Web app (Expo, TypeScript); screens are in src/app
services/   Local speech (asr) and object-detection (vision) services
scripts/    Local start script, relay and content tools
deploy/     Database migration script for the hosted app
eval/       Evaluation scripts and aggregate results
training/   Optional fine-tuning of the local conversation model
docs/       Requirements, traceability, test cases, data model, decisions, limitations
```

## Getting started

You need Python 3.12, Node.js 24, a free [Supabase](https://supabase.com) project for sign-in, and
either [Ollama](https://ollama.com) or a free [Groq](https://console.groq.com) API key for the AI
replies. Commands are for PowerShell on Windows.

```powershell
git clone https://github.com/JieHuiC99/Capstone-Project.git
cd Capstone-Project
```

### 1. Supabase (sign-in and database)

Create a project, then change these settings in its dashboard:

1. **Authentication → Emails → Reset password:** add `Your code: {{ .Token }}` to the template. The
   app resets passwords with this code.
2. **Authentication → Sign In / Providers:** allow anonymous sign-ins for guest mode. While
   developing, turn off **Confirm email**, because the built-in email service sends very few messages.
3. **Integrations → Data API:** turn it off. The app does not use it.

### 2. API

```powershell
python -m venv $env:USERPROFILE\.venvs\capstone-core
& $env:USERPROFILE\.venvs\capstone-core\Scripts\Activate.ps1
cd backend
pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

Fill in `backend/.env` (see [Environment variables](#environment-variables)). For a local SQLite
database, delete the `DATABASE_URL` line; to use PostgreSQL, also run
`pip install -r requirements-postgres.txt`. Then create the database and load the Japanese course:

```powershell
python manage.py migrate
python manage.py seed_n5
python manage.py seed_n4
python manage.py seed_examples
python manage.py seed_kana
python manage.py seed_scenarios
python manage.py seed_practice_sentences
python manage.py seed_ar_words
```

`python manage.py seed_language ko` (or `zh`, `en`) loads another course. Start the API:

```powershell
python manage.py runserver 127.0.0.1:8001
```

### 3. Web app

In a second terminal:

```powershell
cd mobile
npm install
Copy-Item .env.example .env
npx expo start --web
```

In `mobile/.env`, enter the Supabase URL and publishable key and set
`EXPO_PUBLIC_API_BASE_URL=http://localhost:8001`. The app opens at `http://localhost:8081`.

### 4. AI model

For local replies, run `ollama pull qwen2.5:1.5b` and keep Ollama running. To use Groq instead, set
`DIALOGUE_CLIENT=dialogue.llm.GroqClient` and `GROQ_API_KEY` in `backend/.env`. Without either, the
flashcards, lessons and mock exams still work, but conversation does not.

### Running everything locally

`scripts/demo.ps1` prepares the database and starts the API, relay, app and local AI together. It uses
the virtual environment above and Ollama. Speech and camera input also need
the local services: run `npm ci --ignore-scripts` and `npm run fetch-model` in `services/asr` and
`services/vision`.

```powershell
.\scripts\demo.ps1 -Profile live
```

The profiles `core`, `ar`, `live` and `world` start only what is needed; without one, everything that is
installed starts. The script also shows a QR code for opening the app in Expo Go on an Android phone on
the same Wi-Fi.

### Public link to the laptop

`.\scripts\demo.ps1 -Profile live -Tunnel` shares the local app through a temporary HTTPS link. It needs
[`cloudflared`](https://github.com/cloudflare/cloudflared/releases) saved as
`%LOCALAPPDATA%\Programs\cloudflared\cloudflared.exe`. The link changes on every start.

## Environment variables

Copy the `.env.example` files; Git ignores `.env`. The main settings are:

| File | Variable | Purpose |
|---|---|---|
| `backend/.env` | `DJANGO_SECRET_KEY` | Django secret |
| | `DATABASE_URL` | Supabase session-pooler address with `?sslmode=require` |
| | `SUPABASE_URL` | Used to verify sign-in tokens |
| | `SUPABASE_SECRET_KEY` | Used only to delete a user's account on request |
| | `LIVE_ROOMS_ENABLED` | `true` turns on live rooms |
| | `DIALOGUE_CLIENT`, `VOICE_ASR`, `GROQ_API_KEY` | Use Groq instead of local models |
| `mobile/.env` | `EXPO_PUBLIC_SUPABASE_URL` | Supabase project address |
| | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| | `EXPO_PUBLIC_API_BASE_URL` | API address |

Everything that starts with `EXPO_PUBLIC_` is visible to users, so never put a secret there. All
options are described in [backend/.env.example](backend/.env.example).

## Tests

```powershell
cd backend
ruff check .
ruff format --check .
pytest
```

```powershell
cd mobile
npx tsc --noEmit
npm test
```

The tests use a separate database and never contact Supabase or an AI model. `npm test` also works in
`services/asr` and `services/vision`. GitHub Actions runs these checks on every push, with
PostgreSQL for the API.

On 23 December 2026, 1,049 API tests passed (5 skipped, because they need PostgreSQL or the vision
service), as did 637 web app tests, 15 speech service tests and 37 vision service tests (1 not run).

## Deployment

Vercel builds the web app and runs the API as a Python function, both configured in
[vercel.json](vercel.json).

1. Import the repository into Vercel and leave **Root Directory** empty.
2. Add the environment variables `DJANGO_SECRET_KEY`, `DATABASE_URL`, `SUPABASE_URL`,
   `SUPABASE_SECRET_KEY`, `GROQ_API_KEY`, `EXPO_PUBLIC_SUPABASE_URL`,
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `EXPO_PUBLIC_API_BASE_URL=same-origin`.
3. In GitHub, add the Actions secrets `DATABASE_URL` and `DJANGO_SECRET_KEY`, then run the **Migrate
   hosted database** workflow. Run it again after changing the models or course content.

`/api/health/` reports whether the API and database are up; `/api/health/?deep=1` also checks the AI
model. The weekly **Keep hosted demo awake** workflow calls it when the repository variable `PUBLIC_URL`
is set, because free Supabase projects pause after a week without use.

## Evaluation

Thirty people tried the live app in User Acceptance Testing (13–22 December 2026), gave consent in the
online form and filled in a questionnaire.

| Measure | Result |
|---|---|
| Usability | Mean System Usability Scale score 80.7 (SD 15.3, n = 30) |
| Voice response time | Median 1.93 s from the end of speech to the reply (25 turns) |
| Level control | 43.0% of 93 replies passed at the first attempt and 76.3% after one retry; the rest were replaced |
| Speech recognition on learner speech | Median character error rate 0.63 (14 practice attempts) |
| Long-term retention | Not measurable yet: all 186 reviews were still in the first learning stage |

These figures come from the final report. The development measurements are in [eval](eval/README.md).

## Limitations

- The hosted app uses free service tiers, so AI replies can be refused briefly when it is busy.
- AI feedback can be wrong. The app labels it as a suggestion, and learners can report a message.
- Mock exams leave out listening, so scores are estimates.
- Learner speech was often misrecognised, and the grammar rules matched no message in live use, so
  grammar feedback there came from the AI model.
- Sound and the microphone depend on the browser. Seven of the 30 test participants used Safari, and some
  participants had sound or microphone problems, so Chrome or Edge is recommended. The developer has not
  tested on an iPhone or a Mac.
- Shadowing, listening practice and graded stories remain in the code but are not linked from the web app.
  Review reminders and the camera hunt are not available in a browser.

The full list is in [docs/limitations.md](docs/limitations.md).

## Documentation

| Document | Content |
|---|---|
| [Requirements](docs/requirements.md) | Functional and non-functional requirements with acceptance criteria |
| [Traceability](docs/traceability.md) | Requirements linked to tests and evidence |
| [Test cases](docs/test-cases.md) | Manual test cases |
| [Data model](docs/data-model.md) | Tables and relationships |
| [Decisions](docs/adr/README.md) | Architecture decision records |
| [Evaluation](eval/README.md) | Scripts and measured results |

## Licence and credits

This is an academic project. No open-source licence has been granted for its source code, so all rights
are reserved. Third-party code, fonts, word lists, models and 3D assets keep their own licences.

Recordings and other participant data are never stored in this repository. Word lists and sentences
come from openly licensed sources, listed in the `SOURCES.md` files in `backend/content` and
[backend/learning/data](backend/learning/data/SOURCES.md) and in the
[cost and licence inventory](docs/cost-inventory.md). The 3D models are credited in
[the café](mobile/assets/world/cafe/CREDITS.md) and [street](mobile/assets/world/street/CREDITS.md)
credits.
