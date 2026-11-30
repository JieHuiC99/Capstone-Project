# ADR-022: Hosted evaluator demo (web URL and APK without the laptop)

- **Status:** Proposed (Phase 1: deployment files written; Space not yet built or measured)
- **Date:** 2026-11-30
- **Deciders:** Developer (no separate supervisor sign-off, requirements v0.18)
- **Related requirements:** NFR-ACCESS-01 (new, Should), NFR-COST-01, NFR-PRIV-01..03,
  NFR-SEC-01..03; ADR-001, ADR-003, ADR-005, ADR-006, ADR-018, ADR-020

## Context

Every feature currently needs the developer's laptop:
- Django on 127.0.0.1, Ollama and the WebAssembly speech, vision and live-room services;
- the Node relay on the laptop's Wi-Fi address;
- Expo Go loading the app through Metro.

So lecturers and examiners can only try Lotl in person, on the same network, while a dev server
runs. They need two things that work without the laptop:
- a public **web URL**;
- an **installable Android app**.

Constraints:
- **Zero recurring cost** (NFR-COST-01), with no card on file.
- **No native code on the laptop** (Smart App Control, ADR-006).
- **Every feature kept.**
- **Privacy:** the UAT consent form, ADR-003 and ADR-005 promise participants that their speech,
  text and camera snapshots are processed on the researcher's laptop.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Hugging Face Docker Space (CPU basic, free) | 2 vCPU and 16 GB RAM, so the whole backend fits with every model loaded; HTTPS URL; WebSockets; no card | Sleeps after 48 h idle (about 1 min to wake); CPU slower than the laptop; temporary disk |
| B. Laptop + free tunnel (e.g. Cloudflare) | Fastest; nothing new to host | The laptop must be on and running for every tester |
| C. Oracle Cloud Always Free VM | 4 ARM cores, 24 GB | Signup needs a credit card; more setup and upkeep |
| D. Render / Railway / Fly free tiers | Simple | 512 MB RAM or trial credit only: cannot run the dialogue model |
| E. Vercel for everything | Easy static hosting | Serverless functions cannot run Ollama, the speech services or WebSockets; only the web front end would fit |

For the mobile app:

| Option | Assessment |
|---|---|
| Expo Go + Metro | Needs the dev server; OAuth broken (L-24) |
| EAS Update in Expo Go | Testers still need Expo Go |
| **APK from EAS Build** | Built in the cloud on a few one-off free builds, because a local Android build needs native tools that Smart App Control may block. A normal app that talks to the Space |

## Decision

**A, plus an APK from EAS Build.**

**One Docker Space container.** Its `Dockerfile` and `start.sh` are in `deploy/hf-space/`.
- **Ollama** and Qwen2.5-1.5B use the ADR-018 settings, kept loaded.
- **Django** runs under gunicorn: one process with 8 threads, so the in-memory AR state stays
  consistent.
- **`services/asr`, `services/vision` and `services/realtime`** are unchanged.
- **`scripts/api-relay.mjs` is the only public port (7860).** It sends `/api/` and `/admin/` to
  Django, `/live/ws` to the realtime service, and `/static/` to Django's collected files.
  Everything else gets the static web export, built from the same Expo code as the phone.
- Because it is **one origin**, the web app needs no cross-origin setup, and the dev-only CORS of
  L-62 never applies.

**Deployment:**
- The manual GitHub workflow `deploy-space.yml` pushes tracked files only.
- Secrets live only in the Space settings, which the developer types in.
- `keepalive.yml` pings `/api/health/` weekly. The health check now runs `SELECT 1`, so the free
  Supabase project is not paused.

**Data:**
- **Evaluators only**, with demo accounts the developer creates.
- UAT participants keep using the laptop, so the consent form, information sheet and
  ADR-003/005 statements stay true.

**Settings:** the production settings are opt-in through environment variables, so the laptop
setup is unchanged:
- `DJANGO_CSRF_TRUSTED_ORIGINS`;
- `DJANGO_BEHIND_TLS_PROXY`, which sets `SECURE_PROXY_SSL_HEADER` and a one-day HSTS for this host
  only.

## Consequences

- **Performance:** replies run on 2 vCPUs instead of the laptop's 12 threads, so they will be
  slower.
  - Phase 1 measures chat and voice latency and RAM on the Space (`eval/results/hosted_spike.csv`).
  - If warm chat p50 is over about 8 s, the fallbacks are, in order: grammar feedback as a
    follow-up request, shorter history, then a smaller model for the hosted demo only.
  - The laptop stays the reference setup for the measured results (NFR-PERF-01).
- **Security:**
  - HTTPS comes from the host.
  - JWT checks (ADR-001) and per-user scoping are unchanged.
  - Every internal part listens on 127.0.0.1 inside the container.
  - No secret is in the repository or in the workflow logs.
  - The Space repository is public if the Space is public. It holds the same code as GitHub and
    no secrets.
- **Ethics and privacy:**
  - Only demo accounts are used, and no participant data reaches the Space.
  - Supabase already stored account and learning data before this decision.
  - The Space adds processing of the demo accounts' speech, text and camera frames on Hugging
    Face's servers. That is stated in the Space's README.
- **Usability:** evaluators open one URL or install one APK, with no Wi-Fi, QR or dev server.
  The first visit after a quiet period waits about a minute.
- **Cost and maintainability:**
  - The Hugging Face free tier, EAS free one-off builds and GitHub Actions are all free, with no
    card.
  - One new deploy-only dependency: gunicorn (pure Python, Linux container only).
  - Hugging Face's free-tier terms can change. If they do, option B remains a fallback with no
    code changes, because only the URL differs.

## Verification

- **Tests:**
  - `scripts/test/relay-one-origin.test.mjs` checks that API and admin reach Django, the web app
    is served from the same origin, and `/static/` is served.
  - `backend/tests/test_hosted_demo.py` checks that the health check runs a query and that the
    proxy and HSTS settings are off on the laptop.
- **On the Space:**
  - `/api/health/`, the web app and `/live/ws` answer.
  - A demo account can do a chat turn, a voice turn, AR on the webcam and a review.
  - Latency and RAM are recorded.
- **APK:** installed on the Android phone; the same flows work with the laptop off.

## References

- Hugging Face: Docker Spaces, Spaces hardware, Spaces secrets and variables.
- Expo SDK 58: static web export, EAS Build APK profiles.
- Django: deployment checklist (`SECURE_PROXY_SSL_HEADER`, `CSRF_TRUSTED_ORIGINS`, HSTS).
