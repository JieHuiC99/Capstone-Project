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
# Only account deletion needs it (FR-PRIV-01), so warn instead of stopping the whole demo.
if [ -z "${SUPABASE_SECRET_KEY:-}" ]; then
  echo "Warning: SUPABASE_SECRET_KEY is not set; deleting an account will fail." >&2
fi

# Decoder only: uploads (phone m4a, browser WAV) -> 16 kHz samples. Whisper here stays unloaded.
(cd services/asr && exec node server.mjs 8002) &
asr_pid=$!
# Live rooms (ADR-020).
(cd services/realtime && exec node main.mjs 8004 8001) &
realtime_pid=$!

# Django with the cloud engines (ADR-023); the laptop defaults are overridden only here.
# One level-check retry instead of two keeps a chat turn within Groq's free per-minute limit.
# Groq Whisper also transcribes Korean and English. Camera AR uses Groq's vision model
# (ADR-025): tap-to-scan only, as each frame costs about 2,000 of 7,000 tokens a minute.
export DJANGO_ALLOWED_HOSTS="${RENDER_EXTERNAL_HOSTNAME},127.0.0.1,localhost" \
  DJANGO_CSRF_TRUSTED_ORIGINS="https://${RENDER_EXTERNAL_HOSTNAME}" \
  DJANGO_BEHIND_TLS_PROXY=true \
  DIALOGUE_CLIENT=dialogue.llm.GroqClient \
  LEVEL_MAX_RETRIES="${LEVEL_MAX_RETRIES:-1}" \
  VOICE_ASR=voice.engines.GroqASR \
  VOICE_DECODER=voice.engines.ServiceDecoder \
  VOICE_ASR_ENABLED=true VOICE_ASR_URL=http://127.0.0.1:8002 \
  VOICE_ASR_LANGUAGES="${VOICE_ASR_LANGUAGES:-ja,zh,ko,en}"   AR_SAY_LANGUAGES="${AR_SAY_LANGUAGES:-ja,zh,ko,en}"   VISION_AR_ENABLED="${VISION_AR_ENABLED:-false}"   VISION_DETECTOR=ar.engines.GroqVisionDetector   AR_LIVE_LABELS=false AR_RATE="${AR_RATE:-8/min}" \
  LIVE_ROOMS_ENABLED=true \
  VOICE_MEDIA_ROOT=/tmp/voice-media
# The hosted demo uses the Supabase Postgres database. The laptop cannot run migrations there
# (the Postgres driver is native code, ADR-006), so the server does: quick once up to date.
(cd backend && python manage.py migrate --noinput -v0)
(cd backend && exec gunicorn config.wsgi:application --bind 127.0.0.1:8001 \
  --workers 1 --threads 4 --timeout 120 --access-logfile -) &
django_pid=$!
# Course content, the same sets demo.ps1 loads, only while the database has none; in the
# background, so the site is up meanwhile. All seed commands are idempotent.
(cd backend && if ! python manage.py shell -c "from learning.models import Item; import sys; sys.exit(0 if Item.objects.exists() else 1)" 2>/dev/null; then
  echo "Loading course content into the empty database..."
  for seed in seed_n5 seed_kana seed_scenarios seed_practice_sentences seed_ar_words; do
    python manage.py "$seed" || echo "seed $seed failed"
  done
fi
# The other language packs (Korean, Mandarin, English), each only while missing, then the camera words for every language. Camera words (kind object)
# do not count as a course, as in /api/languages/ (they made every pack look loaded, 4 Dec).
missing="$(python manage.py shell -v0 -c "
from core.languages import levels_of
from learning.models import Item
course = Item.objects.filter(added_by__isnull=True).exclude(kind=Item.Kind.OBJECT)
gone = [c for c in ('ko', 'zh', 'en') if not course.filter(level__in=levels_of(c)).exists()]
print(' '.join(gone))
" 2>/dev/null || echo "ko zh en")"
for code in $missing; do
  echo "Loading the $code language pack..."
  python manage.py seed_language "$code" || echo "seed_language $code failed"
done
if [ -n "$missing" ]; then python manage.py seed_ar_words || echo "seed_ar_words failed"; fi
# JLPT N4 words (5 Dec) and Tatoeba example sentences: both skip what is already there, so
# they run on every start. N4 first, so its words get their examples too.
python manage.py seed_n4 || echo "seed_n4 failed"
python manage.py seed_examples || echo "seed_examples failed") &

# The one public port.
export RELAY_HOST=0.0.0.0 RELAY_WEB_ROOT="${APP}/mobile/dist" \
  RELAY_STATIC_ROOT="${APP}/backend/staticfiles"
node scripts/api-relay.mjs "${PORT}" 8001 8004 &
relay_pid=$!

# Watch only the long-running services. The content loader above is a one-off job: it must
# not count as "a part stopped" when it finishes (that caused a restart loop on 3 Dec).
# "|| true": under set -e a failed child would otherwise end the script before the message.
wait -n "$asr_pid" "$realtime_pid" "$django_pid" "$relay_pid" || true
echo "A part of the demo stopped; exiting so Render restarts the service." >&2
exit 1
