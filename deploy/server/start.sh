#!/usr/bin/env bash
# SUPERSEDED (ADR-023, ADR-031): the hosted demo now runs on Vercel (api/index.py, vercel.json), which
# migrates and seeds through a GitHub workflow. Kept for the ADR-022 record; not used or kept up to date.
# Start the hosted evaluator demo (ADR-022) inside the `lotl` container on the server.
# Every part listens on 127.0.0.1 except the relay on 8080, which only Caddy (HTTPS) reaches.
# If any part exits, the script exits too, and Docker restarts the container
# (restart: unless-stopped in compose.yaml).
set -euo pipefail
cd "$(dirname "$0")/../.."
APP="$(pwd)"

: "${PUBLIC_HOST:?set PUBLIC_HOST in /opt/lotl/.env (e.g. lotl-fyp.southeastasia.cloudapp.azure.com)}"
: "${DJANGO_SECRET_KEY:?set DJANGO_SECRET_KEY in /opt/lotl/.env}"
: "${DATABASE_URL:?set DATABASE_URL (Supabase session pooler, sslmode=require) in /opt/lotl/.env}"
: "${SUPABASE_URL:?set SUPABASE_URL in /opt/lotl/.env}"

# --- Ollama: RAM-saving settings as in demo.ps1 (ADR-018); the dialogue model stays loaded.
export OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 \
  OLLAMA_FLASH_ATTENTION=1 OLLAMA_KV_CACHE_TYPE=q8_0 OLLAMA_KEEP_ALIVE=-1
ollama serve > /tmp/ollama.log 2>&1 &
for _ in $(seq 1 60); do curl -fs http://127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done
MODEL="${DIALOGUE_MODEL:-qwen2.5:1.5b}"
curl -fs http://127.0.0.1:11434/api/generate \
  -d "{\"model\":\"${MODEL}\",\"prompt\":\"\",\"keep_alive\":-1,\"options\":{\"num_ctx\":2048}}" > /dev/null \
  && echo "Ollama: ${MODEL} loaded" || echo "Ollama: warm-up failed (see /tmp/ollama.log)"

# --- Speech, vision and live-room services (pure Node + WebAssembly). On the 4 GB server,
# Whisper and CLIP load on first use and unload after 5 idle minutes (ADR-018).
export ASR_IDLE_MIN="${ASR_IDLE_MIN:-5}" VISION_IDLE_MIN="${VISION_IDLE_MIN:-5}" \
  VISION_THREADS="${VISION_THREADS:-2}"
(cd services/asr && exec node server.mjs 8002) &
(cd services/vision && exec node server.mjs 8003) &
(cd services/realtime && exec node main.mjs 8004 8001) &

# --- Django under gunicorn: one process (the in-memory cache used by AR stays consistent),
# threads for concurrent requests; model calls can take tens of seconds on 2 vCPUs.
export DJANGO_ALLOWED_HOSTS="${PUBLIC_HOST},127.0.0.1,localhost" \
  DJANGO_CSRF_TRUSTED_ORIGINS="https://${PUBLIC_HOST}" \
  DJANGO_BEHIND_TLS_PROXY=true \
  DIALOGUE_NUM_CTX=2048 DIALOGUE_KEEP_ALIVE=24h \
  VOICE_ASR_ENABLED=true VOICE_ASR_URL=http://127.0.0.1:8002 \
  VISION_AR_ENABLED=true VISION_URL=http://127.0.0.1:8003 \
  LIVE_ROOMS_ENABLED=true \
  VOICE_MEDIA_ROOT=/tmp/voice-media
(cd backend && exec gunicorn config.wsgi:application --bind 127.0.0.1:8001 \
  --workers 1 --threads 8 --timeout 180 --access-logfile -) &

# --- The one port Caddy forwards to: API, live-room WebSocket and the web app, one origin.
# 0.0.0.0 inside the container only; compose.yaml publishes no port for it, only Caddy's 80/443.
export RELAY_HOST=0.0.0.0 RELAY_WEB_ROOT="${APP}/mobile/dist" \
  RELAY_STATIC_ROOT="${APP}/backend/staticfiles"
node scripts/api-relay.mjs 8080 8001 8004 &

wait -n
echo "A part of the demo stopped; exiting so Docker restarts the container." >&2
exit 1
