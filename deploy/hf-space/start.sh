#!/usr/bin/env bash
# Start the hosted evaluator demo (ADR-022) inside the Hugging Face Space container.
# Every part listens on 127.0.0.1 except the relay on 7860, the one port the Space exposes.
# If any part exits, the script exits too, so the Space restarts the whole container.
set -euo pipefail
cd "$(dirname "$0")/../.."
APP="$(pwd)"

: "${SPACE_HOST:?SPACE_HOST is set by Hugging Face; run this only inside the Space}"
: "${DJANGO_SECRET_KEY:?add DJANGO_SECRET_KEY as a Space secret}"
: "${DATABASE_URL:?add DATABASE_URL (Supabase session pooler, sslmode=require) as a Space secret}"
: "${SUPABASE_URL:?add SUPABASE_URL as a Space secret}"

# --- Ollama: RAM-saving settings as in demo.ps1 (ADR-018); models stay loaded (16 GB here).
export OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 \
  OLLAMA_FLASH_ATTENTION=1 OLLAMA_KV_CACHE_TYPE=q8_0 OLLAMA_KEEP_ALIVE=-1
ollama serve > /tmp/ollama.log 2>&1 &
for _ in $(seq 1 60); do curl -fs http://127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done
MODEL="${DIALOGUE_MODEL:-qwen2.5:1.5b}"
curl -fs http://127.0.0.1:11434/api/generate \
  -d "{\"model\":\"${MODEL}\",\"prompt\":\"\",\"keep_alive\":-1,\"options\":{\"num_ctx\":2048}}" > /dev/null \
  && echo "Ollama: ${MODEL} loaded" || echo "Ollama: warm-up failed (see /tmp/ollama.log)"

# --- Speech, vision and live-room services (pure Node + WebAssembly).
export ASR_IDLE_MIN="${ASR_IDLE_MIN:-0}" VISION_IDLE_MIN="${VISION_IDLE_MIN:-0}" \
  VISION_THREADS="${VISION_THREADS:-2}"
(cd services/asr && exec node server.mjs 8002) &
(cd services/vision && exec node server.mjs 8003) &
(cd services/realtime && exec node main.mjs 8004 8001) &

# --- Django under gunicorn: one process (the in-memory cache used by AR stays consistent),
# threads for concurrent requests; model calls can take tens of seconds on 2 vCPUs.
export DJANGO_ALLOWED_HOSTS="${SPACE_HOST},127.0.0.1,localhost" \
  DJANGO_CSRF_TRUSTED_ORIGINS="https://${SPACE_HOST}" \
  DJANGO_BEHIND_TLS_PROXY=true \
  DIALOGUE_NUM_CTX=2048 DIALOGUE_KEEP_ALIVE=24h \
  VOICE_ASR_ENABLED=true VOICE_ASR_URL=http://127.0.0.1:8002 \
  VISION_AR_ENABLED=true VISION_URL=http://127.0.0.1:8003 \
  LIVE_ROOMS_ENABLED=true \
  VOICE_MEDIA_ROOT=/tmp/voice-media
(cd backend && exec gunicorn config.wsgi:application --bind 127.0.0.1:8001 \
  --workers 1 --threads 8 --timeout 180 --access-logfile -) &

# --- The only public port: API, live-room WebSocket and the web app from one origin.
export RELAY_HOST=0.0.0.0 RELAY_WEB_ROOT="${APP}/mobile/dist" \
  RELAY_STATIC_ROOT="${APP}/backend/staticfiles"
node scripts/api-relay.mjs 7860 8001 8004 &

wait -n
echo "A part of the demo stopped; exiting so the Space restarts." >&2
exit 1
