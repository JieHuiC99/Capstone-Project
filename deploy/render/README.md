# Hosted evaluator demo on Render (ADR-023)

One free Render web service gives evaluators a fixed link (`https://<name>.onrender.com`). It
works from any network, with the laptop off.
- **AI:** chat, roleplay, grammar and speech-to-text use Groq's free API through the existing
  engine settings (`GroqClient`, `GroqASR`).
- **Spoken replies:** the phone's or browser's own voice.
- **Data:** the Supabase database and sign-in are the same as the laptop's.
- **Unchanged:** the laptop setup and every evaluated result.

| File | Purpose |
|---|---|
| `Dockerfile` | Slim image: Python + Node, no models; the prebuilt web app is copied in |
| `start.sh` | Decoder, live rooms and Django (with the Groq engines), and the relay on Render's `$PORT` |
| `../../render.yaml` | Render Blueprint: free plan, branch `render-deploy`, health check, secret names |
| `../../.github/workflows/deploy-render.yml` | Manual: builds the web app and publishes the `render-deploy` branch |

## One-time setup (developer; free, no card)

1. **Groq:** create an account at console.groq.com and create an API key. Check the model list
   against `GROQ_CHAT_MODEL`, `GROQ_FAST_MODEL` and `GROQ_ASR_MODEL` in `backend/config/settings.py`.
2. **GitHub repository variables** (Settings → Secrets and variables → Actions → Variables). These
   are public values, as in `mobile/.env`: `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. **Build the branch Render will read:** Actions → **Deploy hosted demo** → Run workflow. This
   creates the `render-deploy` branch.
4. **Render:** create an account, then New → Blueprint, connect the GitHub repository (authorise
   Render's GitHub app for it), and pick `render.yaml`.
5. **Render secrets:** type the secrets into the service's Environment page:
   - `DJANGO_SECRET_KEY` (a new value);
   - `DATABASE_URL`: the **Supabase session-pooler** connection string (Supabase → Connect →
     Session pooler), ending `?sslmode=require`. The laptop uses SQLite, so this is a different
     database. The server creates its tables and loads the course content on its first start;
   - `SUPABASE_URL`;
   - `SUPABASE_SECRET_KEY`;
   - `GROQ_API_KEY`.

   `SUPABASE_JWT_SECRET` is not needed: the project signs tokens with asymmetric keys (JWKS).
6. **Supabase:** add the Render URL to Authentication → URL Configuration → Redirect URLs.
7. **Keep-alive:** set the repository variable `PUBLIC_URL` to the Render URL, so the weekly
   keep-alive ping also reaches the demo.

## Updating

Run the **Deploy hosted demo** workflow again. Render rebuilds automatically from `render-deploy`.

## What to expect

| | |
|---|---|
| Wake-up | The free service sleeps after about 15 min without visitors; the next visit takes about a minute |
| Limits | Groq's free tier is rate-limited per model (enough for a few evaluators at once) |
| AR | Off on the hosted demo until the vision spike (H4) decides; it stays a laptop feature otherwise |
| Data | Demo accounts only; their text and speech are processed by Groq |
