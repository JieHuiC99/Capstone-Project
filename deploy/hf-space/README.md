# Hosted evaluator demo on a Hugging Face Space (ADR-022)

One free Docker Space runs the whole backend:
- Ollama + Qwen2.5-1.5B;
- Django under gunicorn;
- the speech, vision and live-room services;
- the web app, from one HTTPS URL.

Postgres and Auth stay on the existing Supabase project. The UAT keeps using the laptop
(`scripts/demo.ps1`). Only evaluators use this Space, with demo accounts.

## One-time setup (developer)

1. **Create the Space.** Create a free Hugging Face account, then a new Space: SDK **Docker**, hardware
   **CPU basic (free)**, any name (e.g. `lotl`). Its URL will be `https://<user>-<space>.hf.space`.
2. **Add the secrets** in Space → Settings → **Secrets** (runtime only, never in the repo):

   | Secret | Value |
   |---|---|
   | `DJANGO_SECRET_KEY` | a new random string (not the laptop's) |
   | `DATABASE_URL` | the Supabase session-pooler URL with `?sslmode=require` |
   | `SUPABASE_URL` | as in `backend/.env` |
   | `SUPABASE_JWT_SECRET` | as in `backend/.env`, only if the project uses HS256 |
   | `SUPABASE_SECRET_KEY` | as in `backend/.env` (account deletion) |

3. **Add the variables** in Space → Settings → **Variables**. These are public values, also inside the phone
   app, and they are used when the web app is built:

   | Variable | Value |
   |---|---|
   | `EXPO_PUBLIC_SUPABASE_URL` | as in `mobile/.env` |
   | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | as in `mobile/.env` |
   | `EXPO_PUBLIC_API_BASE_URL` | `https://<user>-<space>.hf.space` |

4. **Connect GitHub to the Space.**
   - Create a Hugging Face **write** token.
   - In GitHub → Settings → Secrets and variables → Actions, add the secret `HF_TOKEN`.
   - Add the variable `HF_SPACE` = `<user>/<space>`.
5. **Allow the Space to sign users in.** In Supabase → Authentication → URL Configuration, add the Space URL
   to the redirect URLs.

## Deploy

GitHub → Actions → **Deploy hosted demo** → Run workflow. The Space builds the image in about
20–40 min the first time: it downloads the models and exports the web app. Later builds reuse the cached
layers.

The workflow is manual, so nothing deploys by accident. It pushes tracked files only: no `.env`, no
`docs/`, `eval/` or `training/`.

## Demo accounts

Sign up the demo accounts in the web app on the Space. Then give each one sample history from
the laptop with `python backend\manage.py seed_demo --latest`; it uses the same database. Share
the accounts with evaluators privately.

## What to expect

| | |
|---|---|
| Wake-up | The free Space sleeps after 48 h without visits; the first request then takes about 1 min |
| Speed | 2 vCPUs: replies are slower than on the laptop (measured in `eval/results/hosted_spike.csv`) |
| Storage | The container disk is temporary: reply audio in `/tmp` is lost on restart; everything else is in Supabase |
| Supabase | The free project pauses after 7 days without activity; the weekly ping workflow keeps it awake |
