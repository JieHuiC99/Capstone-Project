#!/usr/bin/env bash
# Start the hosted evaluator demo on Render (ADR-023). Render routes HTTPS traffic to $PORT,
# where the relay serves the web app, /api (Django) and /live/ws (live rooms) from one origin.
# Everything else listens on 127.0.0.1 only. If any part exits, the script exits and Render
# restarts the service.
set -euo pipefail
cd "$(dirname "$0")/../.."
APP="$(pwd)"

: "${PORT:?Render sets PORT}"
: "${RENDER_EXTERNAL_HOSTNAME:?Render sets RENDER_EXTERNAL_HOSTNAME}"
: "${DJANGO_SECRET_KEY:?add DJANGO_SECRET_KEY in the Render dashboard}"
: "${DATABASE_URL:?add DATABASE_URL (Supabase session pooler, sslmode=require) in the Render dashboard}"
: "${SUPABASE_URL:?add SUPABASE_URL in the Render dashboard}"
: "${GROQ_API_KEY:?add GROQ_API_KEY in the Render dashboard}"

# Decoder only: uploads (phone m4a, browser WAV) -> 16 kHz samples. Whisper here stays unloaded.
(cd services/asr && exec node server.mjs 8002) &
# Live rooms (ADR-020).
(cd services/realtime && exec node main.mjs 8004 8001) &

# Django with the cloud engines (ADR-023); the laptop defaults are overridden only here.
export DJANGO_ALLOWED_HOSTS="${RENDER_EXTERNAL_HOSTNAME},127.0.0.1,localhost" \
  DJANGO_CSRF_TRUSTED_ORIGINS="https://${RENDER_EXTERNAL_HOSTNAME}" \
  DJANGO_BEHIND_TLS_PROXY=true \
  DIALOGUE_CLIENT=dialogue.llm.GroqClient \
  VOICE_ASR=voice.engines.GroqASR \
  VOICE_DECODER=voice.engines.ServiceDecoder \
  VOICE_ASR_ENABLED=true VOICE_ASR_URL=http://127.0.0.1:8002 \
  VISION_AR_ENABLED="${VISION_AR_ENABLED:-false}" \
  LIVE_ROOMS_ENABLED=true \
  VOICE_MEDIA_ROOT=/tmp/voice-media
(cd backend && exec gunicorn config.wsgi:application --bind 127.0.0.1:8001 \
  --workers 1 --threads 4 --timeout 120 --access-logfile -) &

# The one public port.
export RELAY_HOST=0.0.0.0 RELAY_WEB_ROOT="${APP}/mobile/dist" \
  RELAY_STATIC_ROOT="${APP}/backend/staticfiles"
node scripts/api-relay.mjs "${PORT}" 8001 8004 &

wait -n
echo "A part of the demo stopped; exiting so Render restarts the service." >&2
exit 1
