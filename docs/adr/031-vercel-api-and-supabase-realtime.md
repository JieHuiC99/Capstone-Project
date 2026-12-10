# ADR-031: The API runs on Vercel; live rooms signal through Supabase Realtime

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Developer (removing Render and using Supabase Realtime approved 10 Dec)
- **Related requirements:** FR-LIVE-02, FR-VOICE-01, NFR-PERF-01, NFR-COST-01, NFR-SEC-01; supersedes the
  hosting parts of ADR-023, ADR-024 and ADR-027, and the realtime service of ADR-020

## Context

The web app was served by Vercel (ADR-027), but the Django API stayed on Render's free plan
(ADR-023). Render sleeps after about 15 minutes without traffic and takes about a minute to wake
(L-66, L-75). Feedback on 10 Dec asked for the site to work quickly for anyone who opens it,
without Render.

Render ran four processes:
- Django;
- the Node audio decoder (`services/asr`);
- the Node WebSocket service for live rooms (`services/realtime`);
- the relay.

Vercel runs short-lived functions. It cannot run long-lived processes or hold WebSockets.

## Decision

1. **Django becomes a Vercel Python function.**
   - `api/index.py` wraps the WSGI app, and the root `vercel.json` rewrites `/api/*` to it.
   - The web app and the API therefore share one origin, as before, with no CORS.
   - The hosted engine choices that used to live in `deploy/render/start.sh` are set in `api/index.py`.
   - Secrets come only from the Vercel project's environment variables.
   - `DB_CONN_MAX_AGE=0`: a frozen function must not hold a database connection.
2. **Speech needs no audio service.** The browser already records 16 kHz mono WAV (ADR-022).
   - `voice.engines.WavDecoder` reads it with the Python standard library: it mixes stereo down and resamples other rates.
   - Groq still transcribes.
   - Other formats are refused with a clear message.
3. **Live rooms use Supabase Realtime broadcast as a signal only.**
   - Django stays the authority: joining, sending and catching up are REST calls with the member's own token, as before.
   - A broadcast channel carries two signals, "changed" (fetch from Django now) and "typing", and never any message text. Grammar feedback therefore stays private to its author (FR-LIVE-03).
   - The channel name is an HMAC of the room id with the server's secret. Django gives it only to members.
   - If Realtime is unreachable, the app polls Django every 3 s, so a room still works.
   - Supabase was already in the stack, and Realtime is included in its free plan.
4. **Migrations and course content load from a manual GitHub workflow** ("Migrate hosted
   database", `deploy/vercel/migrate.sh`), not on every cold start. Its secrets are `DATABASE_URL`
   and `DJANGO_SECRET_KEY`.
5. **Removed:**
   - `deploy/render/`, `render.yaml` and the `deploy-render` workflow;
   - `services/realtime`, with its CI job.

   `services/asr` stays for the laptop setup.

## Consequences

**Positive:**
- No minute-long wake-up. A cold function starts in seconds.
- One host and one deploy: a push to `main` builds both the web app and the API.
- No WebSocket server to run; zero recurring cost is kept.

**Negative:**
- Function limits apply:
  - 60 s per request (the slowest call is a model turn, well under that);
  - 250 MB unpacked. The Japanese tokenizer dictionary (janome) is the largest part, at about 195 MB of packages in all.
- Live messages now take one extra hop (signal, then fetch), which adds latency. NFR-PERF-05 must be measured again in measure mode.
- Recordings from a native phone app (m4a) cannot be decoded on the hosted server. Native is descoped (ADR-028); the laptop setup still decodes them.
- The channel name is a capability. Anyone who learned it could send fake "changed" or "typing" signals, but could read nothing: every fetch is checked by Django.

## Alternatives considered

- **Keep Render, with a keep-alive ping.** It still sleeps between pings, and the user asked to remove it.
- **A WebSocket host elsewhere** (Fly.io, Railway). Free plans need a card or have run out, and it would still be a second host.
- **Polling only.** It is simpler but slower: 3 s instead of near-instant. It is kept as the fallback.
